/* eslint-disable @typescript-eslint/no-magic-numbers, import/avoid-importing-barrel-files */
import { BufferImageSource, Texture } from "pixi.js";
import { tileFbm } from "./textures";

const SIZE = 256;

/** Draws noise that gathers about its middle out to the full range. */
const spread = (value: number) => Math.min(1, Math.max(0, (value - 0.5) * 1.75 + 0.5));

let made: Texture | undefined;

/**
 * Seamless noise for clouds, mist and the sky, made once: broad vapour (R),
 * more of it elsewhere (G), rounded billows (B), and fine wisps (A). A cloud
 * drawn from a few reads of it costs far less than working out its noise.
 */
export default function vapourTexture(): Texture {
  if (made) return made;
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const uv = [x / SIZE, y / SIZE] as const;
      const billow = [0, 1, 2].reduce(
        (sum, octave) =>
          sum +
          Math.abs(
            tileFbm(uv, [5 * 2 ** octave, 5 * 2 ** octave], { octaves: 1, seed: 61 + octave }) -
              0.5,
          ) *
            2 *
            0.5 ** (octave + 1),
        0,
      );
      pixels.set(
        [
          spread(tileFbm(uv, [4, 4], { octaves: 6, seed: 11 })),
          spread(tileFbm(uv, [4, 4], { octaves: 6, seed: 43 })),
          billow / 0.875,
          spread(tileFbm(uv, [14, 14], { octaves: 4, seed: 97 })),
        ].map((value) => Math.round(value * 255)),
        (y * SIZE + x) * 4,
      );
    }
  }
  made = new Texture({
    source: new BufferImageSource({
      resource: pixels,
      width: SIZE,
      height: SIZE,
      format: "rgba8unorm",
      addressMode: "repeat",
      scaleMode: "linear",
      autoGenerateMipmaps: true,
      alphaMode: "no-premultiply-alpha",
    }),
  });
  return made;
}
