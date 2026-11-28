import {
  actingCharacterId,
  canEdit,
  getCharacter,
  listCharacters,
} from "../../features/characters/api";
import type { TokenElement } from "../../scene/types";
import type { CampaignContext } from "../campaignContext";
import { CONTEXT, EMPTY, fill } from "./slots";
import type { Signature, Word } from "./slots";
import { scanSentenceWords } from "./sentenceMatch";
import type { Action, AnyTableCommand, Offer, Target, TargetKind } from "./types";
import { actionFor, registered } from "./views";

/*
 * Sentences in the palette: names of characters and tokens, and the words
 * of a command, in any order: "Mira hack and slash goblin", "goblin lock",
 * "selected delete". Names fill a command's slots (slots.ts); what's left
 * is matched against the commands that fit. Slots no name fills come from
 * the context: the acting character acts, on the hovered token.
 */

/** Something a name can stand for: a character, its or others' tokens on the open scene, or the selection. */
export interface Entity {
  id: string;
  name: string;
  /** The name's words, lower case, as they're matched. */
  words: string[];
  kind: "character" | "selection" | "token";
  characterId?: string;
  /** True when this is the player's own acting character. */
  isSelf?: boolean;
  /** A character the player plays, who can act. */
  actor: boolean;
  /** Its tokens on the open scene. */
  tokenIds: string[];
}

/** A name as typed in a sentence. */
export interface Named {
  entity: Entity;
  beforeVerb: boolean;
}

/** A sentence, read: the names in it, and the rest, which says what to do. */
export interface Reading {
  names: Named[];
  verb: string;
  /** Names the last thing typed could be the start of, to complete it to. */
  completions: Entity[];
}

/** How many words of a name the palette offers to complete. */
const COMPLETED_WORDS = 3;

const wordsOf = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean);

/** Everything the open campaign's names can stand for. */
export function entities(context: CampaignContext): Entity[] {
  const { campaign } = context;
  const o = context.canvas.canvasCommands.value;
  const tokens = (o?.controller.allElements() ?? []).filter(
    (element): element is TokenElement => element.type === "token",
  );
  const tokensOf = (id: string) => tokens.flatMap((t) => (t.characterId === id ? [t.id] : []));
  const selfId = actingCharacterId(campaign);
  const out: Entity[] = listCharacters(campaign).map((c) => ({
    id: c.id,
    name: c.name,
    words: wordsOf(c.name),
    kind: "character",
    characterId: c.id,
    ...(c.id === selfId && canEdit(campaign, c) ? { isSelf: true } : {}),
    actor: canEdit(campaign, c),
    tokenIds: tokensOf(c.id),
  }));
  // Tokens that aren't a character's, one name for all those that share it ("goblin").
  const byName = new Map<string, Entity>();
  for (const t of tokens) {
    if (t.characterId && getCharacter(campaign, t.characterId)) continue;
    const key = t.name.trim().toLowerCase();
    if (!key) continue;
    const e = byName.get(key) ?? {
      id: `token:${key}`,
      name: t.name.trim(),
      words: wordsOf(key),
      kind: "token" as const,
      actor: false,
      tokenIds: [],
    };
    e.tokenIds.push(t.id);
    byName.set(key, e);
  }
  out.push(...byName.values());
  const selected = o?.controller.selection.value ?? [];
  out.push({
    id: "selected",
    name: "Selected",
    words: ["selected"],
    kind: "selection",
    actor: false,
    tokenIds: selected,
  });
  const me = getCharacter(campaign, selfId);
  if (me && canEdit(campaign, me))
    out.push({
      id: `me:${me.id}`,
      name: me.name,
      words: ["me"],
      kind: "character",
      characterId: me.id,
      actor: true,
      tokenIds: [],
    });
  return out.filter((e) => e.words.length > 0);
}

/** Distinct entities shown in the palette's Subject and Object pickers. */
export function pickerEntities(known: Entity[]): Entity[] {
  return known.filter((e) => {
    if (e.id.startsWith("me:")) return false;
    if (e.kind === "selection" && e.tokenIds.length === 0) return false;
    return true;
  });
}

/** Map a list of canvas element IDs (selection or targets) to the best matching Entity. */
function entityForIds(
  context: CampaignContext,
  ids: readonly string[],
  known: Entity[],
): Entity | null {
  if (ids.length === 0) return null;
  const o = context.canvas.canvasCommands.value;
  const elements = ids
    .map((id) => o?.controller.element(id))
    .filter((e): e is NonNullable<typeof e> => Boolean(e));
  const tokens = elements.filter((e): e is TokenElement => e.type === "token");

  if (tokens.length === ids.length && tokens.length > 0) {
    const charId = tokens[0]!.characterId;
    if (charId && tokens.every((t) => t.characterId === charId)) {
      const charEntity = known.find((e) => e.id === charId);
      if (charEntity) return charEntity;
    }
    const firstName = tokens[0]!.name.trim();
    const key = firstName.toLowerCase();
    if (key && tokens.every((t) => t.name.trim().toLowerCase() === key)) {
      return {
        id: `token:${key}`,
        name: tokens.length === 1 ? firstName : `${String(tokens.length)} ${firstName}`,
        words: wordsOf(key),
        kind: "token",
        actor: false,
        tokenIds: [...ids],
      };
    }
  }

  return {
    id: "selected",
    name: ids.length === 1 ? "Selected" : `${String(ids.length)} selected`,
    words: ["selected"],
    kind: "selection",
    actor: false,
    tokenIds: [...ids],
  };
}

/** Initial Subject and Object when the palette opens: selection -> Subject (else self), target/hover -> Object. */
export function initialSlots(
  context: CampaignContext,
  known: Entity[],
): { subject: Entity | null; object: Entity | null } {
  const o = context.canvas.canvasCommands.value;
  const selected = o?.controller.selection.value ?? [];
  const self = known.find((e) => e.isSelf) ?? null;
  const subject = entityForIds(context, selected, known) ?? self;

  const targetIds = o?.controller.targets.value ?? [];
  const hovered = o?.controller.hoveredToken.value;
  let objectIds: readonly string[] = targetIds;
  if (objectIds.length === 0 && hovered) objectIds = [hovered];
  const rawObject = entityForIds(context, objectIds, known);
  const sameAsSubject =
    rawObject?.id === subject?.id && rawObject?.tokenIds.join(",") === subject?.tokenIds.join(",");
  const object = sameAsSubject ? null : rawObject;

  return { subject, object };
}

/**
 * Read a sentence: whole names, longest first, are names; filler words are
 * dropped; the rest says what to do.
 */
export function readSentence(text: string, known: Entity[]): Reading {
  const words = wordsOf(text);
  const longestFirst = known.toSorted((a, b) => b.words.length - a.words.length);
  const scanned = scanSentenceWords(words, longestFirst);
  const names: Named[] = scanned.matches.map((match) => ({
    entity: longestFirst[match.entityIndex]!,
    beforeVerb: match.beforeVerb,
  }));
  return {
    names,
    verb: scanned.verb.join(" "),
    completions: scanned.lastIsName || /\s$/.test(text) ? [] : completing(words, known),
  };
}

/** Names the last one to three words typed are the start of. */
function completing(words: string[], known: Entity[]): Entity[] {
  for (let n = Math.min(COMPLETED_WORDS, words.length); n > 0; n--) {
    const typed = words.slice(-n).join(" ");
    const found = known.filter((e) => {
      const name = e.words.join(" ");
      return name !== typed && name.startsWith(typed);
    });
    if (found.length > 0) return found;
  }
  return [];
}

/** The text with its last words completed to `entity`'s name. */
export function complete(text: string, entity: Entity): string {
  const words = text.trimEnd().split(/\s+/);
  for (let n = Math.min(COMPLETED_WORDS, words.length); n > 0; n--) {
    const typed = words.slice(-n).join(" ").toLowerCase();
    if (entity.words.join(" ").startsWith(typed))
      return `${[...words.slice(0, -n), entity.name].join(" ")} `;
  }
  return `${text} ${entity.name} `;
}

/** What an entity is as a target of `kind`, if it can be one. */
function asTarget(context: CampaignContext, e: Entity, kind: TargetKind): Target | undefined {
  const sceneId = context.canvas.canvasCommands.value?.sceneId;
  if (kind === "selection" && sceneId && e.tokenIds.length > 0)
    return { kind, sceneId, ids: e.tokenIds };
  if (kind === "character" && e.characterId) return { kind, id: e.characterId };
  return undefined;
}

/** One way a command reads a sentence: its slots, what it acts on, and the calls it offers for them. */
interface Verb {
  command: AnyTableCommand;
  signature: Signature;
  takes: TargetKind[];
  preposition?: string;
  offers: (actor: string | undefined, object: Target | undefined) => Offer<unknown>[];
}

/** A command acting on what its menu for `kind` is opened on: "goblin lock". */
function menuVerb(
  context: CampaignContext,
  command: AnyTableCommand,
  kind: "character" | "selection",
): Verb | undefined {
  const signature: Signature = { subject: "none", object: "required" };
  const plain = (offers: Offer<unknown>[]) => offers.map((o) => ({ ...o, verb: undefined }));
  if (kind === "selection") {
    const offered = command.menu?.selection;
    return offered
      ? {
          command,
          signature,
          takes: [kind],
          offers: (_, o) => (o?.kind === kind ? plain(offered(context, o)) : []),
        }
      : undefined;
  }
  const offered = command.menu?.character;
  return offered
    ? {
        command,
        signature,
        takes: [kind],
        offers: (_, o) => (o?.kind === kind ? plain(offered(context, o)) : []),
      }
    : undefined;
}

/** Every way the table's commands read sentences: their own, and acting on what their menus are for. */
function verbs(context: CampaignContext): Verb[] {
  const out: Verb[] = [];
  for (const command of registered(context)) {
    const { sentence } = command;
    if (sentence) {
      out.push({
        command,
        signature: { subject: "required", object: sentence.object },
        takes: sentence.takes ?? ["selection"],
        ...(sentence.preposition ? { preposition: sentence.preposition } : {}),
        offers: (actor, object) => (actor ? sentence.offers(context, actor, object) : []),
      });
    }
    for (const kind of ["selection", "character"] as const) {
      const verb = menuVerb(context, command, kind);
      if (verb) out.push(verb);
    }
  }
  return out;
}

/** What the context fills empty slots with: the acting character, and the hovered token. */
function defaults(context: CampaignContext): { actor?: string; object?: Target } {
  const { campaign } = context;
  const me = getCharacter(campaign, actingCharacterId(campaign));
  const o = context.canvas.canvasCommands.value;
  const hovered = o?.controller.hoveredToken.value;
  return {
    ...(me && canEdit(campaign, me) ? { actor: me.id } : {}),
    ...(o && hovered ? { object: { kind: "selection", sceneId: o.sceneId, ids: [hovered] } } : {}),
  };
}

/** The name a target is shown by. */
function targetName(context: CampaignContext, target: Target, known: Entity[]): string {
  if (target.kind === "character") return getCharacter(context.campaign, target.id)?.name ?? "";
  if (target.kind !== "selection") return "";
  const ids = target.ids.join(" ");
  const named = known.find((e) => e.tokenIds.join(" ") === ids);
  const one = context.canvas.canvasCommands.value?.controller.element(target.ids[0] ?? "");
  if (named) return named.name;
  return one?.type === "token" ? one.name : "Selected";
}

/** A slot's filling: a typed name's, the context's, or nothing. */
function slot<T>(at: number, typed: (index: number) => T | undefined, context: T | undefined) {
  if (at === CONTEXT) return context;
  return at === EMPTY ? undefined : typed(at);
}

/** How a verb reads the names typed: who acts and what on, if it reads them at all. */
function reads(context: CampaignContext, verb: Verb, names: Named[]) {
  const targetOf = (e: Entity) =>
    verb.takes.map((kind) => asTarget(context, e, kind)).find((t) => t !== undefined);
  const words: Word[] = names.map(({ entity, beforeVerb }) => ({
    actor: entity.actor && entity.characterId !== undefined,
    object: targetOf(entity) !== undefined,
    beforeVerb,
  }));
  const fallback = defaults(context);
  const f = fill(verb.signature, words, {
    subject: fallback.actor !== undefined,
    object: fallback.object !== undefined,
  });
  if (!f.ok) return undefined;
  // With no names typed, the palette already lists what uses only the acting character.
  if (names.length === 0 && f.object !== CONTEXT) return undefined;
  const actor = slot(f.subject, (index) => names[index]?.entity.characterId, fallback.actor);
  const object = slot(
    f.object,
    (index) => names[index] && targetOf(names[index].entity),
    fallback.object,
  );
  return { actor, object };
}

/**
 * The calls a sentence makes: for each command that reads it, the calls it
 * offers once its slots are filled. With no names typed, only calls that act
 * on the hovered token, since the palette lists the rest already.
 */
export function sentenceActions(
  context: CampaignContext,
  reading: Reading,
  known: Entity[],
): Action[] {
  const out = new Map<string, Action>();
  for (const verb of verbs(context)) {
    const read = reads(context, verb, reading.names);
    if (!read) continue;
    const { actor, object } = read;
    const detail = [
      actor && getCharacter(context.campaign, actor)?.name,
      object && targetName(context, object, known),
    ]
      .filter(Boolean)
      .join(" → ");
    for (const offer of verb.offers(actor, object)) {
      if (context.commands.permits(verb.command, offer.params) !== true) continue;
      const action = actionFor(context, verb.command, { ...offer, ...(detail ? { detail } : {}) });
      if (!out.has(action.id)) out.set(action.id, checkedRun(context, action));
    }
  }
  return [...out.values()];
}

/** Explicit Subject and Object slots from the palette. */
export interface SvoSlots {
  subject: Entity | null;
  object: Entity | null;
}

/** How a verb reads explicit Subject and Object slots from the palette. */
function readsSlots(context: CampaignContext, verb: Verb, { subject, object }: SvoSlots) {
  const targetOf = (e: Entity) =>
    verb.takes.map((kind) => asTarget(context, e, kind)).find((t) => t !== undefined);
  const noContext = { subject: false, object: false };

  if (verb.signature.subject !== "none") {
    const entries: { entity: Entity; slot: "object" | "subject"; beforeVerb: boolean }[] = [];
    if (subject) entries.push({ entity: subject, slot: "subject", beforeVerb: true });
    if (object && verb.signature.object !== "none")
      entries.push({ entity: object, slot: "object", beforeVerb: false });
    const words: Word[] = entries.map(({ entity, beforeVerb }) => ({
      actor: entity.actor && entity.characterId !== undefined,
      object: targetOf(entity) !== undefined,
      beforeVerb,
    }));
    const f = fill(verb.signature, words, noContext);
    if (!f.ok) return undefined;
    const actor = f.subject >= 0 ? entries[f.subject]?.entity.characterId : undefined;
    const objTarget =
      f.object >= 0 && entries[f.object] ? targetOf(entries[f.object]!.entity) : undefined;
    return {
      actor,
      object: objTarget,
      uses: {
        subject: f.subject >= 0 && entries[f.subject]?.slot === "subject",
        object: f.object >= 0 && entries[f.object]?.slot === "object",
      },
    };
  }

  for (const [slotName, entity] of [
    ["subject", subject],
    ["object", object],
  ] as const) {
    if (!entity) continue;
    const target = targetOf(entity);
    if (!target) continue;
    if (fill(verb.signature, [{ actor: false, object: true, beforeVerb: true }], noContext).ok) {
      return {
        actor: undefined,
        object: target,
        uses: { subject: slotName === "subject", object: slotName === "object" },
      };
    }
  }
  return undefined;
}

/** Actions bound to the palette's explicit Subject and Object slots. */
export function svoActions(context: CampaignContext, slots: SvoSlots, known: Entity[]): Action[] {
  const out = new Map<string, Action>();
  for (const verb of verbs(context)) {
    const read = readsSlots(context, verb, slots);
    if (!read) continue;
    const { actor, object: objTarget, uses } = read;
    const detail = [
      actor && getCharacter(context.campaign, actor)?.name,
      objTarget && targetName(context, objTarget, known),
    ]
      .filter(Boolean)
      .join(" → ");
    for (const offer of verb.offers(actor, objTarget)) {
      if (context.commands.permits(verb.command, offer.params) !== true) continue;
      const action = actionFor(context, verb.command, {
        ...offer,
        ...(detail ? { detail } : {}),
        ...(verb.preposition && !offer.preposition ? { preposition: verb.preposition } : {}),
      });
      if (!out.has(action.id)) out.set(action.id, { ...checkedRun(context, action), uses });
    }
  }
  return [...out.values()];
}

/**
 * Runs a sentence's call only if it reads back as one the command accepts:
 * whatever a sentence names, what runs is a call that passes its guard.
 */
function checkedRun(context: CampaignContext, action: Action): Action {
  return {
    ...action,
    run: () => {
      if (context.commands.resolve(action.id)) action.run();
    },
  };
}
