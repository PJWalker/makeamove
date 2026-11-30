import { Matrix4 } from "three";
import { describe, expect, it } from "vite-plus/test";
import { MOTION, STRIDE, strokeShare, thickened } from "../splat";
import splatSorter from "../splatSort";

/** A packed cloud of `count` splats at the origin, in view of an identity camera, still strokes unless `motion` says otherwise. */
function cloud(count: number, motion: (index: number) => number = () => MOTION.still) {
  const data = new Float32Array(count * STRIDE);
  for (let index = 0; index < count; index++) data[index * STRIDE + 16] = motion(index);
  return data;
}

describe("how many still strokes are drawn", () => {
  it("draws them all on a big screen, fewer on a small one, never fewer than 40%", () => {
    expect(strokeShare(2560 * 1440)).toBe(1);
    expect(strokeShare(1920 * 1080)).toBe(1);
    expect(strokeShare(960 * 540)).toBeCloseTo(0.5);
    expect(strokeShare(100)).toBe(0.4);
  });

  it("makes those drawn cover for those left out", () => {
    const alone = 0.3;
    const share = 0.5;
    // Two strokes of the original opacity cover as much as one thickened stroke.
    expect(1 - (1 - alone) ** 2).toBeCloseTo(thickened(alone, share));
  });

  it("leaves out an even share of the still strokes, and nothing else", () => {
    const view = new Matrix4();
    const seen = new Matrix4();
    const still = splatSorter(cloud(1000));
    expect(still(view, seen, 1).shown).toBe(1000);
    expect(Math.abs(still(view, seen, 0.5).shown - 500)).toBeLessThanOrEqual(1);
    const moving = splatSorter(cloud(1000, () => MOTION.flame));
    expect(moving(view, seen, 0.5).shown).toBe(1000);
  });
});
