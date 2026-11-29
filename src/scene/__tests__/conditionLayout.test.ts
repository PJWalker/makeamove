import { describe, expect, it } from "vite-plus/test";

import { conditionLayout, hoverSpring } from "../conditionLayout";
import type { ConditionLayoutInput } from "../conditionLayout";

const input: ConditionLayoutInput = {
  x: 200,
  y: 200,
  tokenWidth: 200,
  radius: 5,
  labels: [
    { w: 60, h: 24 },
    { w: 80, h: 24 },
    { w: 50, h: 24 },
  ],
  viewport: { x: 0, y: 0, w: 800, h: 600 },
  obstacles: [],
};

describe("condition layout", () => {
  it("opens downward when there is not enough room above", () => {
    const layout = conditionLayout({ ...input, y: 20 });
    expect(layout.vertical[0]!.y).toBe(15);
    expect(layout.vertical[2]!.y).toBeGreaterThan(20);
  });

  it("uses a settling spring with a small overshoot", () => {
    expect(hoverSpring(0)).toBe(0);
    expect(hoverSpring(0.3)).toBeGreaterThan(1);
    expect(hoverSpring(1)).toBe(1);
  });
});
