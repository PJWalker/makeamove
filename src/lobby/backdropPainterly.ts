/* eslint-disable @typescript-eslint/no-magic-numbers */
import { PostEffect } from "@pixi/3d";
import type { EffectFragment } from "@pixi/3d";
import { UniformGroup } from "pixi.js";
import type { Vec3 } from "./diorama/kit";

/*
 * The last of the backdrop's finish (backdropGrade.ts): a compact 4-sector
 * Kuwahara oil-paint filter that turns crisp polygon edges into painterly
 * brush dabs while preserving silhouettes; a shoulder that rolls the brightest
 * colours off rather than blowing them out, and a toe that keeps the darkest
 * from going to black; shadows leaning cool ultramarine and lights leaning
 * warm ochre, richer in the middle tones and paler in the brightest; woven
 * linen canvas texture with impasto tooth; a vignette darkening the corners;
 * and a fade into the dark across the top, behind the lobby's title.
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

fn kuwahara(uv: vec2<f32>, stepUv: vec2<f32>) -> vec3<f32> {
  var bestMean = vec3<f32>(0.0);
  var bestVar = 1e9;
  for (var qy = 0; qy < 2; qy++) {
    for (var qx = 0; qx < 2; qx++) {
      let ox = f32(qx) - 1.0;
      let oy = f32(qy) - 1.0;
      let c0 = sampleColor(uv + vec2<f32>(ox, oy) * stepUv).rgb;
      let c1 = sampleColor(uv + vec2<f32>(ox + 1.0, oy) * stepUv).rgb;
      let c2 = sampleColor(uv + vec2<f32>(ox, oy + 1.0) * stepUv).rgb;
      let c3 = sampleColor(uv + vec2<f32>(ox + 1.0, oy + 1.0) * stepUv).rgb;
      let mean = (c0 + c1 + c2 + c3) * 0.25;
      let sq = (c0 * c0 + c1 * c1 + c2 * c2 + c3 * c3) * 0.25 - mean * mean;
      let variance = sq.r + sq.g + sq.b;
      if (variance < bestVar) {
        bestVar = variance;
        bestMean = mean;
      }
    }
  }
  return bestMean;
}

fn effect(uv: vec2<f32>) -> vec4<f32> {
  let luma = vec3<f32>(0.2126, 0.7152, 0.0722);
  let texel = viewTexel();
  let raw = sampleColor(uv).rgb;
  let dabbed = kuwahara(uv, texel * fx.uGrade.w * 1.15);
  let light = mix(raw, dabbed, 0.58);
  let level = max(dot(light, luma), 0.0001);
  let rolled = light * (gradeShoulder(level) / level);
  let rolledLevel = dot(rolled, luma);
  let toed = rolled * 0.965 + vec3<f32>(0.011, 0.013, 0.024);
  let tinted = toed * mix(vec3<f32>(0.88, 0.94, 1.13), vec3<f32>(1.07, 1.0, 0.9), smoothstep(0.05, 0.62, rolledLevel));
  let middling = smoothstep(0.01, 0.12, rolledLevel) * smoothstep(0.85, 0.4, rolledLevel);
  let saturation = 1.0 + middling * 0.22 - smoothstep(0.7, 0.95, rolledLevel) * 0.24;
  let painted = mix(vec3<f32>(dot(tinted, luma)), tinted, saturation);
  let cssPx = uv / texel / fx.uGrade.w;
  let weave = (sin(cssPx.x * 2.1) * sin(cssPx.y * 2.1)) * 0.018;
  let cell = floor(cssPx / 1.4);
  let impasto = (gradeFibre(cell) - 0.5) * 0.055 + (gradeFibre(floor(cell * 0.3) + 17.0) - 0.5) * 0.035;
  let tooth = 1.0 + weave + impasto * (0.75 + 0.5 * rolledLevel);
  let corner = length((uv - 0.5) * vec2<f32>(1.0, 0.8)) * 1.6;
  let dark = fx.uGrade.rgb;
  let vignetted = mix(painted * tooth, dark, smoothstep(0.58, 1.2, corner) * 0.38);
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

vec3 kuwahara(vec2 uv, vec2 stepUv) {
  vec3 bestMean = vec3(0.0);
  float bestVar = 1e9;
  for (int qy = 0; qy < 2; qy++) {
    for (int qx = 0; qx < 2; qx++) {
      float ox = float(qx) - 1.0;
      float oy = float(qy) - 1.0;
      vec3 c0 = sampleColor(uv + vec2(ox, oy) * stepUv).rgb;
      vec3 c1 = sampleColor(uv + vec2(ox + 1.0, oy) * stepUv).rgb;
      vec3 c2 = sampleColor(uv + vec2(ox, oy + 1.0) * stepUv).rgb;
      vec3 c3 = sampleColor(uv + vec2(ox + 1.0, oy + 1.0) * stepUv).rgb;
      vec3 mean = (c0 + c1 + c2 + c3) * 0.25;
      vec3 sq = (c0 * c0 + c1 * c1 + c2 * c2 + c3 * c3) * 0.25 - mean * mean;
      float variance = sq.r + sq.g + sq.b;
      if (variance < bestVar) {
        bestVar = variance;
        bestMean = mean;
      }
    }
  }
  return bestMean;
}

vec4 effect(vec2 uv) {
  vec3 luma = vec3(0.2126, 0.7152, 0.0722);
  vec2 texel = viewTexel();
  vec3 raw = sampleColor(uv).rgb;
  vec3 dabbed = kuwahara(uv, texel * uGrade.w * 1.15);
  vec3 light = mix(raw, dabbed, 0.58);
  float level = max(dot(light, luma), 0.0001);
  vec3 rolled = light * (gradeShoulder(level) / level);
  float rolledLevel = dot(rolled, luma);
  vec3 toed = rolled * 0.965 + vec3(0.011, 0.013, 0.024);
  vec3 tinted = toed * mix(vec3(0.88, 0.94, 1.13), vec3(1.07, 1.0, 0.9), smoothstep(0.05, 0.62, rolledLevel));
  float middling = smoothstep(0.01, 0.12, rolledLevel) * smoothstep(0.85, 0.4, rolledLevel);
  float saturation = 1.0 + middling * 0.22 - smoothstep(0.7, 0.95, rolledLevel) * 0.24;
  vec3 painted = mix(vec3(dot(tinted, luma)), tinted, saturation);
  vec2 cssPx = uv / texel / uGrade.w;
  float weave = (sin(cssPx.x * 2.1) * sin(cssPx.y * 2.1)) * 0.018;
  vec2 cell = floor(cssPx / 1.4);
  float impasto = (gradeFibre(cell) - 0.5) * 0.055 + (gradeFibre(floor(cell * 0.3) + 17.0) - 0.5) * 0.035;
  float tooth = 1.0 + weave + impasto * (0.75 + 0.5 * rolledLevel);
  float corner = length((uv - 0.5) * vec2(1.0, 0.8)) * 1.6;
  vec3 dark = uGrade.rgb;
  vec3 vignetted = mix(painted * tooth, dark, smoothstep(0.58, 1.2, corner) * 0.38);
  return vec4(mix(dark, vignetted, clamp(uv.y / 0.22, 0.0, 1.0)), 1.0);
}
`,
};

/** Paints the picture onto its linen canvas, last of all. */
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

  /** Sets the device pixels per CSS pixel, so the canvas weave and dabs stay the same size. */
  setPixelRatio(ratio: number) {
    this.writeLane(this.uniforms, "uGrade", 3, ratio);
  }
}
