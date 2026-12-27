import { MAX_LEAN } from "../../relief";
import { MAX_WALLS, WALL_SHADE_GLSL } from "../wallShade";

/** How strongly a fully saturated lamp colours what it lights, where it's brightest. */
const TINT = "0.4";
/** How much of a lamp's light a figure takes, at most: some finds its way round. */
const SHADE = "0.85";
/** How many places on the lamp each pixel looks for: first for what's in the way, then for how much shows. */
const SEARCHES = "12";
const SAMPLES = "32";
/** The most figures a lamp's told the places of, to tell where none can be in its way. */
export const MAX_KNOWN = 16;
/** How far to the side of where it's looked for a view may see, for each px from the lamp: more than a px of it. */
const VIEW_SLACK = "0.005";
/** A lamp's quad, over its reach. */
export const quadVertex = /* glsl */ `
uniform vec4 uBox;
varying vec2 vWorld;

void main() {
  vWorld = uBox.xy + vec2(uv.x, 1.0 - uv.y) * uBox.zw;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/** How much of a lamp reaches each pixel, and its colour there: what `Shone` (shone.ts) gathers. */
export const lampFragment = /* glsl */ `
layout(location = 0) out vec4 light;
layout(location = 1) out vec4 wash;
varying vec2 vWorld;
// x, y, height, radius
uniform vec4 uLamp;
// bright, dim, then how far through a flicker (1 is steady)
uniform vec3 uFalloff;
uniform vec3 uColour;
uniform vec4 uWalls[${String(MAX_WALLS)}];
uniform int uWallCount;
// The nearest figure's distance every way from the lamp, as a share of uRange.
uniform samplerCube uDistances;
uniform float uRange;
// How near any figure comes; 0 if there are none.
uniform float uNearest;
// Each figure's middle from the lamp, how far it stands out from that, and how far off the furthest of it is.
uniform vec4 uFigures[${String(MAX_KNOWN)}];
// How many there are, which may be more than that.
uniform int uFigureCount;
// How high what's drawn at each pixel stands, and how high it's drawn as being.
uniform sampler2D uHeights;
// What everything leans out from, how much further for each px it's up, and how far that lifts it.
uniform vec2 uMiddle;
uniform float uSlope;
uniform vec2 uRise;
uniform vec2 uPixels;
${WALL_SHADE_GLSL}
float lightAlpha(float d) {
  d /= mix(0.94, 1.0, uFalloff.z);
  float reach = max(max(uFalloff.y, uFalloff.x * 1.15), 1.0);
  float b = min(uFalloff.x, reach) / reach;
  float f = d / reach;
  if (f >= 1.0) return 0.0;
  if (f < b) return 1.0 - 0.1 * (f / b) * (f / b);
  float u = (f - b) / (1.0 - b);
  return 0.9 * (1.0 - u * u * (3.0 - 2.0 * u));
}

// The i-th of n places spread evenly over a disc, turned by an angle.
vec2 spot(int i, int n, float turn) {
  float angle = float(i) * 2.39996323 + turn;
  return sqrt((float(i) + 0.5) / float(n)) * vec2(cos(angle), sin(angle));
}

// Whether any figure may be in the way of light going this far from the lamp, over the floor, spread so wide.
bool mayMeet(vec2 away, float spread) {
  if (uFigureCount > ${String(MAX_KNOWN)}) return true;
  for (int i = 0; i < uFigureCount; i++) {
    vec4 f = uFigures[i];
    vec2 off = f.xy - away * clamp(dot(f.xy, away) / max(dot(away, away), 1e-6), 0.0, 1.0);
    float room = f.z + f.w * (spread + ${VIEW_SLACK});
    if (dot(off, off) <= room * room) return true;
  }
  return false;
}

// How much of the lamp figures hide from p.
float figureShade(vec3 p) {
  vec3 away = p - vec3(uLamp.x, -uLamp.y, uLamp.z);
  float far = length(away);
  if (uNearest <= 0.0 || uNearest >= far || away.z >= 0.0) return 0.0;
  // The lamp, seen from p past something at a distance, spreads this wide in the lamp's views.
  float spread = uLamp.w * (1.0 / uNearest - 1.0 / far);
  if (!mayMeet(away.xy, spread)) return 0.0;
  vec3 dir = away / far;
  vec3 across = normalize(cross(dir, abs(dir.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0)));
  vec3 along = cross(dir, across);
  // Each pixel turns its samples its own way, so soft edges have no bands.
  float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float inFront = far * 0.99 / uRange;
  float sum = 0.0;
  float found = 0.0;
  for (int i = 0; i < ${SEARCHES}; i++) {
    vec2 s = spot(i, ${SEARCHES}, turn) * spread;
    float d = textureLod(uDistances, dir + across * s.x + along * s.y, 0.0).r;
    if (d < inFront) { sum += d; found += 1.0; }
  }
  if (found == 0.0) return 0.0;
  spread = uLamp.w * max(0.0, found / (sum * uRange) - 1.0 / far);
  float hits = 0.0;
  for (int i = 0; i < ${SAMPLES}; i++) {
    vec2 s = spot(i, ${SAMPLES}, turn) * spread;
    if (textureLod(uDistances, dir + across * s.x + along * s.y, 0.0).r < inFront) hits += 1.0;
  }
  return ${SHADE} * hits / ${SAMPLES}.0;
}

void main() {
  vec2 heights = texture2D(uHeights, gl_FragCoord.xy / uPixels).rg;
  // Where what's drawn here really is (traceBack in relief.ts).
  vec2 world = uMiddle + (vWorld - heights.g * uRise - uMiddle) / (1.0 + min(${String(MAX_LEAN)}, heights.g * uSlope));
  vec2 to = uLamp.xy - world;
  float dist = length(to);
  float strength = lightAlpha(dist) * mix(0.8, 1.0, uFalloff.z);
  if (strength <= 0.0) discard;
  // On the lamp itself, nothing's in the way.
  int walls = dist < 1e-6 ? 0 : uWallCount;
  vec2 dir = to / max(dist, 1e-6);
  float hid = 0.0;
  for (int i = 0; i < ${String(MAX_WALLS)}; i++) {
    if (i >= walls || hid >= 1.0) break;
    hid += hidden(world, dir, dist, uLamp.w, uWalls[i]);
  }
  if (hid >= 1.0) discard;
  float a = strength * (1.0 - hid) * (1.0 - figureShade(vec3(world.x, -world.y, heights.r)));
  // By how far the colour is from white, so white light changes nothing.
  float tint = ${TINT} * a * (max(max(uColour.r, uColour.g), uColour.b) - min(min(uColour.r, uColour.g), uColour.b));
  light = vec4(a);
  wash = vec4(uColour * tint, tint);
}
`;
