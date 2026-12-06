/* eslint-disable @typescript-eslint/no-magic-numbers */
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import {
  clamp,
  dot,
  exp,
  float,
  floor,
  fract,
  length,
  max,
  min,
  mix,
  screenCoordinate,
  screenUV,
  smoothstep,
  step,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { Vector3 } from "three/webgpu";
import type { Node } from "three/webgpu";

/*
 * The finish on the backdrop's picture, for three's render pipeline, working
 * on the colours as lit (linear light):
 *   - a shoulder that rolls the brightest colours off rather than blowing
 *     them out, so a torch's nearest ring is bright paint, not white;
 *   - a little more colour in the middle tones, as poster paint has;
 *   - a vignette, darkening the corners;
 *   - the tooth of the card it's printed on, still on the screen while the
 *     scene moves over it;
 *   - a fade into the dark across the top, behind the lobby's title.
 */

/** How far down the picture the fade from the dark reaches. */
const FADE = 0.22;
const LUMA = vec3(0.2126, 0.7152, 0.0722);
/** Where the shoulder starts rolling the brightest colours off, and the brightest it lets them be. */
const KNEE = 0.62;
const CEILING = 0.96;
/** The brightest light the picture takes in. */
const HOTTEST = 12;

/** Rolls brightness above the knee off smoothly towards the ceiling. */
const shoulder = (light: Node<"float">) =>
  mix(
    light,
    float(KNEE).add(float(CEILING - KNEE).mul(exp(light.sub(KNEE).div(KNEE - CEILING)).oneMinus())),
    step(KNEE, light),
  );

/** A repeatable number in [0, 1) for a point. */
const fibre = (point: Node<"vec2">) => {
  const p3 = fract(vec3(point.x, point.y, point.x).mul(vec3(0.1031, 0.103, 0.0973)));
  const mixed = p3.add(dot(p3, p3.yxz.add(33.33)));
  return fract(mixed.x.add(mixed.y).mul(mixed.z));
};

function backdropGrade(picture: Node<"vec4">) {
  const settings = {
    /** The dark the picture fades into, in linear light. */
    dark: uniform(new Vector3()),
    /** Device pixels per CSS pixel, so the card's tooth stays the same size. */
    pixelRatio: uniform(1),
  };
  // Nothing brighter than paint can hold, even a surface a light all but touches, then
  // light spilling from the brightest things into the air round them.
  const held = vec4(min(picture.rgb, HOTTEST), 1);
  const lit = held.rgb.add(bloom(held, 0.55, 0.45, 0.9).rgb);
  const level = max(dot(lit, LUMA), 0.0001);
  const rolled = lit.mul(shoulder(level).div(level));
  const rolledLevel = dot(rolled, LUMA);
  const middling = smoothstep(0.01, 0.12, rolledLevel).mul(smoothstep(0.85, 0.4, rolledLevel));
  const painted = mix(vec3(rolledLevel), rolled, middling.mul(0.18).add(1));
  const cell = floor(screenCoordinate.xy.div(settings.pixelRatio.mul(1.5)));
  const tooth = fibre(cell)
    .mul(0.05)
    .add(fibre(floor(cell.mul(0.25)).add(17)).mul(0.03))
    .add(0.96);
  const corner = length(screenUV.sub(0.5).mul(vec2(1, 0.8))).mul(1.6);
  const vignetted = mix(painted.mul(tooth), settings.dark, smoothstep(0.6, 1.2, corner).mul(0.35));
  const output = vec4(mix(settings.dark, vignetted, clamp(screenUV.y.div(FADE), 0, 1)), 1);
  return { output, settings };
}

export default backdropGrade;
