/* eslint-disable @typescript-eslint/no-magic-numbers */
import { PostEffect } from "@pixi/3d";
import type { EffectFragment } from "@pixi/3d";
import { UniformGroup } from "pixi.js";
import type { Vec3 } from "./diorama/kit";

/*
 * The last of the backdrop's finish (backdropGrade.ts): a shoulder that
 * rolls the brightest colours off rather than blowing them out, and a toe
 * that keeps the darkest from going to black; shadows leaning cool and
 * lights leaning warm, more colour in the middle tones and less in the
 * brightest, as paint has; the tooth of the card it's printed on, still on
 * the screen while the scene moves over it; a vignette, darkening the
 * corners; and a fade into the dark across the top, behind the lobby's title.
 */

/*
 * Paint's colour and the card: brightness above 0.62 rolled off towards 0.96,
 * a toe, shadows cool and lights warm, the middle tones richer and the
 * brightest paler; then the card's tooth (cells 1.5 CSS pixels across), the
 * vignette, and the fade into the dark across the top 22%.
 * `uGrade` is (dark r, g, b, device pixels per CSS pixel).
 */
const PAINTERLY: EffectFragment = {
  gpu: /* wgsl */ `
fn gradeFibre(point: vec2<f32>) -> f32 {
  var p3 = fract(vec3<f32>(point.x, point.y, point.x) * vec3<f32>(0.1031, 0.103, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

fn gradeShoulder(light: f32) -> f32 {
  let rolled = 0.62 + (0.96 - 0.62) * (1.0 - exp((light - 0.62) / (0.62 - 0.96)));
  return mix(light, rolled, step(0.62, light));
}

fn effect(uv: vec2<f32>) -> vec4<f32> {
  let luma = vec3<f32>(0.2126, 0.7152, 0.0722);
  let light = sampleColor(uv).rgb;
  let level = max(dot(light, luma), 0.0001);
  let rolled = light * (gradeShoulder(level) / level);
  let rolledLevel = dot(rolled, luma);
  let toed = rolled * 0.97 + vec3<f32>(0.012, 0.012, 0.02);
  let tinted = toed * mix(vec3<f32>(0.92, 0.96, 1.08), vec3<f32>(1.05, 1.0, 0.93), smoothstep(0.05, 0.6, rolledLevel));
  let middling = smoothstep(0.01, 0.12, rolledLevel) * smoothstep(0.85, 0.4, rolledLevel);
  let saturation = 1.0 + middling * 0.2 - smoothstep(0.7, 0.95, rolledLevel) * 0.25;
  let painted = mix(vec3<f32>(dot(tinted, luma)), tinted, saturation);
  let cell = floor(uv / viewTexel() / (fx.uGrade.w * 1.5));
  let tooth = gradeFibre(cell) * 0.05 + gradeFibre(floor(cell * 0.25) + 17.0) * 0.03 + 0.96;
  let corner = length((uv - 0.5) * vec2<f32>(1.0, 0.8)) * 1.6;
  let dark = fx.uGrade.rgb;
  let vignetted = mix(painted * tooth, dark, smoothstep(0.6, 1.2, corner) * 0.35);
  return vec4<f32>(mix(dark, vignetted, clamp(uv.y / 0.22, 0.0, 1.0)), 1.0);
}
`,
  gl: /* glsl */ `
float gradeFibre(vec2 point) {
  vec3 p3 = fract(vec3(point.x, point.y, point.x) * vec3(0.1031, 0.103, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float gradeShoulder(float light) {
  float rolled = 0.62 + (0.96 - 0.62) * (1.0 - exp((light - 0.62) / (0.62 - 0.96)));
  return mix(light, rolled, step(0.62, light));
}

vec4 effect(vec2 uv) {
  vec3 luma = vec3(0.2126, 0.7152, 0.0722);
  vec3 light = sampleColor(uv).rgb;
  float level = max(dot(light, luma), 0.0001);
  vec3 rolled = light * (gradeShoulder(level) / level);
  float rolledLevel = dot(rolled, luma);
  vec3 toed = rolled * 0.97 + vec3(0.012, 0.012, 0.02);
  vec3 tinted = toed * mix(vec3(0.92, 0.96, 1.08), vec3(1.05, 1.0, 0.93), smoothstep(0.05, 0.6, rolledLevel));
  float middling = smoothstep(0.01, 0.12, rolledLevel) * smoothstep(0.85, 0.4, rolledLevel);
  float saturation = 1.0 + middling * 0.2 - smoothstep(0.7, 0.95, rolledLevel) * 0.25;
  vec3 painted = mix(vec3(dot(tinted, luma)), tinted, saturation);
  vec2 cell = floor(uv / viewTexel() / (uGrade.w * 1.5));
  float tooth = gradeFibre(cell) * 0.05 + gradeFibre(floor(cell * 0.25) + 17.0) * 0.03 + 0.96;
  float corner = length((uv - 0.5) * vec2(1.0, 0.8)) * 1.6;
  vec3 dark = uGrade.rgb;
  vec3 vignetted = mix(painted * tooth, dark, smoothstep(0.6, 1.2, corner) * 0.35);
  return vec4(mix(dark, vignetted, clamp(uv.y / 0.22, 0.0, 1.0)), 1.0);
}
`,
};

/** Paints the picture onto its card, last of all. */
export default class PainterlyEffect extends PostEffect {
  protected override readonly fragment = PAINTERLY;
  protected override readonly uniforms = new UniformGroup({
    uGrade: { value: new Float32Array([0, 0, 0, 1]), type: "vec4<f32>" },
  });

  /** Sets the dark the picture fades into, in linear light. */
  setDark([r, g, b]: Vec3) {
    for (const [lane, value] of [r, g, b].entries())
      this.writeLane(this.uniforms, "uGrade", lane, value);
  }

  /** Sets the device pixels per CSS pixel, so the card's tooth stays the same size. */
  setPixelRatio(ratio: number) {
    this.writeLane(this.uniforms, "uGrade", 3, ratio);
  }
}
