import { describe, expect, it } from "vite-plus/test";
import { govern, governedScale, governor, refreshesPerPicture } from "../resolution";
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

  it("draws a new picture every refresh, at full resolution, at 60 refreshes a second", () => {
    const steady = measure(repeat(1000 / 60, 600), "interval");
    expect(refreshesPerPicture(steady)).toBe(1);
    expect(governedScale(steady, 2)).toBe(2);
  });

  it("below 50 refreshes a second, draws pictures less often, down to every 8th, before softening", () => {
    expect(refreshesPerPicture(measure(repeat(25, 60), "interval"))).toBe(2);
    const seldom = measure(repeat(25, 180), "interval");
    expect(refreshesPerPicture(seldom)).toBe(8);
    expect(governedScale(seldom, 2)).toBe(2);
    expect(governedScale(measure(repeat(25, 60), "interval", { start: seldom }), 2)).toBe(1.75);
  });

  it("softens as far as it takes, and never stops", () => {
    const softest = measure(repeat(80, 6000), "interval");
    expect(governedScale(softest, 2)).toBe(0.25);
    expect(refreshesPerPicture(softest)).toBe(8);
    expect(governedScale(measure(repeat(80, 600), "interval", { start: softest }), 2)).toBe(0.25);
  });

  it("with GPU time to spare, draws pictures more often, then sharpens, no finer than the screen", () => {
    const softened = measure(repeat(80, 600), "interval");
    const recovered = measure(repeat(1, 6000), "gpu", { start: softened });
    expect(refreshesPerPicture(recovered)).toBe(1);
    expect(governedScale(recovered, 2)).toBe(2);
    expect(governedScale(measure(repeat(1, 6000), "gpu", { ratio: 1 }), 1)).toBe(1);
  });
});
