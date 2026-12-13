/* eslint-disable @typescript-eslint/no-magic-numbers */
import { FINISHES } from "./kit";
import type { Finish, Piece, Vec3 } from "./kit";
import { Solid } from "./solid";

/*
 * Compact quantized mesh loader for Blender-authored diorama assets.
 * Each PackedSubmesh holds one material batch of a rig part: Uint16 positions
 * quantized to its bounding box, Int8 unit normals, Uint8 sRGB vertex colours
 * (converted to linear RGB on decode), and Uint16 triangle indices, base64-encoded.
 */

export interface PackedSubmesh {
  readonly batch: string;
  readonly min: readonly number[];
  readonly span: readonly number[];
  readonly verts: number;
  readonly indices: number;
  readonly data: string;
}

export interface PackedModel {
  readonly parts: Readonly<Record<string, readonly PackedSubmesh[]>>;
}

const toLinear = (channel: number) =>
  channel <= 0.040_45 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

const LINEAR_LUT = Float32Array.from({ length: 256 }, (_, byte) => toLinear(byte / 255));

const FINISH_LOOKUP = new Map<string, Finish>(FINISHES.map((finish) => [finish, finish]));

const cache = new WeakMap<PackedSubmesh, Solid>();

function decodeBase64(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.codePointAt(index) ?? 0;
  }
  return bytes;
}

/** Decodes a packed submesh into a cached Solid (cloned on every call so transforms stay isolated). */
export function unpackSubmesh(submesh: PackedSubmesh): Solid {
  let base = cache.get(submesh);
  if (!base) {
    const bytes = decodeBase64(submesh.data);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const { verts, indices: indexCount, min, span } = submesh;

    const positions = new Float32Array(verts * 3);
    const normals = new Float32Array(verts * 3);
    const colours = new Float32Array(verts * 3);
    const indices = new Uint32Array(indexCount);

    let offset = 0;
    const inv65535 = 1 / 65_535;
    const minX = min[0] ?? 0;
    const minY = min[1] ?? 0;
    const minZ = min[2] ?? 0;
    const spanX = span[0] ?? 1;
    const spanY = span[1] ?? 1;
    const spanZ = span[2] ?? 1;
    for (let v = 0; v < verts; v++) {
      const baseIndex = v * 3;
      positions[baseIndex] = minX + view.getUint16(offset, true) * inv65535 * spanX;
      positions[baseIndex + 1] = minY + view.getUint16(offset + 2, true) * inv65535 * spanY;
      positions[baseIndex + 2] = minZ + view.getUint16(offset + 4, true) * inv65535 * spanZ;
      offset += 6;
    }

    for (let v = 0; v < verts * 3; v++) {
      normals[v] = view.getInt8(offset + v) / 127;
    }
    offset += verts * 3;

    // Normalize decoded normals so quantization drift never leaves non-unit vectors.
    for (let v = 0; v < verts; v++) {
      const baseIndex = v * 3;
      const nx = normals[baseIndex]!;
      const ny = normals[baseIndex + 1]!;
      const nz = normals[baseIndex + 2]!;
      const len = Math.hypot(nx, ny, nz) || 1;
      normals[baseIndex] = nx / len;
      normals[baseIndex + 1] = ny / len;
      normals[baseIndex + 2] = nz / len;
    }

    for (let v = 0; v < verts * 3; v++) {
      colours[v] = LINEAR_LUT[bytes[offset + v]!]!;
    }
    offset += verts * 3;

    for (let i = 0; i < indexCount; i++) {
      indices[i] = view.getUint16(offset + i * 2, true);
    }

    base = new Solid(positions, { indices, normals, colours });
    cache.set(submesh, base);
  }
  return base.clone();
}

function addBatch(piece: Piece, batch: string, solid: Solid) {
  switch (batch) {
    case "glow": {
      piece.glow(solid, "own");
      break;
    }
    case "crystal": {
      piece.crystal(solid, "own");
      break;
    }
    case "additive": {
      piece.sheen(solid, "own");
      break;
    }
    default: {
      piece.solid(solid, "own", { finish: FINISH_LOOKUP.get(batch) ?? "matte" });
      break;
    }
  }
}

/** Places every submesh of a named part from `model` onto `piece`, preserving its finishes and vertex colours. */
export function placePart(piece: Piece, model: PackedModel, partName: string) {
  const submeshes = model.parts[partName];
  if (!submeshes) return;
  for (const submesh of submeshes) {
    addBatch(piece, submesh.batch, unpackSubmesh(submesh));
  }
}

/** Places a named part from `model` onto `piece`, multiplying its neutral vertex luminance by linear RGB `tint`. */
export function placeTinted(
  piece: Piece,
  { model, part, tint }: { model: PackedModel; part: string; tint: Vec3 },
) {
  const submeshes = model.parts[part];
  if (!submeshes) return;
  const [tr, tg, tb] = tint;
  for (const submesh of submeshes) {
    const solid = unpackSubmesh(submesh);
    const { colours } = solid;
    if (colours) {
      for (let i = 0; i < colours.length; i += 3) {
        colours[i] = colours[i]! * tr;
        colours[i + 1] = colours[i + 1]! * tg;
        colours[i + 2] = colours[i + 2]! * tb;
      }
    }
    addBatch(piece, submesh.batch, solid);
  }
}
