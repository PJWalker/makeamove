/* eslint-disable @typescript-eslint/no-magic-numbers */
import { Vector3 } from "three/webgpu";
import type { Vec3 } from "./diorama/kit";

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

/**
 * Composes a shot of a scene around `focus`, picking among framings with
 * `random`. The party is always in the picture, low and whole.
 */
export function compose(focus: Focus, random: () => number): Shot {
  const range = (low: number, high: number) => low + random() * (high - low);
  const feet =
    focus.party.length > 0 ? focus.party.map((at) => new Vector3(...at)) : [new Vector3()];
  const centre = new Vector3();
  for (const at of feet) centre.add(at);
  centre.divideScalar(feet.length);
  const nearest = Math.max(...feet.map((at) => at.z));
  // With nothing standing out, the way ahead, far down it.
  const feature = focus.feature
    ? new Vector3(...focus.feature)
    : centre.clone().add(new Vector3(0, 2.5, -16));
  const side = random() < 0.5 ? -1 : 1;
  // Low and looking up, or high and looking down the way ahead.
  const high = random() < 0.4;
  const fov = range(44, 54);
  const eye = new Vector3(
    centre.x + side * range(0.2, 1.5),
    centre.y + (high ? range(3, 3.8) : range(1.6, 2.4)),
    nearest + range(4.4, 6.2),
  );
  // What lies ahead sits on a third: to the other side from the eye, and up a third.
  const ahead = eye.distanceTo(feature);
  const vertical = Math.tan(radians(fov / 2));
  const target = feature
    .clone()
    .add(new Vector3(side * ahead * vertical * NARROWEST * 0.33, -ahead * vertical * 0.33, 0));
  // Bring the party in if it'd fall off the bottom or the sides.
  const view = new Vector3();
  for (let step = 0; step < 24; step++) {
    view.subVectors(target, eye).normalize();
    const worst = Math.max(
      ...feet.map((at) => {
        const to = at.clone().sub(eye);
        const along = to.dot(view);
        const right = new Vector3().crossVectors(view, new Vector3(0, 1, 0)).normalize();
        const up = new Vector3().crossVectors(right, view);
        return Math.max(
          -to.dot(up) / along / vertical,
          Math.abs(to.dot(right)) / along / (vertical * NARROWEST),
        );
      }),
    );
    if (worst < MARGIN) break;
    target.lerp(centre, 0.12);
  }
  const drift = new Vector3(-side * 0.4, 0, -1).normalize().multiplyScalar(DRIFT);
  return {
    eye: [eye.x, eye.y, eye.z],
    target: [target.x, target.y, target.z],
    fov,
    drift: [drift.x, drift.y, drift.z],
  };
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
  const eased = clamped * clamped * (3 - 2 * clamped);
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
