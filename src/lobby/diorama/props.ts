/* eslint-disable @typescript-eslint/no-magic-numbers */
import { plane } from "./solids";

import { blend, linear } from "./kit";
import { Solid } from "./solid";
import type { Piece, Vec3 } from "./kit";
import { scale } from "./vec";

/*
 * Shapes the dioramas' pieces share: solids pushed out of true, light falling
 * through the air, and snow settling on whatever is under it.
 */

/**
 * Pushes each vertex of a geometry in or out from its centre by smooth,
 * repeatable lumps, `amount` of the way at most: the same for vertices that
 * share a place, so the surface doesn't tear.
 */
export function lumpy(
  solid: Solid,
  amount: number,
  { seed, scale: stretch = 1.6 }: { seed: number; scale?: number },
) {
  const phases = Array.from(
    { length: 9 },
    (_, index) => (Math.sin((seed + 1) * (index + 3) * 12.9898) * 43_758.545) % (Math.PI * 2),
  );
  const [a = 0, b = 0, c = 0, e = 0, f = 0, g = 0, h = 0, i = 0, j = 0] = phases;
  return solid.moved((at) => {
    const [x, y, z] = scale(at, stretch);
    const bump =
      Math.sin(x * 1.3 + a) * Math.sin(y * 1.1 + b) * Math.sin(z * 1.2 + c) * 0.6 +
      Math.sin(x * 2.9 + e + y * 0.7) * Math.sin(z * 3.1 + f) * 0.3 +
      Math.sin(x * 6.1 + g) * Math.sin(y * 5.7 + h) * Math.sin(z * 6.3 + i + j) * 0.12;
    const wobble = 1 + bump * amount;
    return [at[0] * wobble, at[1] * wobble, at[2] * wobble];
  });
}

/**
 * A shaft of light falling through the air from above, `long` metres from top
 * to foot: brightest down its middle and near its top, and fading out softly
 * at its sides and towards its foot, so it has no edges. Two crossed sheets,
 * so it shows from any side.
 */
export function shaft(
  piece: Piece,
  {
    at,
    width,
    long,
    colour,
    turn = [0, 0, 0],
  }: { at: Vec3; width: number; long: number; colour: Vec3; turn?: Vec3 },
) {
  for (const spin of [0, Math.PI / 2]) {
    const sheet = plane({ width, height: long, widthSegments: 8, heightSegments: 12 });
    sheet.paint(([x, y]) => {
      const across = Math.cos((x / width) * Math.PI) ** 2;
      const down = 0.5 - y / long;
      const strength =
        across * Math.min(1, (1 - down) / 0.35) * (1 - down * 0.5) * Math.min(1, down / 0.15);
      return scale(colour, strength * 0.6);
    });
    sheet.rotateY(spin);
    piece.sheen(sheet, "own", { at, turn });
  }
}

/**
 * A blanket of snow settled on the upward-facing surfaces of a placed `solid`.
 * Returns `undefined` if nothing on the solid faces up enough to hold snow.
 */
export function snowCap(
  solid: Solid,
  {
    colour = linear("#eef3fa"),
    thickness = 0.08,
    threshold = 0.42,
    seed = 0,
  }: { colour?: Vec3; thickness?: number; threshold?: number; seed?: number } = {},
): Solid | undefined {
  const shaped = solid.welded().computeNormals();
  const { indices } = shaped;
  if (!indices) return undefined;
  const { count } = shaped;
  const cover = new Float32Array(count);
  for (let index = 0; index < count; index++) {
    const [x, , z] = shaped.at(index);
    const [, up] = shaped.normalAt(index);
    const wobble = Math.sin(x * 3.7 + seed) * Math.cos(z * 3.3 - seed * 1.3) * 0.08;
    const raw = Math.min(1, Math.max(0, (up + wobble - threshold) / (1 - threshold)));
    cover[index] = raw * raw * (3 - 2 * raw);
  }
  const remap = new Int32Array(count).fill(-1);
  const positions: number[] = [];
  const keptCover: number[] = [];
  const keptIndices: number[] = [];
  const tuck = thickness * 0.35;
  const take = (index: number) => {
    let next = remap[index]!;
    if (next === -1) {
      next = positions.length / 3;
      remap[index] = next;
      const [px, py, pz] = shaped.at(index);
      const [nx, ny, nz] = shaped.normalAt(index);
      const c = cover[index]!;
      const lift = thickness * c;
      const inset = (1 - Math.min(1, c * 3.5)) * tuck;
      positions.push(
        px + nx * (lift * 0.35 - inset),
        py + lift * 0.85 + ny * (lift * 0.15 - inset),
        pz + nz * (lift * 0.35 - inset),
      );
      keptCover.push(c);
    }
    return next;
  };
  for (let face = 0; face < indices.length; face += 3) {
    const a = indices[face]!;
    const b = indices[face + 1]!;
    const c = indices[face + 2]!;
    if (cover[a]! > 0 || cover[b]! > 0 || cover[c]! > 0) {
      keptIndices.push(take(a), take(b), take(c));
    }
  }
  if (keptIndices.length === 0) return undefined;
  const rim = blend(colour, linear("#b8cce8"), 0.35);
  const cap = new Solid(positions, { indices: keptIndices }).computeNormals();
  cap.paint((_, index) => blend(rim, colour, Math.min(1, keptCover[index]! * 1.6)));
  return cap;
}
