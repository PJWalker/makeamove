/* How motion on the scene speeds up and settles, over a progress from 0 to 1. */

export const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
/** How far `t` is from `from` to `to`, 0 to 1. */
export const span = (t: number, from: number, to: number) => clamp01((t - from) / (to - from));
/** Fast at first, settling gently: how changes on the scene play out. */
export const easeOut = (p: number) => 1 - (1 - p) ** 3;
export const easeInOut = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
/** Springs to 1 with a bounce past it. */
export const spring = (p: number) =>
  p >= 1 ? 1 : 1 - Math.exp(-6 * p) * (Math.cos(11 * p) + 0.55 * Math.sin(11 * p));
/** Up to 1 half way, and back to 0. */
export const arch = (p: number) => Math.sin(clamp01(p) * Math.PI);
export const mix = (a: number, b: number, p: number) => a + (b - a) * p;
