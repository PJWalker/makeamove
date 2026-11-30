/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { Matrix4, PerspectiveCamera } from "three/webgpu";
import { PAINT_IN, PAINT_OUT, SCENE_SECONDS } from "./slideshow";
import type { Vec3 } from "./splat";

/*
 * The camera's shots of the lobby's backdrop (backdropStage.ts). Each scene
 * is filmed with one slow move, picked at random: a push in, a pull back, a
 * sideways track, a low hero's angle rising, a high angle sinking, or an arc
 * around the party, each with its own lens. When the next scene comes on,
 * the camera glides from the last shot into the next rather than cutting.
 *
 * The scenes are sculpted to be seen along -z from near (0, 2.4, 5.2), so
 * every shot keeps the eye within a few metres of there, inside the space
 * the scenes leave clear (their near edge is z = 8, the party as near as
 * z = 3.6), and looking down the scene.
 */

/** Where the eye is, what it looks at, and its vertical field of view in degrees. */
export interface Pose {
  eye: Vec3;
  target: Vec3;
  fov: number;
}

/** A move from one pose to another, over a scene's showing. */
export interface Shot {
  name: string;
  from: Pose;
  to: Pose;
}

/** Seconds a shot's move takes: the scene's whole showing, painting in and out. */
export const SHOT_SECONDS = PAINT_IN + SCENE_SECONDS + PAINT_OUT;
/** Seconds the camera takes to glide from one shot into the next. */
export const GLIDE_SECONDS = 7;
/** The box the eye keeps within, and the fields of view the lens keeps within. */
export const BOUNDS = {
  x: [-1.6, 1.6],
  y: [0.8, 4],
  z: [4.6, 7.2],
  fov: [40, 58],
} as const;

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const mix = (a: Vec3, b: Vec3, k: number): Vec3 => [
  lerp(a[0], b[0], k),
  lerp(a[1], b[1], k),
  lerp(a[2], b[2], k),
];
/** Eases in and out, gently enough that the move starts and ends at rest. */
const ease = (value: number) => {
  const k = Math.min(1, Math.max(0, value));
  return k * k * k * (k * (k * 6 - 15) + 10);
};

/** A pose between `a` and `b`, `k` of the way. */
export function blend(a: Pose, b: Pose, k: number): Pose {
  return {
    eye: mix(a.eye, b.eye, k),
    target: mix(a.target, b.target, k),
    fov: lerp(a.fov, b.fov, k),
  };
}

/** Where a shot has got to, `seconds` into it. */
export function poseAt(shot: Shot, seconds: number): Pose {
  return blend(shot.from, shot.to, ease(seconds / SHOT_SECONDS));
}

/** How far the glide from one shot into the next has got, `seconds` into it. */
export const glideAt = (seconds: number) => ease(seconds / GLIDE_SECONDS);

type Random = () => number;
/** One of the shots, from a side (1 or -1) and a little play (from -1 to 1) to vary it by. */
type Framing = (side: number, play: Random) => Omit<Shot, "name">;

/** A number around `value`, varied by up to `by` either way. */
const around = (random: Random, value: number, by: number) => value + (random() * 2 - 1) * by;

const SHOTS: Record<string, Framing> = {
  /** Closing in on the party, down the scene. */
  push: (side, play) => ({
    from: { eye: [0.4 * side, around(play, 2.8, 0.3), 7], target: [0, 2.2, -20], fov: 44 },
    to: { eye: [0.1 * side, around(play, 2.2, 0.2), 4.8], target: [0, 1.9, -20], fov: 50 },
  }),
  /** Drawing back from the party, rising, as the scene opens out. */
  pull: (side, play) => ({
    from: { eye: [-0.3 * side, 1.7, 4.7], target: [0, around(play, 1.9, 0.3), -20], fov: 54 },
    to: { eye: [0.3 * side, around(play, 3, 0.3), 7.1], target: [0, 2.3, -20], fov: 46 },
  }),
  /** Tracking sideways past the party, the near rocks sliding by faster than the far. */
  track: (side, play) => ({
    from: {
      eye: [-1.5 * side, around(play, 2.3, 0.4), 5.6],
      target: [-2.5 * side, 2, -20],
      fov: 48,
    },
    to: { eye: [1.5 * side, around(play, 2.5, 0.4), 5.2], target: [2.5 * side, 2.1, -20], fov: 48 },
  }),
  /** Down low, looking up at the party, rising a little. */
  hero: (side, play) => ({
    from: { eye: [0.9 * side, 0.85, 5], target: [0, around(play, 4.4, 0.6), -20], fov: 56 },
    to: { eye: [0.4 * side, 1.3, 4.7], target: [0, around(play, 4, 0.6), -20], fov: 54 },
  }),
  /** From high up, looking down on the party, sinking a little. */
  high: (side, play) => ({
    from: {
      eye: [-1 * side, 3.95, 7.1],
      target: [0.3 * side, around(play, -1.6, 0.4), -18],
      fov: 44,
    },
    to: { eye: [0.6 * side, 3.5, 6.4], target: [0, around(play, -1, 0.4), -18], fov: 42 },
  }),
  /** Circling a little way around the party, keeping it in the middle. */
  arc: (side, play) => {
    const pivot: Vec3 = [0, around(play, 1.2, 0.2), -3];
    const at = (degrees: number, height: number): Vec3 => {
      const angle = (degrees * Math.PI) / 180;
      return [pivot[0] + Math.sin(angle) * 9, height, pivot[2] + Math.cos(angle) * 9];
    };
    return {
      from: { eye: at(-9 * side, 2.7), target: pivot, fov: 46 },
      to: { eye: at(9 * side, 2.3), target: pivot, fov: 48 },
    };
  },
};

/** The names of the shots, in the order they're picked from. */
export const SHOT_NAMES = Object.keys(SHOTS);

/** A shot picked at random, unlike `last` (the name of the one before) if there was one. */
export function pickShot(random: Random, last?: string): Shot {
  const names = SHOT_NAMES.filter((name) => name !== last);
  const name = names[Math.floor(random() * names.length)] ?? "push";
  const side = random() < 0.5 ? -1 : 1;
  const framing = SHOTS[name] ?? SHOTS["push"]!;
  return { name, ...framing(side, random) };
}

/**
 * The camera's work over the scenes: a shot for each, and a glide from
 * wherever the camera was into each new one.
 */
export function cameraWork(random: Random) {
  let last: Pose | undefined;
  let glide: { from: Pose; since: number } | undefined;
  return {
    /** A shot for the next scene, unlike `previous`; gliding into it from `since`, if given, or cutting to it. */
    next(previous: string | undefined, since?: number): Shot {
      glide = last && since !== undefined ? { from: last, since } : undefined;
      return pickShot(random, previous);
    },
    /** Where the camera is `into` seconds into `shot`, at `seconds`. */
    pose(shot: Shot, into: number, seconds: number): Pose {
      const now = poseAt(shot, into);
      const gliding = glide ? glideAt(seconds - glide.since) : 1;
      if (gliding >= 1) glide = undefined;
      last = glide ? blend(glide.from, now, gliding) : now;
      return last;
    },
  };
}

const CLIP = { near: 0.1, far: 90 };
/** The aspect ratio the scene is composed for, and how much of its width a narrower screen may crop. */
const ASPECT = 1.6;
const CROP = 0.72;

/**
 * Frames the view so what it looks at stays low: the bottom edge stays put,
 * and a narrow screen sees more of what's above rather than losing the sides.
 */
export function configureFrame(camera: PerspectiveCamera, aspect: number, fov: number) {
  const below = Math.tan(((fov / 2) * Math.PI) / 180);
  const half = Math.max(below, (below * ASPECT * CROP) / aspect);
  const { near, far } = CLIP;
  camera.projectionMatrix.makePerspective(
    -half * aspect * near,
    half * aspect * near,
    (2 * half - below) * near,
    -below * near,
    near,
    far,
  );
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

/** How much wider than the view splats are kept in it, so they're there as it turns between sorts. */
const LOOSE = 1.15;

/** Widens a projection's view on every side, for working out which splats are in it. */
export function loosened(projection: Matrix4) {
  const { elements } = projection;
  for (const column of [0, 4, 8, 12]) {
    elements[column] = (elements[column] ?? 0) / LOOSE;
    elements[column + 1] = (elements[column + 1] ?? 0) / LOOSE;
  }
  return projection;
}
