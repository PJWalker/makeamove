import { stampTime } from "../lib/hlc";
import { watch } from "../lib/store";
import type { Campaign } from "../campaign/campaign";
import { listCharacters, systemOf } from "../features/characters/api";
import type { CharacterView, ItemInstance } from "../features/characters/types";
import type { SaveAnswer } from "../features/chat/messageState";
import { appliedField, saveField } from "../features/chat/messageState";
import { visibilityOf } from "../features/chat/types";
import type { ChatMessage, MoveMessage, MoveTarget } from "../features/chat/types";
import type SceneController from "../scene/controller";
import type { Point } from "../scene/grid";
import pairUp from "../scene/pairUp";
import type { Strike } from "../scene/render/spectacle";
import { landingOf, toneOf } from "../scene/strikeRules";
import type { TokenElement } from "../scene/types";

/*
 * What happens at the table, played out on the scene (scene/render/spectacle.ts):
 * actions going to their targets, saves holding, damage and healing landing,
 * characters levelling up and items changing hands. It's all worked out from
 * what's already shared, so every device plays it for itself, and only what
 * happens while the scene is open is played.
 */

/** How long a roll's dice take to land: what it does waits for them, rather than giving it away. */
const DICE_MS = 1100;
/** More than this many changes at once is catching up with the table, not something happening. */
const MAX_AT_ONCE = 6;
/** The most items shown changing hands at once: any more is a kit being given out. */
const MAX_ITEMS = 3;
/** The scene and the characters reach a device separately, so an item gets this long to be matched with where it came from. */
const MATCH_MS = 300;
const HEALING = "healing";

const tokensIn = (controller: SceneController): TokenElement[] =>
  controller.allElements().filter((element) => element.type === "token");

/** The tokens of a target: the one aimed at or, for cards that name a character, theirs. */
function tokensOf(controller: SceneController, target: MoveTarget): TokenElement[] {
  const tokens = tokensIn(controller);
  const aimedAt = tokens.filter((t) => t.id === target.id);
  if (aimedAt.length > 0) return aimedAt;
  return tokens.filter((t) => t.characterId !== undefined && t.characterId === target.characterId);
}

/** A character's token to show things at: one this device is shown. */
const tokenFor = (controller: SceneController, characterId: string): TokenElement | undefined =>
  tokensIn(controller).find(
    (t) => t.characterId === characterId && controller.renderer.tokenShown(t),
  );

/** A move, as it lands on each of its targets. */
function strikesOf(campaign: Campaign, controller: SceneController, m: MoveMessage): Strike[] {
  const types = m.suggestions.flatMap((s) => (s.roll?.damage ? [s.roll.damage] : []));
  const damage = types.find((type) => type !== HEALING);
  const tone = toneOf({
    heals: types.includes(HEALING),
    harms: damage !== undefined,
    resisted: m.save !== undefined || (m.targets?.some((t) => t.against !== undefined) ?? false),
  });
  const { results } = systemOf(campaign);
  const actor = tokenFor(controller, m.characterId)?.id;
  return (m.targets ?? []).flatMap((target) => {
    const result = target.result ?? m.result;
    const missed = target.hit === undefined
      ? tone === "harm" && results.find((r) => r.id === result)?.tone === "bad"
      : !target.hit; // prettier-ignore
    const landing = landingOf(tone, missed, result?.startsWith("crit") ?? false);
    const type = tone === "help" ? HEALING : damage;
    return tokensOf(controller, target).map((t) => ({ actor, target: t.id, tone, type, landing }));
  });
}

function playMove(campaign: Campaign, controller: SceneController, m: MoveMessage) {
  const { spectacle } = controller.renderer;
  const strikes = strikesOf(campaign, controller, m);
  const area = m.area === undefined ? null : controller.element(m.area);
  const [first] = strikes;
  if (area?.type === "shape") {
    spectacle.area(area, first ?? { tone: "neutral" }, strikes);
    return;
  }
  if (first) {
    spectacle.strike(strikes);
    return;
  }
  const actor = tokenFor(controller, m.characterId);
  if (actor) spectacle.act(actor.id);
}

/** Moves made from now on, each once its dice have landed. */
function bindMoves(campaign: Campaign, controller: SceneController): () => void {
  const started = Date.now();
  const played = new Set<string>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const stop = watch([campaign.chat.messages], () => {
    for (const m of campaign.chat.messages.value) {
      if (m.kind !== "move" || m.concentration || played.has(m.id)) continue;
      if (stampTime(m.hlc) < started) continue;
      played.add(m.id);
      if (visibilityOf(m, campaign.device.value.id, campaign.isGm()) !== "full") continue;
      const rolled = m.roll !== undefined || m.targets?.some((t) => t.roll);
      const timer = setTimeout(
        () => {
          timers.delete(timer);
          playMove(campaign, controller, m);
        },
        rolled ? DICE_MS : 0,
      );
      timers.add(timer);
    }
  });
  return () => {
    stop();
    for (const timer of timers) clearTimeout(timer);
  };
}

/** What a target's answer on a card looks like on their token. */
function playAnswer(
  controller: SceneController,
  { m, target }: { m: ChatMessage; target: MoveTarget },
  { field, value }: { field: string; value: unknown },
) {
  const { spectacle } = controller.renderer;
  for (const { id } of tokensOf(controller, target)) {
    if (field === saveField(target.id)) {
      if ((value as SaveAnswer).success) spectacle.shield(id);
    } else if (value === 0) spectacle.shield(id);
    else {
      const type = m.kind === "roll" ? m.damage?.type : undefined;
      const tone = type === HEALING ? "help" : "harm";
      spectacle.impact(id, { tone, type, landing: "hit" });
    }
  }
}

/** Who a card is aimed at. */
function targetsOf(m: ChatMessage): MoveTarget[] {
  if (m.kind === "move") return m.targets ?? [];
  return m.kind === "roll" ? (m.damage?.targets ?? []) : [];
}

/** Saves answered, and damage and healing applied, from now on. */
function bindAnswers(campaign: Campaign, controller: SceneController): () => void {
  let known = new Set(campaign.messageState.keys());
  return campaign.messageState.observe(() => {
    const now = new Set(campaign.messageState.keys());
    const fresh = [...now].filter((key) => !known.has(key));
    known = now;
    if (fresh.length === 0 || fresh.length > MAX_AT_ONCE) return;
    const messages = new Map(campaign.chat.messages.value.map((m) => [m.id, m]));
    for (const key of fresh) {
      const at = key.indexOf("/");
      const field = key.slice(at + 1);
      const m = messages.get(key.slice(0, at));
      if (!m || visibilityOf(m, campaign.device.value.id, campaign.isGm()) !== "full") continue;
      const target = targetsOf(m).find((t) =>
        [saveField(t.id), appliedField(t.id)].includes(field),
      );
      if (target) playAnswer(controller, { m, target }, { field, value: campaign.messageState.get(key) }); // prettier-ignore
    }
  });
}

/** An item that's turned up with a character, or gone from one or from the map. */
interface Passing {
  /** What it is: the same thing, whoever has it. */
  key: string;
  icon: string;
  characterId?: string;
  at?: Point;
  /** This device has already shown it on its way. */
  carried?: boolean;
}

const passingOf = (c: CharacterView, item: ItemInstance): Passing => ({
  key: item.defId ?? item.name,
  icon: item.icon ?? "bag",
  characterId: c.id,
});

/** What was in one inventory and isn't in the other. */
const without = (a: CharacterView, b: CharacterView): Passing[] => {
  const kept = new Set(b.inventory.map((item) => item.id));
  return a.inventory.flatMap((item) => (kept.has(item.id) ? [] : [passingOf(a, item)]));
};

/** Items changing hands, and picked up from the map. */
class ItemWatch {
  private characters: Map<string, CharacterView>;
  private tokens: Map<string, TokenElement>;
  private gains: Passing[] = [];
  private losses: Passing[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  readonly stop: () => void;

  constructor(
    private readonly campaign: Campaign,
    private readonly controller: SceneController,
  ) {
    this.characters = this.readCharacters();
    this.tokens = this.readTokens();
    const stops = [
      campaign.characters.observe(() => {
        this.syncCharacters();
      }),
      watch([controller.revision], () => {
        this.syncTokens();
      }),
    ];
    this.stop = () => {
      for (const stop of stops) stop();
      clearTimeout(this.timer);
    };
  }

  private readCharacters() {
    return new Map(listCharacters(this.campaign).map((c) => [c.id, c]));
  }

  private readTokens() {
    const items = tokensIn(this.controller).flatMap((token) =>
      token.itemDefId === undefined ? [] : [[token.id, token] as const],
    );
    return new Map(items);
  }

  private syncCharacters() {
    const before = this.characters;
    this.characters = this.readCharacters();
    const { spectacle } = this.controller.renderer;
    const level = systemOf(this.campaign).creation?.advancementField;
    const risen: string[] = [];
    for (const [id, c] of this.characters) {
      const was = before.get(id);
      // Someone who's only just arrived brings what they have with them.
      if (!was) continue;
      if (level && Number(c.data[level] ?? 0) > Number(was.data[level] ?? 0)) risen.push(id);
      this.gains.push(...without(c, was));
      this.losses.push(...without(was, c));
    }
    if (risen.length <= MAX_AT_ONCE)
      for (const id of risen) {
        const token = tokenFor(this.controller, id);
        if (token) spectacle.cheer(token.id);
      }
    this.schedule();
  }

  private syncTokens() {
    const before = this.tokens;
    this.tokens = this.readTokens();
    for (const [id, token] of before)
      if (!this.tokens.has(id))
        this.losses.push({
          key: token.itemDefId!,
          icon: token.icon ?? "bag",
          at: { x: token.x, y: token.y },
          carried: this.controller.carried.delete(id),
        });
    this.schedule();
  }

  /** Match what's come with what's gone, once both have had time to arrive. */
  private schedule() {
    if (this.timer !== undefined || (this.gains.length === 0 && this.losses.length === 0)) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      const { gains, losses } = this;
      this.gains = [];
      this.losses = [];
      if (gains.length > MAX_ITEMS) return;
      const from = pairUp(
        gains.map((item) => item.key),
        losses.map((item) => item.key),
      );
      for (const [i, gain] of gains.entries()) this.pass(gain, losses[from[i]!]);
    }, MATCH_MS);
  }

  /** Show an item reaching a character. What NPCs have between them is the GM's to know. */
  private pass(gain: Passing, loss: Passing | undefined) {
    if (loss?.carried) return;
    const ends = [gain, loss].map((end) => this.characters.get(end?.characterId ?? "")?.kind);
    if (!this.campaign.isGm() && !ends.includes("pc")) return;
    const to = tokenFor(this.controller, gain.characterId!);
    if (!to) return;
    const giver = loss?.characterId ? tokenFor(this.controller, loss.characterId) : undefined;
    void this.controller.renderer.spectacle.item(gain.icon, giver?.id ?? loss?.at ?? null, to.id);
  }
}

/** Play what happens at the table on the scene, until the returned function is called. */
function bindSpectacle(campaign: Campaign, controller: SceneController): () => void {
  const items = new ItemWatch(campaign, controller);
  const stops = [bindMoves(campaign, controller), bindAnswers(campaign, controller), items.stop];
  return () => {
    for (const stop of stops) stop();
  };
}

export default bindSpectacle;
