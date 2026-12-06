/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { Vec3 } from "./diorama/kit";
import { cross, unit } from "./diorama/solid";
import { add, scale, sub } from "./diorama/vec";

/*
 * Where the viewer stands for a scene, chosen from where things are in it,
 * as a cinematographer would frame it: the party low in the picture and to
 * one side, what lies ahead of them on the opposite third, the eye low and
 * looking up at something looming or high and looking down a long way, and
 * the lens wider or longer to suit. While the scene plays the eye drifts
 * slowly in and across, and from one scene to the next it moves between the
 * two shots rather than cutting.
 */

/** What a scene's shot is composed around: the party (each member's feet), and what lies ahead of them, if anything stands out. */
export interface Focus {
  party: readonly Vec3[];
  feature?: Vec3 | undefined;
  /** How high above the party the eye may be, if the scene wants a particular angle. */
  above?: readonly [number, number] | undefined;
  /** How far to one side of the party the eye may stand, and how far towards the opposite third the feature is set; none unless the scene asks. */
  aside?: readonly [number, number] | undefined;
  third?: number | undefined;
}

/** Where the eye is, where it looks, its vertical field of view in degrees, and which way it drifts. */
export interface Shot {
  eye: Vec3;
  target: Vec3;
  fov: number;
  drift: Vec3;
}

/** The narrowest picture a shot must still fit the party into, as width over height. */
const NARROWEST = 1.15;
/** The share of the half-frame the party may reach out to, leaving a margin. */
const MARGIN = 0.8;
/** Metres a second the eye drifts. */
const DRIFT = 0.035;

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Composes a shot of a scene around `focus`, picking among framings with
 * `random`. The party is always in the picture, low and whole.
 */
export function compose(focus: Focus, random: () => number): Shot {
  const range = (low: number, high: number) => low + random() * (high - low);
  const feet: readonly Vec3[] = focus.party.length > 0 ? focus.party : [[0, 0, 0]];
  let centre: Vec3 = [0, 0, 0];
  for (const at of feet) centre = add(centre, at);
  centre = scale(centre, 1 / feet.length);
  const nearest = Math.max(...feet.map((at) => at[2]));
  // With nothing standing out, the way ahead, far down it.
  const feature = focus.feature ?? add(centre, [0, 2.5, -16]);
  const side = random() < 0.5 ? -1 : 1;
  // Low and looking up, or high and looking down the way ahead.
  const high = random() < 0.4;
  const fov = range(44, 54);
  const eye: Vec3 = [
    centre[0] + side * range(...(focus.aside ?? [0, 0])),
    // Never below head height over the nearest of them, so the eye never sinks into the ground behind them.
    Math.max(
      centre[1] + range(...(focus.above ?? (high ? [3, 3.8] : [1.6, 2.4]))),
      (feet.find((at) => at[2] === nearest)?.[1] ?? centre[1]) + 1.7,
    ),
    nearest + range(4.4, 6.2),
  ];
  // What lies ahead sits towards a third, if the scene wants it: to the other side from the eye, and up.
  const ahead = Math.hypot(...sub(feature, eye));
  const vertical = Math.tan(radians(fov / 2));
  const third = focus.third ?? 0;
  let target = add(feature, [
    side * ahead * vertical * NARROWEST * third,
    -ahead * vertical * third,
    0,
  ]);
  // Bring the party in if it'd fall off the bottom or the sides.
  for (let step = 0; step < 24; step++) {
    const view = unit(sub(target, eye));
    const right = unit(cross(view, [0, 1, 0]));
    const up = cross(right, view);
    const worst = Math.max(
      ...feet.map((at) => {
        const to = sub(at, eye);
        const along = dot(to, view);
        return Math.max(
          -dot(to, up) / along / vertical,
          Math.abs(dot(to, right)) / along / (vertical * NARROWEST),
        );
      }),
    );
    if (worst < MARGIN) break;
    target = add(target, scale(sub(centre, target), 0.12));
  }
  return { eye, target, fov, drift: scale(unit([-side * 0.4, 0, -1]), DRIFT) };
}

/** Where `shot` has drifted to `seconds` into its scene. */
export function drifted(shot: Shot, seconds: number): Shot {
  const moved = (at: Vec3): Vec3 => [
    at[0] + shot.drift[0] * seconds,
    at[1] + shot.drift[1] * seconds,
    at[2] + shot.drift[2] * seconds,
  ];
  return { ...shot, eye: moved(shot.eye), target: moved(shot.target) };
}

/** Partway, by `t`, from one shot to another, easing in and out. */
export function between(from: Shot, to: Shot, t: number): Shot {
  const clamped = Math.min(1, Math.max(0, t));
  const eased = clamped * clamped * clamped * (clamped * (clamped * 6 - 15) + 10);
  const mixed = (one: Vec3, other: Vec3): Vec3 => [
    one[0] + (other[0] - one[0]) * eased,
    one[1] + (other[1] - one[1]) * eased,
    one[2] + (other[2] - one[2]) * eased,
  ];
  return {
    eye: mixed(from.eye, to.eye),
    target: mixed(from.target, to.target),
    fov: from.fov + (to.fov - from.fov) * eased,
    drift: to.drift,
  };
}
