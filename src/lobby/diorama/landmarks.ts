/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { Diorama } from "./diorama";
import { shade } from "./kit";
import type { Vec3 } from "./kit";
import { placePart, placeTinted } from "./meshPack";
import imported from "./meshes/importedLandmarks.json";

/*
 * Buildings and rock from CC-BY models (credited in CREDITS.md), converted by
 * scripts/models/import_models.py to flat-coloured meshes like the rest of the
 * diorama. Each is packed standing on its origin, `HEIGHTS` metres tall.
 */

/** Each imported landmark's height as packed, in metres (from scripts/models/imported/landmarks.json). */
const HEIGHTS = {
  ruinedTowerTall: 13,
  ruinedTowerBroken: 10,
  ruinedTowerStump: 5,
  watchtowerHouse: 9,
  hilltopCastle: 30,
  quaysideTavern: 8,
  fortressGate: 11,
  ancientRuins: 6,
  caveRocks: 3,
} as const;

export type Landmark = keyof typeof HEIGHTS;

/**
 * Stands an imported landmark at `at`, `tall` metres high (its packed height
 * if not given), turned `turn` radians about the vertical, optionally tinted.
 * Returns the point a little below its top, for framing.
 */
export function landmark(
  d: Diorama,
  part: Landmark,
  {
    at,
    tall = HEIGHTS[part],
    turn = 0,
    tint,
  }: { at: Vec3; tall?: number; turn?: number; tint?: Vec3 },
): Vec3 {
  const piece = d.piece(at);
  const scale = tall / HEIGHTS[part];
  piece.body.scale.set(scale, scale, scale);
  piece.body.rotation.y = turn;
  if (tint) placeTinted(piece, { model: imported, part, tint });
  else placePart(piece, imported, part);
  return [at[0], at[1] + tall * 0.75, at[2]];
}

/** Two stacks of rock worn into pillars, standing at `at(z)` (out of a river, say), tinted `colour`. */
export function rockStacks(d: Diorama, at: (z: number) => Vec3, colour: Vec3) {
  for (let index = 0; index < 2; index++) {
    landmark(d, "caveRocks", {
      at: at(d.between(-32, -14)),
      tall: d.between(3.5, 6),
      turn: d.between(0, Math.PI * 2),
      tint: shade(colour, 1.4),
    });
  }
}
