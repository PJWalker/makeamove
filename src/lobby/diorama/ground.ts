/* eslint-disable @typescript-eslint/no-magic-numbers */
import { BufferAttribute, PlaneGeometry, Vector3 } from "three/webgpu";
import type { Diorama } from "./diorama";
import type { Finish, Vec3 } from "./kit";

/*
 * The ground a diorama stands on: a sheet of land rising and falling as the
 * scene says, painted in patches, as a painter lays in the ground with broad
 * strokes before the detail.
 */

export interface Land {
  /** How high the ground is at a point. */
  height: (x: number, z: number) => number;
  /** The colour at a point, and how steeply the ground there faces up (1 for flat). */
  colour: (at: Vector3, up: number) => Vec3;
  /** How far the sheet reaches: across, and from near to far. */
  width?: number;
  near?: number;
  far?: number;
  /** The size of a facet. */
  step?: number;
  /** What the ground is like to the light: bare earth, or snow. */
  finish?: Finish;
}

/** Lays the ground down as the diorama's page, to rise and sink as it opens and closes. */
export function ground(
  d: Diorama,
  { height, colour, width = 90, near = 7, far = -62, step = 0.7, finish = "matte" }: Land,
) {
  const depth = near - far;
  const sheet = new PlaneGeometry(width, depth, Math.round(width / step), Math.round(depth / step));
  sheet.rotateX(-Math.PI / 2);
  sheet.translate(0, 0, (near + far) / 2);
  const position = sheet.getAttribute("position");
  for (let index = 0; index < position.count; index++) {
    position.setY(index, height(position.getX(index), position.getZ(index)));
  }
  sheet.computeVertexNormals();
  sheet.deleteAttribute("uv");
  const normals = sheet.getAttribute("normal");
  const colours = new Float32Array(position.count * 3);
  const at = new Vector3();
  for (let index = 0; index < position.count; index++) {
    colours.set(colour(at.fromBufferAttribute(position, index), normals.getY(index)), index * 3);
  }
  sheet.setAttribute("color", new BufferAttribute(colours, 3));
  d.land = { height, colour };
  const piece = d.piece([0, 0, 0], { ground: true });
  piece.solid(sheet.toNonIndexed(), "own", { finish });
  sheet.dispose();
  return piece;
}
