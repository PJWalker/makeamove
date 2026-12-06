/* eslint-disable @typescript-eslint/no-magic-numbers */
import earcut from "earcut";
import { Solid } from "./solid";

/*
 * Flat outlines, drawn as a pen would (move, line, curve), and the solids
 * made from them: a flat cut-out facing +z, or the outline extruded into a
 * slab of some thickness.
 */

type Point = readonly [number, number];

/** One stretch of an outline: a straight line, or a curve bending towards a control point. */
type Stretch = { kind: "curve"; control: Point; to: Point } | { kind: "line"; to: Point };

/** An outline drawn with a pen, closed back to its start. */
export class Outline {
  private start: Point = [0, 0];
  private readonly stretches: Stretch[] = [];

  moveTo(x: number, y: number) {
    this.start = [x, y];
    this.stretches.length = 0;
    return this;
  }

  lineTo(x: number, y: number) {
    this.stretches.push({ kind: "line", to: [x, y] });
    return this;
  }

  quadraticCurveTo(control: Point, to: Point) {
    this.stretches.push({ kind: "curve", control, to });
    return this;
  }

  /** The outline as points, each curve cut into `divisions` straight pieces, without repeating the start at the end. */
  points(divisions: number): Point[] {
    const points: Point[] = [this.start];
    let from = this.start;
    for (const stretch of this.stretches) {
      if (stretch.kind === "line") points.push(stretch.to);
      else {
        const [[ax, ay], [bx, by], [cx, cy]] = [from, stretch.control, stretch.to];
        for (let step = 1; step <= divisions; step++) {
          const t = step / divisions;
          const [u, v, w] = [(1 - t) ** 2, 2 * (1 - t) * t, t * t];
          points.push([u * ax + v * bx + w * cx, u * ay + v * by + w * cy]);
        }
      }
      from = stretch.to;
    }
    const [first, last] = [points[0], points.at(-1)];
    if (
      points.length > 1 &&
      first &&
      last &&
      Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-9
    )
      points.pop();
    return points;
  }
}

/** Twice the area inside `points`, positive if they run anticlockwise. */
function signedArea(points: readonly Point[]) {
  let area = 0;
  for (const [index, [x, y]] of points.entries()) {
    const [nx, ny] = points[(index + 1) % points.length]!;
    area += x * ny - nx * y;
  }
  return area;
}

/** `points` running anticlockwise, and their triangles, each anticlockwise too. */
function triangulated(points: readonly Point[]) {
  const around = signedArea(points) < 0 ? points.toReversed() : [...points];
  const triangles = earcut(around.flat());
  const faces: number[] = [];
  for (let index = 0; index < triangles.length; index += 3) {
    const [a, b, c] = [triangles[index]!, triangles[index + 1]!, triangles[index + 2]!];
    const area = signedArea([around[a]!, around[b]!, around[c]!]);
    if (area < 0) faces.push(a, c, b);
    else faces.push(a, b, c);
  }
  return { around, faces };
}

/** A flat cut-out of `outline` in the xy plane, facing +z. */
export function cutOut(outline: Outline, { curveSegments = 12 } = {}) {
  const { around, faces } = triangulated(outline.points(curveSegments));
  const positions = around.flatMap(([x, y]) => [x, y, 0]);
  const normals = around.flatMap(() => [0, 0, 1]);
  return new Solid(positions, { indices: faces, normals });
}

/** `outline` extruded from z 0 to z `depth`, a slab with flat faces and square edges. */
export function extruded(outline: Outline, { depth = 1, curveSegments = 12 } = {}) {
  const { around, faces } = triangulated(outline.points(curveSegments));
  const positions: number[] = [];
  const put = (index: number, z: number) => {
    const [x, y] = around[index]!;
    positions.push(x, y, z);
  };
  for (let face = 0; face < faces.length; face += 3) {
    const [a, b, c] = [faces[face]!, faces[face + 1]!, faces[face + 2]!];
    // The front faces +z; the back, the other way.
    put(a, depth);
    put(b, depth);
    put(c, depth);
    put(a, 0);
    put(c, 0);
    put(b, 0);
  }
  // The edges, facing outwards from an anticlockwise outline.
  for (let index = 0; index < around.length; index++) {
    const next = (index + 1) % around.length;
    put(index, 0);
    put(next, 0);
    put(next, depth);
    put(index, 0);
    put(next, depth);
    put(index, depth);
  }
  return new Solid(positions).computeNormals();
}
