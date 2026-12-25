import type { Point } from "./grid";
import { arch, clamp01, easeInOut, easeOut, mix, span, spring } from "./ease";
import { moveMs } from "./moveTime";
import type { MoveStyle } from "./moveTime";

/*
 * How tokens move about the scene, as pure functions of time: gliding from
 * place to place in their own style, arriving, being struck, and hovering or
 * bobbing where they are. render/motions.ts plays them.
 */

export const MOVE_STYLES: { id: MoveStyle; label: string }[] = [
  { id: "walk", label: "Walk" },
  { id: "jump", label: "Jump" },
  { id: "fly", label: "Fly" },
  { id: "swim", label: "Swim" },
  { id: "burrow", label: "Burrow" },
  { id: "teleport", label: "Teleport" },
];

/** How a token's drawing differs, for a moment, from the token at rest. */
export interface Pose {
  /** How high off its height it is, in cells: its shadow falls further away. */
  lift: number;
  scale: number;
  /** Radians. */
  tilt: number;
  alpha: number;
  /** Shaken this far from its place, in cells. */
  dx: number;
  dy: number;
}

export const AT_REST: Pose = { lift: 0, scale: 1, tilt: 0, alpha: 1, dx: 0, dy: 0 };

/** Both poses at once. */
export const combine = (a: Pose, b: Pose): Pose => ({
  lift: a.lift + b.lift,
  scale: a.scale * b.scale,
  tilt: a.tilt + b.tilt,
  alpha: a.alpha * b.alpha,
  dx: a.dx + b.dx,
  dy: a.dy + b.dy,
});

/** A token on its way from one place to another. */
export interface Glide {
  from: Point;
  to: Point;
  style: MoveStyle;
  start: number;
  ms: number;
  /** How far it goes, in cells. */
  cells: number;
}

export function glide(
  from: Point,
  to: Point,
  { style, cell, now }: { style: MoveStyle; cell: number; now: number },
): Glide {
  const cells = Math.hypot(to.x - from.x, to.y - from.y) / cell;
  return { from, to, style, start: now, ms: moveMs(style, Math.ceil(cells)), cells };
}

/** How long what a move leaves behind it takes to fade, in ms. */
export const WAKE_MS = 500;

/** How far along its way a glide is, 0 to 1. */
export function glideProgress(g: Glide, now: number): number {
  const p = clamp01((now - g.start) / g.ms);
  switch (g.style) {
    case "teleport": {
      return p < 0.5 ? 0 : 1;
    }
    case "burrow": {
      return easeInOut(span(p, 0.2, 0.8));
    }
    case "jump": {
      // It crouches, then leaps.
      return span(p, 0.15, 0.85);
    }
    case "fly":
    case "swim":
    case "walk": {
      return easeInOut(p);
    }
  }
}

export function glidePlace(g: Glide, now: number): Point {
  const k = glideProgress(g, now);
  return { x: mix(g.from.x, g.to.x, k), y: mix(g.from.y, g.to.y, k) };
}

/** How much bigger a token looks for each cell it's lifted: the camera looks straight down. */
const LIFT_GROWTH = 0.12;
const lifted = (lift: number): Partial<Pose> => ({ lift, scale: 1 + LIFT_GROWTH * lift });

/** How high a flying token hovers, in cells. */
const HOVER = 0.35;

/** How a token looks part way through a glide. */
export function glidePose(g: Glide, now: number): Pose {
  const p = clamp01((now - g.start) / g.ms);
  const k = glideProgress(g, now);
  switch (g.style) {
    case "walk": {
      // Marched along like a playing piece: a little hop and rock at each step.
      const steps = Math.max(1, Math.round(g.cells));
      const step = Math.sin(k * steps * Math.PI);
      const even = Math.floor(k * steps) % 2 === 0;
      return {
        ...AT_REST,
        ...lifted(0.12 * Math.abs(step)),
        tilt: 0.07 * Math.abs(step) * (even ? 1 : -1),
      };
    }
    case "jump": {
      if (p < 0.15) return { ...AT_REST, scale: 1 - 0.14 * arch(p / 0.3) };
      if (p > 0.85) return { ...AT_REST, scale: 1 - 0.12 * arch(span(p, 0.85, 1)) };
      return { ...AT_REST, ...lifted(Math.min(2.2, 0.7 + 0.3 * g.cells) * 4 * k * (1 - k)) };
    }
    case "fly": {
      const lean = Math.sign(g.to.x - g.from.x) || 1;
      return { ...AT_REST, ...lifted(0.9 * arch(p)), tilt: 0.12 * lean * arch(p) };
    }
    case "swim": {
      const strokes = Math.max(2, Math.round(g.cells * 1.5));
      return {
        ...AT_REST,
        scale: 1 - 0.05 * arch(p),
        tilt: 0.14 * Math.sin(k * strokes * Math.PI) * arch(p),
      };
    }
    case "burrow": {
      const under = p < 0.5 ? easeOut(span(p, 0, 0.2)) : 1 - spring(span(p, 0.8, 1));
      return { ...AT_REST, scale: Math.max(0.02, 1 - under), alpha: clamp01(1 - under) };
    }
    case "teleport": {
      const gone = p < 0.5 ? easeInOut(span(p, 0, 0.42)) : 1 - spring(span(p, 0.5, 1));
      return {
        ...AT_REST,
        scale: Math.max(0.02, 1 - gone),
        alpha: clamp01(1.4 - 1.4 * gone),
        tilt: (p < 0.5 ? 1 : -1) * Math.PI * clamp01(gone) ** 2,
      };
    }
  }
}

/** An angle from an id, so each flickering light keeps its own rhythm. */
export function hashPhase(id: string): number {
  let h = 0;
  for (let index = 0; index < id.length; index++) h = (h * 31 + id.charCodeAt(index)) | 0;
  return ((h >>> 0) % 6283) / 1000;
}

/** How a token looks where it stands, at `time` in seconds: flyers hover and swimmers bob. */
export function idlePose(style: MoveStyle, time: number, phase: number): Pose {
  if (style === "fly") return { ...AT_REST, ...lifted(HOVER + 0.1 * Math.sin(time * 2 + phase)) };
  if (style === "swim")
    return {
      ...AT_REST,
      scale: 1 + 0.02 * Math.sin(time * 1.7 + phase),
      tilt: 0.05 * Math.sin(time * 1.1 + phase),
    };
  return AT_REST;
}

/** Whether a token of this style is never quite still. */
export const restless = (style: MoveStyle | undefined) => style === "fly" || style === "swim";

/** What can happen to a token where it stands. */
export type Reaction = "arrive" | "cast" | "cheer" | "crit" | "dodge" | "drop" | "flinch" | "lunge";

export const REACTION_MS: Record<Reaction, number> = {
  arrive: 520,
  cast: 320,
  dodge: 420,
  lunge: 340,
  drop: 260,
  flinch: 420,
  crit: 700,
  cheer: 700,
};

const RIGHT: Point = { x: 1, y: 0 };

/** How a token looks `elapsed` ms into a reaction; `away` is the way it's knocked, if it is. */
export function reactionPose(kind: Reaction, elapsed: number, away: Point = RIGHT): Pose {
  const p = clamp01(elapsed / REACTION_MS[kind]);
  switch (kind) {
    case "arrive": {
      // Set down from above, with a small bounce.
      const fall = span(p, 0, 0.55);
      const height = fall < 1 ? 1.6 * (1 - fall ** 2) : 0.28 * arch(span(p, 0.55, 1));
      return { ...AT_REST, ...lifted(height), alpha: span(p, 0, 0.25) };
    }
    case "lunge": {
      // Quick in, slower back.
      const reach = 0.42 * (p < 0.38 ? easeOut(p / 0.38) : 1 - easeInOut(span(p, 0.38, 1)));
      return { ...AT_REST, dx: away.x * reach, dy: away.y * reach };
    }
    case "cast": {
      // It leans back, then throws itself behind it.
      const reach = 0.12 * Math.sin(p * Math.PI * 2);
      return { ...AT_REST, dx: -away.x * reach, dy: -away.y * reach };
    }
    case "dodge": {
      const aside = 0.3 * arch(p);
      return { ...AT_REST, dx: away.x * aside, dy: away.y * aside };
    }
    case "drop": {
      return { ...AT_REST, scale: 1 - 0.07 * arch(p) };
    }
    case "flinch": {
      const back = 0.16 * arch(p) * (1 - p);
      return { ...AT_REST, dx: away.x * back, dy: away.y * back };
    }
    case "crit": {
      const shake = 0.17 * (1 - p) ** 2;
      return {
        ...AT_REST,
        dx: away.x * 0.12 * arch(p) + shake * Math.sin(p * 47),
        dy: away.y * 0.12 * arch(p) + shake * Math.sin(p * 61 + 1),
        tilt: 0.18 * (1 - p) ** 2 * Math.sin(p * 40),
      };
    }
    case "cheer": {
      return { ...AT_REST, ...lifted(0.45 * Math.abs(Math.sin(p * 2 * Math.PI)) * (1 - p / 2)) };
    }
  }
}
