import { describe, expect, it } from "vitest";
import { heightTexels, NEARBY, TEXEL } from "../render/heightTexels";

describe("a height map for the shaders", () => {
  it("gives each sample its height, and the tallest of everything nearby", () => {
    const [width, height] = [23, 19];
    const data = Uint8Array.from({ length: width * height }, (_, i) => (i * i * 31 + i * 7) % 97);
    data[9 * width + 11] = 255;
    const texels = heightTexels({ width, height, data });
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const at = y * width + x;
        expect(texels[at * TEXEL]).toBe(data[at]);
        let tallest = 0;
        for (let row = Math.max(0, y - NEARBY); row <= Math.min(height - 1, y + NEARBY); row++)
          for (let col = Math.max(0, x - NEARBY); col <= Math.min(width - 1, x + NEARBY); col++)
            tallest = Math.max(tallest, data[row * width + col]!);
        expect(texels[at * TEXEL + 1]).toBeGreaterThanOrEqual(tallest);
      }
  });

  it("leaves places far from anything tall low", () => {
    const [width, height] = [40, 40];
    const data = new Uint8Array(width * height);
    data[5 * width + 5] = 200;
    const texels = heightTexels({ width, height, data });
    expect(texels[(30 * width + 30) * TEXEL + 1]).toBe(0);
    expect(texels[(13 * width + 13) * TEXEL + 1]).toBe(200);
  });
});
