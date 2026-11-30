import { describe, expect, it } from "vite-plus/test";
import { govern, governedScale, governor } from "../resolution";
import type { FrameMeasure, Governor } from "../resolution";

function measure(
  samples: readonly number[],
  kind: FrameMeasure,
  { ratio = 2, start = governor(ratio) }: { ratio?: number; start?: Governor } = {},
): Governor {
  let state = start;
  for (const milliseconds of samples) state = govern(state, { milliseconds, measure: kind }, ratio);
  return state;
}
const repeat = (milliseconds: number, times: number) =>
  Array.from({ length: times }, () => milliseconds);

describe("the backdrop's resolution", () => {
  it("starts as sharp as the screen shows", () => {
    expect(governedScale(governor(2), 2)).toBe(2);
    expect(governedScale(governor(1), 1)).toBe(1);
  });

  it("holds its resolution at 20 frames a second or more", () => {
    expect(governedScale(measure(repeat(1000 / 20, 600), "interval"), 2)).toBe(2);
  });

  it("softens below 15 frames a second, as far as it takes, and never stops", () => {
    expect(governedScale(measure(repeat(80, 60), "interval"), 2)).toBe(1.75);
    const softest = measure(repeat(80, 6000), "interval");
    expect(governedScale(softest, 2)).toBe(0.25);
    expect(governedScale(measure(repeat(80, 600), "interval", { start: softest }), 2)).toBe(0.25);
  });

  it("sharpens again while the GPU has room, but no finer than the screen", () => {
    const softened = measure(repeat(80, 600), "interval");
    expect(governedScale(measure(repeat(1, 6000), "gpu", { start: softened }), 2)).toBe(2);
    expect(governedScale(measure(repeat(1, 6000), "gpu", { ratio: 1 }), 1)).toBe(1);
  });
});
