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

export type MoveStyle = "arc" | "crane" | "push" | "wide";

/** What a scene's shot is composed around: the party (each member's feet), and what lies ahead of them, if anything stands out. */
export interface Focus {
  party: readonly Vec3[];
  feature?: Vec3 | undefined;
  /** How high above the party the eye may be, if the scene wants a particular angle. */
  above?: readonly [number, number] | undefined;
  /** How far to one side of the party the eye may stand, and how far towards the opposite third the feature is set; none unless the scene asks. */
  aside?: readonly [number, number] | undefined;
  third?: number | undefined;
  /** How far behind the nearest party member the eye stands, for wide establishing shots. */
  pullback?: readonly [number, number] | undefined;
  /** Keep the camera target locked onto `feature` while the eye drifts. */
  lockTarget?: boolean | undefined;
  /** Preferred camera movement style, or undefined to pick one from `random`. */
  style?: MoveStyle | undefined;
}

/** Where the eye is, where it looks, its vertical field of view in degrees, and how it moves. */
export interface Shot {
  eye: Vec3;
  target: Vec3;
  fov: number;
  drift: Vec3;
  style: MoveStyle;
  /** Radians per second the eye orbits around `target` when `style === "arc"`. */
  orbitRate?: number | undefined;
  lockTarget?: boolean | undefined;
}

/** The narrowest picture a shot must still fit the party into, as width over height. */
const NARROWEST = 1.15;
/** The share of the half-frame the party may reach out to, leaving a margin. */
const MARGIN = 0.8;
/** Metres a second the eye drifts. */
const DRIFT = 0.035;

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function driftFor(style: MoveStyle, side: number, high: boolean): Vec3 {
  if (style === "crane") return scale(unit([-side * 0.25, high ? -0.55 : 0.65, -0.7]), DRIFT * 1.1);
  if (style === "wide") return scale(unit([-side * 0.5, 0.12, -0.6]), DRIFT * 0.9);
  return scale(unit([-side * 0.4, 0, -1]), DRIFT);
}

/** Average world distance from `eye` to the party's chest height, for depth-of-field focus. */
export function partyFocus(eye: Vec3, points: readonly Vec3[]): number {
  if (points.length === 0) return 8.5;
  let [x, y, z] = [0, 0, 0];
  for (const at of points) {
    x += at[0];
    y += at[1];
    z += at[2];
  }
  const n = points.length;
  return Math.hypot(x / n - eye[0], y / n + 0.9 - eye[1], z / n - eye[2]);
}

function fitParty(
  feet: readonly Vec3[],
  { eye, centre, initial, vertical }: { eye: Vec3; centre: Vec3; initial: Vec3; vertical: number },
): Vec3 {
  let target = initial;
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
  return target;
}

function pickStyle(random: () => number): MoveStyle {
  const roll = random();
  if (roll < 0.32) return "push";
  if (roll < 0.54) return "arc";
  if (roll < 0.72) return "crane";
  return "wide";
}

/**
 * Composes a shot of a scene around `focus`, picking among framings with
 * `random`. The party is always in the picture, low and whole.
 */
export function compose(focus: Focus, random: () => number): Shot {
  const range = (low: number, high: number) => low + random() * (high - low);
  const style = focus.style ?? pickStyle(random);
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
  const fov = style === "wide" ? range(48, 56) : range(44, 54);
  const defaultPullback: readonly [number, number] = style === "wide" ? [7.8, 11.4] : [4.6, 6.8];
  const pullback = range(...(focus.pullback ?? defaultPullback));
  const eye: Vec3 = [
    centre[0] + side * range(...(focus.aside ?? [0, 0])),
    // Never below head height over the nearest of them, so the eye never sinks into the ground behind them.
    Math.max(
      centre[1] + range(...(focus.above ?? (high ? [3, 3.8] : [1.6, 2.4]))),
      (feet.find((at) => at[2] === nearest)?.[1] ?? centre[1]) + 1.7,
    ),
    nearest + pullback,
  ];
  // What lies ahead sits towards a third, if the scene wants it: to the other side from the eye, and up.
  const ahead = Math.hypot(...sub(feature, eye));
  const vertical = Math.tan(radians(fov / 2));
  const third = focus.third ?? 0;
  const initialTarget = add(feature, [
    side * ahead * vertical * NARROWEST * third,
    -ahead * vertical * third,
    0,
  ]);
  const target = fitParty(feet, { eye, centre, initial: initialTarget, vertical });
  const drift = driftFor(style, side, high);
  return {
    eye,
    target,
    fov,
    drift,
    style,
    ...(style === "arc" ? { orbitRate: -side * range(0.0045, 0.008) } : {}),
    ...(focus.lockTarget || style === "arc" ? { lockTarget: true } : {}),
  };
}

/** Where `shot` has drifted to `seconds` into its scene. */
export function drifted(shot: Shot, seconds: number): Shot {
  if (shot.style === "arc" && shot.orbitRate) {
    const angle = shot.orbitRate * seconds;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const dx = shot.eye[0] - shot.target[0];
    const dz = shot.eye[2] - shot.target[2];
    return {
      ...shot,
      eye: [
        shot.target[0] + dx * cos - dz * sin,
        shot.eye[1] + shot.drift[1] * seconds,
        shot.target[2] + dx * sin + dz * cos,
      ],
    };
  }
  const moved = (at: Vec3): Vec3 => [
    at[0] + shot.drift[0] * seconds,
    at[1] + shot.drift[1] * seconds,
    at[2] + shot.drift[2] * seconds,
  ];
  return {
    ...shot,
    eye: moved(shot.eye),
    target: shot.lockTarget ? shot.target : moved(shot.target),
  };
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
    style: to.style,
  };
}
