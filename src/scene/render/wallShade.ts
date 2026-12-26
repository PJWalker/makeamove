import type { Point } from "../grid";
import { segmentDistance } from "../vision";
import type { Segment } from "../vision";

/*
 * How much of a lamp the walls hide, per pixel: `lampHidden` in
 * scene/vision.ts, as shader code, for the lamps (lamps/lampShader.ts) and for
 * sight (sightMesh.ts), whose eye is a lamp a pixel across.
 */

/** Most walls one lamp takes into account: the nearest, if there are more. */
export const MAX_WALLS = 180;
/** How many numbers a wall is to a shader: its two ends. */
const WALL_SIZE = 4;
/** How many numbers hold all the walls a lamp takes. */
export const WALL_NUMBERS = MAX_WALLS * WALL_SIZE;

/** `hidden(p, dir, dist, radius, wall)`: the share of a lamp, `dist` along `dir` from p, that a wall hides from there. */
export const WALL_SHADE_GLSL = /* glsl */ `
float discShare(float t) {
  float c = clamp(t, -1.0, 1.0);
  return 0.5 + (c * sqrt(1.0 - c * c) + asin(c)) / 3.14159265;
}

float hidden(vec2 p, vec2 dir, float dist, float radius, vec4 s) {
  vec2 a = s.xy - p;
  vec2 b = s.zw - p;
  vec2 n = vec2(-dir.y, dir.x);
  float r = max(radius, 1e-6);
  // Most walls are clear of the lamp, to one side: from p it's never wider than it is.
  float sa = dot(a, n);
  float sb = dot(b, n);
  if (min(sa, sb) >= r || max(sa, sb) <= -r) return 0.0;
  float da = dot(a, dir);
  float db = dot(b, dir);
  float near = dist * 1e-4;
  if (max(da, db) <= near || min(da, db) >= dist) return 0.0;
  if (da < near) { a = mix(a, b, (near - da) / (db - da)); da = near; }
  else if (db < near) { b = mix(a, b, (near - da) / (db - da)); db = near; }
  if (da > dist) { a = mix(a, b, (dist - da) / (db - da)); da = dist; }
  else if (db > dist) { b = mix(a, b, (dist - da) / (db - da)); db = dist; }
  float ta = dot(a, n) * dist / (da * r);
  float tb = dot(b, n) * dist / (db * r);
  if (min(ta, tb) >= 1.0 || max(ta, tb) <= -1.0) return 0.0;
  return abs(discShare(tb) - discShare(ta));
}
`;

/** Write the walls nearest a lamp into a shader's array of them. How many there are. */
export function packWalls(into: Float32Array, at: Point, walls: Segment[]): number {
  const nearest =
    walls.length > MAX_WALLS
      ? walls
          .toSorted((a, b) => segmentDistance(at, a) - segmentDistance(at, b))
          .slice(0, MAX_WALLS)
      : walls;
  for (const [index, { a, b }] of nearest.entries())
    into.set([a.x, a.y, b.x, b.y], index * WALL_SIZE);
  return nearest.length;
}
