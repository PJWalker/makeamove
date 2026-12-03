/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { Sculptor } from "./sculpt";
import { add, MOTION, scale, sub } from "./splat";
import type { Vec3 } from "./splat";

/*
 * Painterly atmospheric accents: sparse diagonal volumetric light shafts
 * (god rays) with drifting dust motes inside them, and occasional night-sky
 * shooting stars.
 */

export interface ShaftSpec {
  from: Vec3;
  to: Vec3;
  colour: Vec3;
  width?: number;
  opacity?: number;
}

/** A diagonal volumetric light shaft from `from` to `to`, with dust motes catching light inside it. */
export function godRay(
  sculpt: Sculptor,
  { from, to, colour, width = 0.7, opacity = 0.04 }: ShaftSpec,
) {
  const { random, spread, speck } = sculpt;
  const span = sub(to, from);
  const steps = 10;
  for (let index = 0; index < steps; index++) {
    const t = (index + 0.5) / steps;
    const at = add(from, scale(span, t));
    const taper = Math.sin(t * Math.PI);
    speck(
      add(at, [spread(width * 0.25), spread(width * 0.15), spread(width * 0.25)]),
      [width * (0.65 + t * 0.6), width * (0.9 + t * 0.5), width * 0.5],
      scale(colour, 0.35 + taper * 0.65),
      opacity * (0.4 + taper * 0.6),
    );
  }
  for (let index = 0; index < 8; index++) {
    const t = 0.1 + random() * 0.85;
    const at = add(from, scale(span, t));
    speck(
      add(at, [spread(width * 0.8), spread(width * 0.6), spread(width * 0.5)]),
      0.014 + random() * 0.01,
      scale(colour, 0.9),
      0.55,
      { motion: MOTION.drift, phase: random() },
    );
  }
}

/** A couple of occasional shooting stars streaking swiftly across the night sky. */
export function shootingStars({ random, spread, speck }: Sculptor, middle: number, far: number) {
  for (let index = 0; index < 2; index++) {
    const dir: Vec3 = [random() < 0.5 ? 1 : -1, -0.35 - random() * 0.25, 0];
    const start: Vec3 = [middle + spread(32), 14 + random() * 14, far - 2 - random() * 4];
    const phase = random();
    for (let tail = 0; tail < 5; tail++) {
      speck(
        add(start, scale(dir, -tail * 0.35)),
        [0.18 - tail * 0.025, 0.08 - tail * 0.01, 0.1],
        scale([1.4, 1.5, 1.8], 1 - tail * 0.18),
        0.9 - tail * 0.15,
        { motion: MOTION.meteor, phase, heading: dir },
      );
    }
  }
}

/** Torso centres for the four party members, used for analytical soft shadows. */
export const partyTorsoCentres = (places: readonly Vec3[]): Vec3[] =>
  places.map(([x, y, z]) => [x, y + 0.95, z]);
