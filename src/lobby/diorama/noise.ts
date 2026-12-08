/* eslint-disable @typescript-eslint/no-magic-numbers */
/*
 * Smooth noise over the ground, repeatable for a seed, for laying out patches
 * of colour and the rise and fall of the land.
 */

/** A repeatable number in [0, 1) for a whole-numbered point and a seed. */
function hash(x: number, z: number, seed: number) {
  let h = Math.imul(x, 374_761_393) ^ Math.imul(z, 668_265_263) ^ Math.imul(seed, 1_274_126_177);
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Noise in [0, 1) that varies smoothly over whole-number distances. */
export function noise2(x: number, z: number, seed: number) {
  const [x0, z0] = [Math.floor(x), Math.floor(z)];
  const [fx, fz] = [smooth(x - x0), smooth(z - z0)];
  const a = hash(x0, z0, seed);
  const b = hash(x0 + 1, z0, seed);
  const c = hash(x0, z0 + 1, seed);
  const d = hash(x0 + 1, z0 + 1, seed);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

/** Noise with detail at a few scales, in [0, 1). */
export function fbm(x: number, z: number, seed: number) {
  const octaves = 3;
  let total = 0;
  let weight = 0.5;
  let sum = 0;
  for (let octave = 0; octave < octaves; octave++) {
    const f = 2 ** octave;
    total += noise2(x * f, z * f, seed + octave * 31) * weight;
    sum += weight;
    weight /= 2;
  }
  return total / sum;
}

/**
 * Rolling ground about 0: broad swells, hummocks on them, and a fine
 * roughness on those, all scaled by `amount`.
 */
export function relief([x, z]: [number, number], seed: number, amount = 1) {
  const swells = (fbm(x * 0.055, z * 0.055, seed) - 0.5) * 2.5;
  const hummocks = (fbm(x * 0.22, z * 0.22, seed + 7) - 0.5) * 1.15;
  const ridges = (Math.abs(fbm(x * 0.14, z * 0.14, seed + 23) - 0.5) - 0.2) * 0.85;
  const rough = (fbm(x * 0.85, z * 0.85, seed + 13) - 0.5) * 0.32;
  return (swells + hummocks + ridges + rough) * amount;
}
