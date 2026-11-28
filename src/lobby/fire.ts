/* eslint-disable @typescript-eslint/no-magic-numbers */
import { add, hex, MOTION, scale } from "./splat";
import type { Vec3 } from "./splat";
import { WOOD } from "./sculpt";
import type { Sculptor } from "./sculpt";

/* Fire: torch flames, and the torches that carry them. */

export const TORCHLIGHT = scale([1, 0.5, 0.19], 2.6);

/** A torch's flame, where it burns, and the light around it. */
export function flame({ random, spread, speck }: Sculptor, at: Vec3, light: number, size: number) {
  for (let index = 0; index < 260; index++) {
    const radius = Math.sqrt(random()) * 0.055 * size;
    const angle = random() * Math.PI * 2;
    speck(
      add(at, [Math.cos(angle) * radius, random() * 0.03, Math.sin(angle) * radius]),
      [0.035 * size, 0.06 * size, 0.035 * size],
      [1.3, 1.3, 1.3],
      0.5,
      { light, motion: MOTION.flame, phase: random() },
    );
  }
  speck(add(at, [0, 0.08, 0]), 0.05 * size, [1.4, 1.1, 0.6], 0.9, { light });
  for (let index = 0; index < 50; index++) {
    speck(add(at, [spread(0.03), 0.3, spread(0.03)]), 0.05 * size, [0.035, 0.032, 0.03], 0.1, {
      light,
      motion: MOTION.smoke,
      phase: random(),
      lit: true,
    });
  }
  speck(add(at, [0, 0.14, 0]), 0.3 * size, scale(TORCHLIGHT, 0.08), 0.5, { light });
  speck(add(at, [0, 0.14, 0]), 0.9 * size, scale(TORCHLIGHT, 0.035), 0.35, { light });
  for (let index = 0; index < 14; index++) {
    speck(add(at, [spread(1.6), spread(0.8) - 0.3, spread(1.2)]), 0.012, [1, 0.75, 0.45], 0.6, {
      light,
      motion: MOTION.drift,
      phase: random(),
    });
  }
}

/** A torch held up in a hand: the stave, and the flame on top. Returns where its light is. */
export function torch(sculpt: Sculptor, hand: Vec3, light: number, size = 1): Vec3 {
  const top = add(hand, [0.02, 0.32, -0.02]);
  sculpt.tube(add(hand, [0, -0.12, 0]), top, [0.025, 0.035], WOOD);
  sculpt.ellipsoid(top, [0.045, 0.04, 0.045], hex("#2a1a10"));
  flame(sculpt, add(top, [0, 0.03, 0]), light, size);
  return add(top, [0, 0.16, 0]);
}
