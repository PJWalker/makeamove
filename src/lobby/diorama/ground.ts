/* eslint-disable @typescript-eslint/no-magic-numbers */
import { plane } from "./solids";
import type { Diorama } from "./diorama";
import type { Land } from "./kit";

export type { Land } from "./kit";

/*
 * The ground a diorama stands on: a sheet of land rising and falling as the
 * scene says, painted in patches, as a painter lays in the ground with broad
 * strokes before the detail.
 */

/** Lays the ground down as the diorama's page, to rise and sink as it opens and closes. */
export function ground(
  d: Diorama,
  { height, colour, width = 90, near = 7, far = -62, step = 1.25, finish = "earth" }: Land,
) {
  const depth = near - far;
  const sheet = plane({
    width,
    height: depth,
    widthSegments: Math.round(width / step),
    heightSegments: Math.round(depth / step),
  });
  sheet.rotateX(-Math.PI / 2);
  sheet.translate(0, 0, (near + far) / 2);
  sheet.moved(([x, , z]) => [x, height(x, z), z]).computeNormals();
  sheet.paint((at, index) => colour(at, sheet.normalAt(index)[1]));
  d.land = { height, colour };
  const piece = d.piece([0, 0, 0], { ground: true });
  piece.solid(sheet, "own", { finish });
  return piece;
}
