import { reducedMotion } from "../../ui/transition";
import { cellOr } from "../grid";
import type { Grid, Point } from "../grid";
import { DOOR_MS, swingingSegments, swungTo } from "../doorSwing";
import type { Swing } from "../doorSwing";
import { easeOut, span, spring } from "../ease";
import type { MoveStyle } from "../moveTime";
import {
  AT_REST,
  combine,
  glide,
  glidePlace,
  glidePose,
  hashPhase,
  idlePose,
  REACTION_MS,
  reactionPose,
  restless,
  WAKE_MS,
} from "../tokenMotion";
import type { Glide, Pose, Reaction } from "../tokenMotion";
import type { SceneElement, Transform, WallElement } from "../types";
import type { Segment } from "../vision";

/** The size of a cell on a scene without a grid, in px. */
const NO_GRID_CELL = 70;

/** A cell of the scene's grid, in world px, or a usual one where it has none. */
export const cellOf = (s: { readonly grid: Grid }) => cellOr(s.grid, NO_GRID_CELL);

/** How long lamps and fog take to come and go, in ms. */
const FADE_MS = 600;
/** A finished move still counts as moving this long, for a last frame drawn at rest, in ms. */
const SETTLE_MS = 50;
/** The most tokens that are seen to arrive at once. */
const MAX_ARRIVALS = 6;

/** What glides when it's moved: tokens, and the lamps they carry. */
const moves = (element: SceneElement) => element.type === "token" || element.type === "light";
/** What fades in and out as it's put down and taken away. */
const fades = (element: SceneElement) => element.type === "light" || element.type === "fog";

export interface FollowOptions {
  /** Elements this device has just moved itself. */
  dragged: { has: (id: string) => boolean };
  /** Elements just shown to this player, which fade in instead of arriving. */
  revealed: ReadonlySet<string>;
}

const styleOf = (element: SceneElement): MoveStyle =>
  element.type === "token" ? (element.moveStyle ?? "walk") : "walk";

/** What motions need of the renderer; kept apart from RenderState, which holds them. */
interface MovingScene {
  readonly grid: Grid;
  readonly elements: readonly SceneElement[];
  readonly byId: ReadonlyMap<string, SceneElement>;
  invalidate: (what: "overlay") => void;
}

/**
 * What's moving on the scene: tokens (and the lamps they carry) on their way
 * from where they were to where they are now, and tokens arriving, flinching
 * or hovering. The scene itself changes at once; this is only how it's shown.
 */
export class Motions {
  private readonly glides = new Map<string, Glide>();
  private readonly reactions = new Map<string, { kind: Reaction; start: number; away?: Point }>();

  private readonly swings = new Map<string, Swing>();
  /** When lamps, fog shapes and explored places last came onto the scene, while they fade in. */
  private readonly appeared = new Map<string, number>();
  /** Lamps and fog shapes just taken away, as they were, while they fade out. */
  private readonly gone = new Map<string, { element: SceneElement; start: number }>();
  /** The places explored so far; null until the scene's have loaded. */
  private explored: ReadonlySet<string> | null = null;

  constructor(private readonly state: MovingScene) {}

  /**
   * Play what's changed between two states of the scene: `before` is what was
   * drawn, by id. What's `dragged` here was already shown on its way.
   */
  follow(
    before: ReadonlyMap<string, SceneElement>,
    after: readonly SceneElement[],
    o: FollowOptions,
  ) {
    if (reducedMotion.matches) return;
    const now = performance.now();
    const kept = new Set<string>();
    const arrivals: string[] = [];
    for (const element of after) {
      kept.add(element.id);
      const was = before.get(element.id);
      if (!was) {
        if (fades(element)) {
          this.gone.delete(element.id);
          this.appeared.set(element.id, now);
        } else if (element.type === "token" && !o.revealed.has(element.id))
          arrivals.push(element.id);
        continue;
      }
      if (moves(element) && (was.x !== element.x || was.y !== element.y)) {
        if (!o.dragged.has(element.id)) this.move(was, element, now);
        else if (was.w === element.w && was.h === element.h) this.react(element.id, "drop");
      }
      if (element.type === "wall" && was.type === "wall" && element.door && was.door)
        this.swing(was, element, now);
    }
    // A lot at once is a scene loading, or pasted in, rather than tokens arriving.
    if (arrivals.length <= MAX_ARRIVALS) for (const id of arrivals) this.react(id, "arrive");
    for (const [id, element] of before)
      if (!kept.has(id) && fades(element)) this.gone.set(id, { element, start: now });
  }

  private swing(was: WallElement, door: WallElement, now: number) {
    const open = Boolean(door.open);
    if (Boolean(was.open) === open) return;
    this.swings.set(door.id, { from: this.openness(was, now), open, start: now });
  }

  /** How open a door is shown, 0 (shut) to 1. */
  openness(door: WallElement, now = performance.now()): number {
    const swing = this.swings.get(door.id);
    if (swing) return swungTo(swing, now);
    return door.open ? 1 : 0;
  }

  /** What a door blocks while it swings; null once it's at rest. */
  ajar(door: WallElement): Segment[] | null {
    const now = performance.now();
    const swing = this.swings.get(door.id);
    if (!swing || now >= swing.start + DOOR_MS) return null;
    return swingingSegments(door, cellOf(this.state), swungTo(swing, now));
  }

  /** Lamps and fog shapes taken away, but still fading out. */
  leaving(): SceneElement[] {
    return [...this.gone.values()].map(({ element }) => element);
  }

  /** How far a lamp's light reaches, of its full reach: it flares up as it's lit, and gutters out. */
  lightStrength(id: string): number {
    const now = performance.now();
    const lit = this.appeared.get(id);
    if (lit !== undefined) return Math.max(0.01, spring(span(now, lit, lit + FADE_MS)));
    const out = this.gone.get(id);
    if (!out) return 1;
    const p = span(now, out.start, out.start + FADE_MS);
    return Math.max(0.01, (1 - easeOut(p)) * (1 + 0.25 * Math.sin(p * 30) * (1 - p)));
  }

  /** How much of a piece of fog, or a clearing in it, is there, 0 to 1. */
  dissolved(id: string): number {
    const now = performance.now();
    const start = this.appeared.get(id);
    if (start !== undefined) return easeOut(span(now, start, start + FADE_MS));
    const out = this.gone.get(id);
    return out ? 1 - easeOut(span(now, out.start, out.start + FADE_MS)) : 1;
  }

  /** Dissolve the fog from places newly explored; those a scene opens with are simply clear. */
  explore(keys: ReadonlySet<string>) {
    if (this.explored && !reducedMotion.matches) {
      const now = performance.now();
      for (const key of keys)
        if (!this.explored.has(key)) this.appeared.set(`explored:${key}`, now);
    }
    this.explored = keys;
  }

  /** Play the move of an element from where it's shown now to where it's gone. */
  private move(before: SceneElement, after: SceneElement, now: number) {
    this.glides.set(
      after.id,
      glide(this.place(before, now), after, {
        style: styleOf(after),
        cell: cellOf(this.state),
        now,
      }),
    );
  }

  /** Play something happening to a token where it stands. */
  react(id: string, kind: Reaction, away?: Point) {
    if (reducedMotion.matches) return;
    this.reactions.set(id, { kind, start: performance.now(), ...(away ? { away } : {}) });
    this.state.invalidate("overlay");
  }

  /** The move an element is on, if it is on one. */
  under(id: string, now = performance.now()): Glide | undefined {
    const g = this.glides.get(id);
    return g && now < g.start + g.ms ? g : undefined;
  }

  /** Where an element is shown: on its way, or simply where it is. */
  place(element: SceneElement, now = performance.now()): Transform {
    const g = this.under(element.id, now);
    return g ? { ...element, ...glidePlace(g, now) } : element;
  }

  /** How a token is drawn, apart from its place. */
  pose(element: SceneElement, now: number): Pose {
    const g = this.under(element.id, now);
    const style = styleOf(element);
    let pose = AT_REST;
    if (g) pose = glidePose(g, now);
    else if (restless(style) && !reducedMotion.matches)
      pose = idlePose(style, now / 1000, hashPhase(element.id));
    const reaction = this.reactions.get(element.id);
    return reaction
      ? combine(pose, reactionPose(reaction.kind, now - reaction.start, reaction.away))
      : pose;
  }

  /** Every move under way or just over, with what it leaves behind still fading. */
  wakes(): ReadonlyMap<string, Glide> {
    return this.glides;
  }

  /** Forget what's over. What's still going: elements moving, anything that changes light, sight or fog, or anything at all. */
  settle(now: number): { moving: ReadonlySet<string>; active: boolean; lighting: boolean } {
    const swinging = this.swings.size > 0;
    const fading = this.appeared.size + this.gone.size > 0;
    const moving = new Set<string>();
    for (const [id, g] of this.glides) {
      if (now < g.start + g.ms + SETTLE_MS) moving.add(id);
      if (now >= g.start + g.ms + WAKE_MS || !this.state.byId.has(id)) this.glides.delete(id);
    }
    for (const [id, r] of this.reactions)
      if (now >= r.start + REACTION_MS[r.kind] || !this.state.byId.has(id))
        this.reactions.delete(id);
    for (const [id, swing] of this.swings) if (now >= swing.start + DOOR_MS) this.swings.delete(id);
    for (const [id, start] of this.appeared) if (now >= start + FADE_MS) this.appeared.delete(id);
    for (const [id, { start }] of this.gone) if (now >= start + FADE_MS) this.gone.delete(id);
    // What's just finished still needs a last frame, drawn at rest.
    const lighting = swinging || fading || moving.size > 0;
    return {
      moving,
      active: lighting || this.glides.size > 0 || this.reactions.size > 0,
      lighting,
    };
  }

  /** Whether any token drawn is never quite still. */
  restless(shown: (id: string) => boolean): boolean {
    return (
      !reducedMotion.matches &&
      this.state.elements.some((e) => e.type === "token" && restless(e.moveStyle) && shown(e.id))
    );
  }

  clear() {
    for (const map of [this.glides, this.reactions, this.swings, this.appeared, this.gone])
      map.clear();
    this.explored = null;
  }
}
