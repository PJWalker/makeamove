/* eslint-disable @typescript-eslint/no-magic-numbers */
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
  mix,
  rtt,
  screenCoordinate,
  screenUV,
  smoothstep,
  step,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { FloatType, Vector3 } from "three/webgpu";
import type { Node, TextureNode, WebGPURenderer } from "three/webgpu";

/*
 * The finish on the backdrop's picture, for three's render pipeline. It works on
 * the colours as drawn (sRGB, 0 to 1):
 *   - an exposure, like an eye's, that adjusts over a second or two to how
 *     bright the picture is, so a dark cave shows and a sunlit ridge doesn't
 *     glare, and a shoulder that rolls the brightest colours off rather than
 *     blowing them out;
 *   - a slight cross-processed grade: bright colours lean towards yellow and
 *     dark ones towards indigo, like film developed in the wrong chemistry;
 *   - a vignette, darkening the corners into the cave's dark;
 *   - the grain of the paper it's painted on, still on the screen while the
 *     strokes move over it;
 *   - a fade into the dark across the top, behind the lobby's title.
 */

/** How far down the picture the fade from the dark reaches. */
const FADE = 0.22;

const LUMA = vec3(0.299, 0.587, 0.114);
/** The places the picture's brightness is metered at, across and down, below the fade at the top. */
const METER = { across: 12, down: 8 };
/** The brightness (a geometric mean) the exposure brings a picture towards. */
const KEY = 0.2;
/** How far the exposure may brighten or darken the picture. */
const EXPOSURE = { least: 0.7, most: 2.2 };
/** How quickly the exposure adjusts, per second. */
const ADAPT = 1.4;
/** Seconds between readings of the picture's brightness: it changes slowly, and each reading waits on the GPU. */
const METER_EVERY = 0.25;
/** Where the shoulder starts rolling the brightest colours off, and the brightest it lets them be: paint, not light. */
const KNEE = 0.58;
const CEILING = 0.93;

/** The picture's mean log brightness, over a grid of points, as a 1x1 picture to read back. */
function meter(picture: TextureNode) {
  let total: Node<"float"> = float(0);
  for (let row = 0; row < METER.down; row++) {
    for (let column = 0; column < METER.across; column++) {
      const at = vec2(
        (column + 0.5) / METER.across,
        FADE + ((row + 0.5) / METER.down) * (1 - FADE),
      );
      total = total.add(log(dot(picture.sample(at).rgb, LUMA).add(0.01)));
    }
  }
  return rtt(vec4(total.div(METER.across * METER.down), 0, 0, 1), 1, 1, { type: FloatType });
}

/** Rolls brightness above the knee off smoothly towards the ceiling. */
const shoulder = (light: Node<"float">) =>
  mix(
    light,
    float(KNEE).add(float(CEILING - KNEE).mul(exp(light.sub(KNEE).div(KNEE - CEILING)).oneMinus())),
    step(KNEE, light),
  );

/** A repeatable number in [0, 1) for a point. */
const paper = (point: Node<"vec2">) => {
  const p3 = fract(vec3(point.x, point.y, point.x).mul(vec3(0.1031, 0.103, 0.0973)));
  const mixed = p3.add(dot(p3, p3.yxz.add(33.33)));
  return fract(mixed.x.add(mixed.y).mul(mixed.z));
};

function backdropGrade(picture: TextureNode) {
  const metered = meter(picture);
  const settings = {
    /** How much the picture is brightened or darkened, adjusted by `adapt`. */
    exposure: uniform(1),
    /** How strong the cross-processing is, from 0 (none) to 1. */
    strength: uniform(1),
    /** The dark the picture fades into, in sRGB. */
    dark: uniform(new Vector3()),
    /** Device pixels per CSS pixel, so the paper's grain stays the same size. */
    pixelRatio: uniform(1),
  };
  const exposed = picture.rgb.mul(settings.exposure);
  const level = max(dot(exposed, LUMA), 0.0001);
  // The metering is kept in the picture, so it's drawn along with it, though it adds nothing.
  const rolled = exposed.mul(shoulder(level).div(level)).add(metered.sample(vec2(0.5)).y);
  const rolledLevel = dot(rolled, LUMA);
  // Richer colour in the middle tones, as paint has, easing off in the shadows and highlights;
  // and the brightest colours mixed towards a warm cream, never pure white.
  const middling = smoothstep(0.02, 0.25, rolledLevel).mul(smoothstep(0.9, 0.5, rolledLevel));
  const saturated = mix(vec3(rolledLevel), rolled, middling.mul(0.35).add(1));
  const drawn = mix(
    saturated,
    vec3(1, 0.93, 0.8).mul(rolledLevel),
    smoothstep(0.62, 0.9, rolledLevel).mul(0.45),
  );
  const light = dot(drawn, LUMA);
  const bright = smoothstep(0.3, 0.9, light).mul(settings.strength);
  const shadow = smoothstep(0, 0.3, light).oneMinus().mul(settings.strength);
  // Highlights: hold red and green, pull blue down, towards yellow.
  const warmed = drawn.mul(mix(vec3(1), vec3(1.06, 1, 0.72), bright));
  // Shadows: tint towards indigo, and lift the blacks into it, as a painted dark is never black.
  const graded = mix(warmed, warmed.mul(vec3(0.82, 0.78, 1.38)), shadow).add(
    vec3(0.02, 0.008, 0.05).mul(shadow),
  );
  const cell = floor(screenCoordinate.xy.div(settings.pixelRatio.mul(2)));
  const grain = paper(cell)
    .mul(0.08)
    .add(paper(cell.mul(0.37).add(17)).mul(0.03))
    .add(0.95);
  const corner = length(screenUV.sub(0.5).mul(vec2(1, 0.8))).mul(1.6);
  const vignetted = mix(graded.mul(grain), settings.dark, smoothstep(0.55, 1.1, corner).mul(0.3));
  const output = vec4(mix(settings.dark, vignetted, clamp(screenUV.y.div(FADE), 0, 1)), 1);
  let reading = false;
  let last = 0;
  let lastRead = -Infinity;
  /** Reads how bright the last picture was, and moves the exposure towards what suits it. */
  const adapt = async (renderer: WebGPURenderer, seconds: number) => {
    const { renderTarget } = metered;
    const now = performance.now() / 1000;
    if (reading || !renderTarget || now - lastRead < METER_EVERY) return;
    lastRead = now;
    reading = true;
    const pixels = await renderer
      .readRenderTargetPixelsAsync(renderTarget, 0, 0, 1, 1)
      .catch(() => undefined)
      .finally(() => {
        reading = false;
      });
    if (!pixels) return;
    const mean = Math.exp(pixels[0] ?? Math.log(KEY));
    const target = Math.min(EXPOSURE.most, Math.max(EXPOSURE.least, KEY / mean));
    const toward = 1 - Math.exp(-Math.min(0.5, Math.max(0, seconds - last)) * ADAPT);
    last = seconds;
    settings.exposure.value += (target - settings.exposure.value) * toward;
  };
  return { output, settings, adapt };
}

export default backdropGrade;
