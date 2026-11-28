/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { Sculptor } from "./sculpt";
import type { Light } from "./sceneRecipe";
import { add, scale } from "./splat";
import type { Vec3 } from "./splat";

/*
 * The night sky over an open scene, far off beyond everything else: stars,
 * and the moon, unless clouds hide it.
 */

const MOONLIGHT = scale([0.45, 0.58, 1], 1.6);

/** Lays the sky out around `middle`, across, at depth `far`; returns the moon's light, if it shows. */
function nightSky(
  { random, spread, speck }: Sculptor,
  {
    middle,
    far,
    stars = 160,
    low = 10,
  }: { middle: number; far: number; stars?: number; low?: number },
): Light | undefined {
  for (let index = 0; index < stars; index++) {
    speck(
      [middle + spread(44), low + random() * 26, far - random() * 6],
      0.04 + random() * 0.05,
      [0.8, 0.85, 1.1],
      0.8,
    );
  }
  if (random() < 0.2) return undefined;
  const moon: Vec3 = [middle + spread(14), low + 1 + random() * 5, far + 2];
  const size = 0.9 + random() * 0.8;
  speck(moon, size, [2.2, 2.3, 2.4], 1);
  speck(moon, size * 2.2, [0.3, 0.36, 0.5], 0.6);
  speck(moon, size * 6, [0.08, 0.1, 0.16], 0.5);
  return { at: add(moon, [0, 20, 22]), colour: MOONLIGHT, reach: 95, period: 40, scouts: [] };
}

export default nightSky;
