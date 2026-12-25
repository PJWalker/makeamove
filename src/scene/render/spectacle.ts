import { Container, Graphics, Sprite } from "pixi.js";
import type { Texture } from "pixi.js";
import { isString } from "../../lib/guards";
import { reducedMotion } from "../../ui/transition";
import { toScreen } from "../camera";
import { conditionLook } from "../conditionLooks";
import type { ConditionLook } from "../conditionLooks";
import { arch, easeInOut, easeOut, mix, span } from "../ease";
import { fromLocal, shapeOutline } from "../geometry";
import type { Point } from "../grid";
import { hashPhase } from "../tokenMotion";
import { lookOf } from "../strikeLooks";
import type { StrikeLook } from "../strikeLooks";
import type { Landing, Tone } from "../strikeRules";
import type { ShapeGeometry, TokenElement, Transform } from "../types";
import type { TokenMarks } from "../tokenMarks";
import drawConditionLook from "./conditionLooks";
import { cellOf } from "./motions";
import type { RenderState } from "./state";
import { drawCheer, drawFlight, drawImpact, drawShield, glow, ripple, scatter } from "./strikes";
import { flat } from "./style";
import { iconTextureFor } from "./textures";
import { drawWake } from "./wakes";

/** Someone or somewhere an effect starts or ends: a token, by id, or a place in the world. */
export type Anchor = Point | string;

/** An action, as it lands on one target. */
export interface Strike {
  actor?: string | undefined;
  target: string;
  tone: Tone;
  /** The type of damage it does, or "healing". */
  type?: string | undefined;
  landing: Landing;
}

/** Something playing out: `draw` gets how far through it is, 0 to 1. */
interface Play {
  start: number;
  ms: number;
  /** The tokens it can't be seen without: on the scene, and shown to this device. */
  tokens: string[];
  draw: (p: number) => void;
  /** Called once, when it starts. */
  begin?: () => void;
  /** Called once it's over, seen or not. */
  end?: () => void;
}

const FLIGHT_MS = { min: 260, perCell: 45, max: 700 };
const IMPACT_MS = 620;
const HELP_MS = 950;
const SHIELD_MS = 800;
const ITEM_MS = 750;
const AREA_MS = 750;
const CHEER_MS = 1300;
const POP_MS = 420;
/** Between one target of an action and the next, in ms. */
const STAGGER_MS = 90;
/** An actor this close, in cells between middles, strikes by hand rather than from afar. */
const MELEE_CELLS = 1.6;
/** The most effects at once; any more are dropped. */
const MAX_PLAYS = 60;

/**
 * What happens on the scene, played out for the table: actions flying to
 * their targets, items changing hands, areas bursting, conditions showing,
 * and what tokens leave behind as they move. It's painted under sight and
 * fog (fog.ts's `stack`), and skips tokens this device isn't shown, so it
 * never gives anything away. Nothing plays under reduced motion.
 */
export class Spectacle {
  readonly view = new Container();
  private readonly g = new Graphics();
  private readonly icons = new Container();
  private plays: Play[] = [];
  private seed = 1;
  /** Whether a token is shown to this device. */
  shown: (token: TokenElement) => boolean = () => true;
  /** Whether a place is in the open to this device. */
  clear: (p: Point) => boolean = () => true;
  private marksFor: (tokenId: string, characterId?: string) => TokenMarks = () => ({
    pips: [],
    turn: false,
  });
  /** Each token's looks, until its marks change. */
  private readonly looks = new Map<string, Set<ConditionLook>>();

  constructor(private readonly state: RenderState) {
    this.view.addChild(this.g, this.icons);
  }

  setMarks(marksFor: (tokenId: string, characterId?: string) => TokenMarks) {
    this.marksFor = marksFor;
    this.looks.clear();
  }

  /** An action striking (or helping) its targets, from its actor's token if there is one. */
  strike(strikes: readonly Strike[]) {
    for (const [i, s] of strikes.entries()) this.strikeOne(s, performance.now() + i * STAGGER_MS);
  }

  private strikeOne(s: Strike, now: number) {
    const target = this.token(s.target);
    if (!target || !this.shown(target)) return;
    const actor = s.actor === undefined ? undefined : this.token(s.actor);
    const look = lookOf(s.tone, s.type);
    // Someone acting on themselves, or whom this device can't see, sends nothing across the map.
    if (!actor || actor.id === target.id || !this.shown(actor)) {
      if (s.landing !== "miss") this.impact(s.target, s, now);
      return;
    }
    const cells = Math.hypot(target.x - actor.x, target.y - actor.y) / cellOf(this.state);
    const reach = MELEE_CELLS + (actor.w + target.w) / (2 * cellOf(this.state)) - 1;
    const melee = s.tone === "harm" && look.matter === "slash" && cells <= reach;
    const seed = this.seed++;
    const ms = melee
      ? 130
      : Math.min(FLIGHT_MS.max, FLIGHT_MS.min + FLIGHT_MS.perCell * cells) *
        (s.tone === "help" ? 1.4 : 1);
    const length = cells * cellOf(this.state) || 1;
    const toward = { x: (target.x - actor.x) / length, y: (target.y - actor.y) / length };
    this.play({
      start: now,
      ms,
      tokens: [actor.id, target.id],
      begin: () => {
        if (s.tone === "harm") this.state.motions.react(actor.id, melee ? "lunge" : "cast", toward);
        else this.state.motions.react(actor.id, "drop");
      },
      draw: (p) => {
        if (melee) return;
        const u = this.u();
        drawFlight(
          this.g,
          {
            from: this.at(actor.id)!,
            to: this.at(target.id)!,
            tone: s.tone,
            look,
            missed: s.landing === "miss",
            seed,
            u,
          },
          p,
        );
      },
      end: () => {
        if (s.landing === "miss") {
          // It goes by, and they've ducked it.
          this.state.motions.react(target.id, "dodge", { x: -toward.y, y: toward.x });
        } else this.impact(target.id, s, performance.now(), toward);
      },
    });
  }

  /** Something landing on a token: damage, healing, or whatever an action does. */
  impact(
    id: string,
    { tone, type, landing }: Pick<Strike, "landing" | "tone" | "type">,
    start = performance.now(),
    away?: Point,
  ) {
    const look = lookOf(tone, type);
    const seed = this.seed++;
    this.play({
      start,
      ms: tone === "help" ? HELP_MS : IMPACT_MS,
      tokens: [id],
      begin: () => {
        if (tone === "harm")
          this.state.motions.react(id, landing === "crit" ? "crit" : "flinch", away);
      },
      draw: (p) => {
        const spot = { at: this.at(id)!, r: this.radius(id), u: this.u(), look, seed };
        drawImpact(this.g, { ...spot, tone, big: landing === "crit" }, p);
      },
    });
  }

  /** A target resisting: a shield flashes up. */
  shield(id: string) {
    this.play({
      start: performance.now(),
      ms: SHIELD_MS,
      tokens: [id],
      draw: (p) => {
        drawShield(this.g, this.at(id)!, this.radius(id), p);
      },
    });
  }

  /** Someone levelling up. */
  cheer(id: string) {
    const look = lookOf("help");
    const seed = this.seed++;
    this.play({
      start: performance.now(),
      ms: CHEER_MS,
      tokens: [id],
      begin: () => {
        this.state.motions.react(id, "cheer");
      },
      draw: (p) => {
        drawCheer(this.g, { at: this.at(id)!, r: this.radius(id), u: this.u(), look, seed }, p);
      },
    });
  }

  /** An item going from one place to another; with no `from`, it drops in from above. */
  async item(icon: string, from: Anchor | null, to: Anchor) {
    const texture = await iconTextureFor(icon);
    if (!texture) return;
    let sprite: Sprite | undefined;
    this.play({
      start: performance.now(),
      ms: ITEM_MS,
      tokens: [from, to].filter(isString),
      draw: (p) => {
        sprite ??= this.icon(texture);
        this.drawItem(sprite, from, to, p);
      },
      end: () => {
        sprite?.destroy();
        if (isString(to)) this.state.motions.react(to, "drop");
      },
    });
  }

  private icon(texture: Texture): Sprite {
    const sprite = new Sprite({ texture, anchor: 0.5 });
    this.icons.addChild(sprite);
    return sprite;
  }

  private drawItem(sprite: Sprite, from: Anchor | null, to: Anchor, p: number) {
    const u = this.u();
    const b = this.at(to)!;
    const a = from === null ? { x: b.x, y: b.y - u * 1.3 } : this.at(from)!;
    const k = easeInOut(p);
    const height = from === null ? 0 : Math.min(u * 1.6, Math.hypot(b.x - a.x, b.y - a.y) * 0.35);
    const x = mix(a.x, b.x, k);
    const y = mix(a.y, b.y, k) - height * arch(k);
    const size = u * 0.62 * (0.75 + 0.35 * arch(p)) * (1 - 0.6 * span(p, 0.85, 1));
    const alpha = span(p, 0, 0.12) * (1 - span(p, 0.92, 1));
    glow(this.g, { x, y }, size * 0.95, 0xf0_c2_4b, alpha);
    this.g
      .circle(x, y, size * 0.62)
      .fill({ color: 0x23_26_30, alpha: 0.92 * alpha })
      .stroke({ color: 0xf0_c2_4b, width: 2, alpha });
    sprite.visible = true;
    sprite.position.set(x, y);
    sprite.setSize(size * 0.85);
    sprite.alpha = alpha;
    sprite.rotation = 0.25 * Math.sin(p * Math.PI * 2);
  }

  /** An action's area going off: it fills outward from its origin, striking each target as it gets there. */
  area(
    shape: ShapeGeometry & Transform,
    { tone, type }: Pick<Strike, "tone" | "type">,
    strikes: readonly Strike[],
  ) {
    const look = lookOf(tone, type);
    const seed = this.seed++;
    const now = performance.now();
    // Cones and lines start from their near end; anything else from its middle.
    const origin = shape.shape === "cone" || shape.shape === "line" ? { x: -shape.w / 2, y: 0 } : { x: 0, y: 0 }; // prettier-ignore
    const outline = shapeOutline(shape, shape.w, shape.h);
    const reach = Math.max(...outline.map((p) => Math.hypot(p.x - origin.x, p.y - origin.y)), 1);
    this.play({
      start: now,
      ms: AREA_MS + 250,
      tokens: [],
      draw: (p) => {
        const front = easeOut(span(p, 0, 0.75));
        const fade = 1 - span(p, 0.55, 1);
        const place = (local: Point, k: number) =>
          toScreen(
            this.state.camera,
            fromLocal(shape, {
              x: origin.x + (local.x - origin.x) * k,
              y: origin.y + (local.y - origin.y) * k,
            }),
          );
        this.drawBurst(outline, place, { look, front, fade, seed });
      },
    });
    const from = fromLocal(shape, origin);
    for (const s of strikes) {
      const target = this.token(s.target);
      if (!target || s.landing === "miss") continue;
      const dx = target.x - from.x;
      const dy = target.y - from.y;
      const d = Math.hypot(dx, dy) || 1;
      const delay = 0.6 * AREA_MS * Math.min(1, d / reach);
      this.impact(s.target, s, now + delay, { x: dx / d, y: dy / d });
    }
  }

  private drawBurst(
    outline: Point[],
    place: (local: Point, k: number) => Point,
    o: { look: StrikeLook; front: number; fade: number; seed: number },
  ) {
    const u = this.u();
    const at = (k: number) => flat(outline.map((p) => place(p, k)));
    this.g.poly(at(o.front)).fill({ color: o.look.glow, alpha: 0.34 * o.fade });
    this.g
      .poly(at(o.front))
      .stroke({ color: o.look.core, width: u * 0.08, alpha: o.fade, join: "round" });
    // Pieces thrown out along with the front.
    for (let i = 0; i < 26; i++) {
      const edge = scatter(o.seed, i) * outline.length;
      const n = Math.floor(edge);
      const a = outline[n]!;
      const b = outline[(n + 1) % outline.length]!;
      const local = { x: mix(a.x, b.x, edge - n), y: mix(a.y, b.y, edge - n) };
      const on = place(local, o.front * (0.45 + 0.5 * scatter(o.seed, i + 40)));
      glow(this.g, on, u * 0.16 * (0.5 + scatter(o.seed, i + 80)), o.look.core, o.fade);
    }
  }

  /** A condition ending: its pip pops, where it was on the token (`dx`, `dy` from its middle, on screen). */
  pop(id: string, colour: string, offset: Point) {
    const seed = this.seed++;
    this.play({
      start: performance.now(),
      ms: POP_MS,
      tokens: [id],
      draw: (p) => {
        const c = this.at(id)!;
        const at = { x: c.x + offset.x, y: c.y + offset.y };
        const out = easeOut(p);
        this.g
          .circle(at.x, at.y, 5 + 9 * out)
          .stroke({ color: colour, width: 3 * (1 - p) + 0.5, alpha: 1 - p });
        for (let i = 0; i < 6; i++) {
          const angle = ((i + scatter(seed, i)) / 6) * Math.PI * 2;
          const d = 5 + 14 * out;
          this.g
            .circle(at.x + Math.cos(angle) * d, at.y + Math.sin(angle) * d, 2.4 * (1 - p))
            .fill({ color: colour, alpha: 1 - p });
        }
      },
    });
  }

  /** Someone doing something to no one in particular. */
  act(id: string) {
    const look = lookOf("neutral");
    this.play({
      start: performance.now(),
      ms: IMPACT_MS,
      tokens: [id],
      draw: (p) => {
        ripple(this.g, { at: this.at(id)!, r: this.radius(id), look }, p);
      },
    });
  }

  /** The looks of a token's conditions, each once. */
  looksOf(token: TokenElement): Set<ConditionLook> {
    const key = `${token.id}:${token.characterId ?? ""}`;
    let looks = this.looks.get(key);
    if (!looks) {
      const { pips } = this.marksFor(token.id, token.characterId);
      looks = new Set(pips.map((p) => conditionLook(p.name)).filter((l) => l !== undefined));
      this.looks.set(key, looks);
    }
    return looks;
  }

  /** Draw a frame. Whether anything's still playing, and whether any condition is showing on a token. */
  draw(now: number): { playing: boolean; lasting: boolean } {
    const { camera } = this.state;
    // Drawn in screen px, inside the world, which the camera moves.
    this.view.scale.set(1 / camera.zoom);
    this.view.position.set(-camera.x / camera.zoom, -camera.y / camera.zoom);
    this.g.clear();
    for (const icon of this.icons.children) icon.visible = false;
    this.drawWakes(now);
    const lasting = this.drawLooks(now);
    const over: Play[] = [];
    this.plays = this.plays.filter((play) => {
      if (now < play.start) return true;
      play.begin?.();
      delete play.begin;
      const p = (now - play.start) / play.ms;
      if (p >= 1) {
        over.push(play);
        return false;
      }
      if (play.tokens.every((id) => this.showing(id))) play.draw(p);
      return true;
    });
    for (const play of over) play.end?.();
    return { playing: this.plays.length > 0 || over.length > 0, lasting };
  }

  clearAll() {
    for (const icon of this.icons.removeChildren()) icon.destroy();
    this.plays = [];
  }

  private drawWakes(now: number) {
    for (const [id, wake] of this.state.motions.wakes()) {
      const token = this.token(id);
      if (!token || !this.shown(token)) continue;
      drawWake(
        this.g,
        wake,
        {
          toScreen: (p) => toScreen(this.state.camera, this.state.elevations.seenAt(token, p)),
          clear: this.clear,
          u: this.u(),
          r: this.radius(id),
        },
        now,
      );
    }
  }

  private drawLooks(now: number): boolean {
    const time = reducedMotion.matches ? 0.8 : now / 1000;
    let any = false;
    for (const element of this.state.elements) {
      if (element.type !== "token") continue;
      const looks = this.looksOf(element);
      if (looks.size === 0 || !this.showing(element.id)) continue;
      any = true;
      const on = {
        at: this.at(element.id)!,
        r: this.radius(element.id),
        seed: hashPhase(element.id),
      };
      for (const look of looks) drawConditionLook(this.g, look, on, time + on.seed);
    }
    return any && !reducedMotion.matches;
  }

  private play(play: Play) {
    if (reducedMotion.matches || this.plays.length >= MAX_PLAYS) return;
    this.plays.push(play);
    this.state.invalidate("presence");
  }

  private token(id: string): TokenElement | undefined {
    const element = this.state.byId.get(id);
    return element?.type === "token" ? element : undefined;
  }

  private showing(id: string): boolean {
    const token = this.token(id);
    return token !== undefined && !this.state.hidden.has(id) && this.shown(token);
  }

  /** A cell, in screen px. */
  private u(): number {
    return cellOf(this.state) * this.state.camera.zoom;
  }

  private radius(id: string): number {
    const token = this.token(id);
    return token ? (Math.max(token.w, token.h) / 2) * this.state.camera.zoom : 0;
  }

  /** Where an anchor is on screen; nowhere if its token has gone. */
  private at(anchor: Anchor): Point | undefined {
    if (!isString(anchor)) return toScreen(this.state.camera, anchor);
    const token = this.token(anchor);
    return token && toScreen(this.state.camera, this.state.elevations.seen(token));
  }
}
