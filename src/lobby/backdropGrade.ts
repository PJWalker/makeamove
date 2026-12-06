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
  log,
  max,
  min,
  mix,
  pow,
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
import type { Node, PassNode } from "three/webgpu";

/*
 * The finish on the backdrop's picture, for three's render pipeline, working
 * on the colours as lit (linear light), so every scene, a sunlit forest or a
 * cave lit by one torch, ends up painted in the same range:
 *   - an exposure, from how bright the picture is overall, that brings dim
 *     scenes up and bright ones down part of the way, as a painter keys a
 *     picture without making night look like day;
 *   - light spilling from the brightest things into the air round them;
 *   - a shoulder that rolls the brightest colours off rather than blowing
 *     them out, and a toe that keeps the darkest from going to black;
 *   - shadows leaning cool and lights leaning warm, more colour in the
 *     middle tones and less in the brightest, as paint has;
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
/** The overall brightness a picture is keyed to, how far towards it each is brought, and the limits. */
const KEY = 0.2;
const ADAPTING = 0.65;
const [DIMMEST, BRIGHTEST] = [0.6, 1.5];
/** How many places across and down the picture's brightness is measured. */
const SAMPLES = 6;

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

/** How much to brighten or darken `picture` by: from the average of its log brightness, below the title. */
function exposure(picture: PassNode) {
  const texture = picture.getTextureNode();
  let total: Node<"float"> = float(0);
  for (let across = 0; across < SAMPLES; across++) {
    for (let down = 0; down < SAMPLES; down++) {
      const at = vec2((across + 0.5) / SAMPLES, 0.3 + ((down + 0.5) / SAMPLES) * 0.65);
      const seen = min(texture.sample(at).rgb, HOTTEST);
      total = total.add(log(dot(seen, LUMA).add(0.001)));
    }
  }
  const average = exp(total.div(SAMPLES * SAMPLES));
  return clamp(pow(float(KEY).div(average), ADAPTING), DIMMEST, BRIGHTEST);
}

/** Paint's colour: shadows cool, lights warm, the middle tones richer and the brightest paler. */
function painterly(light: Node<"vec3">) {
  const level = max(dot(light, LUMA), 0.0001);
  const rolled = light.mul(shoulder(level).div(level));
  const rolledLevel = dot(rolled, LUMA);
  const toed = rolled.mul(0.97).add(vec3(0.012, 0.012, 0.02));
  const tinted = toed.mul(
    mix(vec3(0.92, 0.96, 1.08), vec3(1.05, 1, 0.93), smoothstep(0.05, 0.6, rolledLevel)),
  );
  const middling = smoothstep(0.01, 0.12, rolledLevel).mul(smoothstep(0.85, 0.4, rolledLevel));
  const saturation = middling
    .mul(0.2)
    .add(1)
    .sub(smoothstep(0.7, 0.95, rolledLevel).mul(0.25));
  return mix(vec3(dot(tinted, LUMA)), tinted, saturation);
}

function backdropGrade(picture: PassNode) {
  const settings = {
    /** The dark the picture fades into, in linear light. */
    dark: uniform(new Vector3()),
    /** Device pixels per CSS pixel, so the card's tooth stays the same size. */
    pixelRatio: uniform(1),
  };
  // Nothing brighter than paint can hold, even a surface a light all but touches.
  const exposed = vec4(min(picture.rgb, HOTTEST).mul(exposure(picture)), 1);
  const lit = exposed.rgb.add(bloom(exposed, 0.5, 0.5, 1.3).rgb);
  const painted = painterly(lit);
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
