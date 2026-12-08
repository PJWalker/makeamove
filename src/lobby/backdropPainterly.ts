/* eslint-disable @typescript-eslint/no-magic-numbers, import/avoid-importing-barrel-files */
import { FullscreenPass, PostEffect } from "@pixi/3d";
import type { EffectFragment, EffectIO, RenderGraph } from "@pixi/3d";
import { UniformGroup } from "pixi.js";
import addStructureFlowPasses from "./backdropBrushwork";
import type { Vec3 } from "./diorama/kit";

/*
 * The last of the backdrop's finish (backdropGrade.ts):
 *   - contour-following 8-sector elliptical anisotropic Kuwahara oil-paint
 *     brushwork driven by the half-res Di Zenzo structure tensor flow field
 *     (backdropBrushwork.ts), with depth-aware brush sizing (tighter on the
 *     adventuring party in focus, looser across distant peaks and sky);
 *   - subtle directional bristle impasto aligned with each stroke's tangent;
 *   - filmic shoulder that rolls the brightest colours off rather than blowing
 *     them out (with extended HDR headroom), and a toe keeping darks luminous;
 *   - painterly colour harmony: cool ultramarine shadows, warm ochre lights,
 *     richer midtones, and softer highlights;
 *   - woven linen canvas tooth, vignette, and top title scrim.
 *
 * `uGrade` is (darkR, darkG, darkB, devicePixelRatio).
 * `uTone`  is (peakLuminance, focusDistance, 0, 0).
 */

const PAINTERLY: EffectFragment = {
  gpu: /* wgsl */ `
const SECTORS = array<vec2<f32>, 8>(
  vec2<f32>(1.0, 0.0),
  vec2<f32>(0.70710678, 0.70710678),
  vec2<f32>(0.0, 1.0),
  vec2<f32>(-0.70710678, 0.70710678),
  vec2<f32>(-1.0, 0.0),
  vec2<f32>(-0.70710678, -0.70710678),
  vec2<f32>(0.0, -1.0),
  vec2<f32>(0.70710678, -0.70710678)
);

fn gradeFibre(point: vec2<f32>) -> f32 {
  var p3 = fract(vec3<f32>(point.x, point.y, point.x) * vec3<f32>(0.1031, 0.103, 0.0973));
  p3 += vec3<f32>(dot(p3, p3.yxz + vec3<f32>(33.33)));
  return fract((p3.x + p3.y) * p3.z);
}

fn brushNoise(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = mix(gradeFibre(i), gradeFibre(i + vec2<f32>(1.0, 0.0)), u.x);
  let b = mix(gradeFibre(i + vec2<f32>(0.0, 1.0)), gradeFibre(i + vec2<f32>(1.0, 1.0)), u.x);
  return mix(a, b, u.y);
}

fn perceptual(c: vec3<f32>) -> vec3<f32> {
  let p = max(c, vec3<f32>(0.0));
  return p / (vec3<f32>(1.0) + p);
}

fn gradeShoulder(light: f32, peak: f32) -> f32 {
  let sdr = mix(light, 0.62 + 0.36 * (1.0 - exp(-(light - 0.62) / 0.36)), step(0.62, light));
  let reserve = max(peak - 0.98, 0.0);
  let excess = max(light - 5.2, 0.0);
  return sdr + reserve * (1.0 - exp(-excess / 9.0));
}

fn effect(uv: vec2<f32>) -> vec4<f32> {
  let luma = vec3<f32>(0.2126, 0.7152, 0.0722);
  let texel = viewTexel();
  let pixelRatio = fx.uGrade.w;
  let peak = fx.uTone.x;
  let focus = fx.uTone.y;

  let raw = sampleColor(uv).rgb;
  let rawP = perceptual(raw);
  let flow = sampleColor2(uv);
  let tangent = normalize(flow.xy + vec2<f32>(1e-5, 0.0));
  let normal = vec2<f32>(-tangent.y, tangent.x);
  let aniso = flow.z;

  // Tighter strokes on the focal plane (party), broader impressionist strokes in the distance.
  let depth = linearDepth(sampleDepth(uv));
  let distFactor = smoothstep(2.2, 26.0, abs(depth - focus));
  let radiusPx = 2.35 * pixelRatio * mix(0.76, 1.52, distFactor);
  let stretch = 1.0 + 0.85 * aniso;
  let majorAxis = tangent * (radiusPx * stretch);
  let minorAxis = normal * (radiusPx / stretch);

  var ringLin: array<vec3<f32>, 8>;
  var ringPer: array<vec3<f32>, 8>;
  for (var i = 0; i < 8; i++) {
    let dir = SECTORS[i];
    let off = (majorAxis * dir.x + minorAxis * dir.y) * texel;
    let c = sampleColor(clamp(uv + off, vec2<f32>(0.0), vec2<f32>(1.0))).rgb;
    ringLin[i] = c;
    ringPer[i] = perceptual(c);
  }

  var colourSum = vec3<f32>(0.0);
  var weightSum = 0.0;
  for (var i = 0; i < 8; i++) {
    let prev = (i + 7) & 7;
    let next = (i + 1) & 7;
    let meanLin = raw * 0.22 + ringLin[i] * 0.38 + ringLin[prev] * 0.20 + ringLin[next] * 0.20;
    let meanP = rawP * 0.22 + ringPer[i] * 0.38 + ringPer[prev] * 0.20 + ringPer[next] * 0.20;
    let m2P = rawP * rawP * 0.22
      + ringPer[i] * ringPer[i] * 0.38
      + ringPer[prev] * ringPer[prev] * 0.20
      + ringPer[next] * ringPer[next] * 0.20;
    let varRgb = max(m2P - meanP * meanP, vec3<f32>(0.0));
    let variance = varRgb.r + varRgb.g + varRgb.b;
    let inv = 1.0 / (1.0 + 230.0 * variance);
    let inv2 = inv * inv;
    let w = inv2 * inv2;
    colourSum += meanLin * w;
    weightSum += w;
  }

  let kuwahara = colourSum / max(weightSum, 1e-6);
  let hdrBlend = smoothstep(4.2, 10.0, dot(raw, luma));
  let light = mix(raw, kuwahara, mix(0.76, 0.28, hdrBlend));

  let level = max(dot(light, luma), 0.0001);
  let rolled = light * (gradeShoulder(level, peak) / level);
  let rolledLevel = dot(rolled, luma);
  let toed = rolled * 0.96 + vec3<f32>(0.009, 0.012, 0.025);
  let sdrTint = mix(vec3<f32>(0.82, 0.91, 1.18), vec3<f32>(1.12, 1.02, 0.86), smoothstep(0.05, 0.58, rolledLevel));
  let tinted = toed * mix(sdrTint, vec3<f32>(1.0), smoothstep(0.95, 1.4, rolledLevel));
  let middling = smoothstep(0.01, 0.11, rolledLevel) * smoothstep(0.86, 0.38, rolledLevel);
  let sdrDesat = smoothstep(0.74, 0.98, rolledLevel) * (1.0 - smoothstep(1.0, 1.35, rolledLevel)) * 0.22;
  let hdrDesat = smoothstep(2.0, max(peak, 2.2), rolledLevel) * 0.24;
  let saturation = 1.0 + middling * 0.34 - sdrDesat - hdrDesat;
  let painted = mix(vec3<f32>(dot(tinted, luma)), tinted, saturation);

  // Contour-aligned directional bristle ridges layered with fine woven linen canvas tooth.
  let cssPx = uv / texel / pixelRatio;
  let strokeCoord = vec2<f32>(dot(cssPx, tangent) * 0.13, dot(cssPx, normal) * 0.72);
  let bristle = (brushNoise(strokeCoord) - 0.5) * 0.058;
  let bristleMask = smoothstep(0.015, 0.14, rolledLevel) * (1.0 - smoothstep(0.95, 2.2, rolledLevel));
  let weave = (sin(cssPx.x * 2.1) * sin(cssPx.y * 2.1)) * 0.015;
  let cell = floor(cssPx / 1.4);
  let impasto = (gradeFibre(cell) - 0.5) * 0.042 + (gradeFibre(floor(cell * 0.3) + vec2<f32>(17.0)) - 0.5) * 0.028;
  let tooth = 1.0 + weave + bristle * bristleMask + impasto * (0.72 + 0.45 * min(rolledLevel, 1.0));

  let corner = length((uv - 0.5) * vec2<f32>(1.0, 0.8)) * 1.6;
  let dark = fx.uGrade.rgb;
  let vignetted = mix(painted * tooth, dark, smoothstep(0.54, 1.18, corner) * 0.44);
  let topBand = smoothstep(0.0, 0.24, uv.y);
  let titleEllipse = length(vec2<f32>((uv.x - 0.5) * 1.9, max(0.0, uv.y - 0.14) * 3.8));
  let titleScrim = mix(0.46, 1.0, smoothstep(0.35, 1.05, titleEllipse));
  return vec4<f32>(mix(dark, vignetted, mix(0.24, 1.0, topBand) * titleScrim), 1.0);
}
`,
  gl: /* glsl */ `
const vec2 SECTORS[8] = vec2[8](
  vec2(1.0, 0.0),
  vec2(0.70710678, 0.70710678),
  vec2(0.0, 1.0),
  vec2(-0.70710678, 0.70710678),
  vec2(-1.0, 0.0),
  vec2(-0.70710678, -0.70710678),
  vec2(0.0, -1.0),
  vec2(0.70710678, -0.70710678)
);

float gradeFibre(vec2 point) {
  vec3 p3 = fract(vec3(point.x, point.y, point.x) * vec3(0.1031, 0.103, 0.0973));
  p3 += vec3(dot(p3, p3.yxz + vec3(33.33)));
  return fract((p3.x + p3.y) * p3.z);
}

float brushNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = mix(gradeFibre(i), gradeFibre(i + vec2(1.0, 0.0)), u.x);
  float b = mix(gradeFibre(i + vec2(0.0, 1.0)), gradeFibre(i + vec2(1.0, 1.0)), u.x);
  return mix(a, b, u.y);
}

vec3 perceptual(vec3 c) {
  vec3 p = max(c, vec3(0.0));
  return p / (vec3(1.0) + p);
}

float gradeShoulder(float light, float peak) {
  float sdr = mix(light, 0.62 + 0.36 * (1.0 - exp(-(light - 0.62) / 0.36)), step(0.62, light));
  float reserve = max(peak - 0.98, 0.0);
  float excess = max(light - 5.2, 0.0);
  return sdr + reserve * (1.0 - exp(-excess / 9.0));
}

vec4 effect(vec2 uv) {
  vec3 luma = vec3(0.2126, 0.7152, 0.0722);
  vec2 texel = viewTexel();
  float pixelRatio = uGrade.w;
  float peak = uTone.x;
  float focus = uTone.y;

  vec3 raw = sampleColor(uv).rgb;
  vec3 rawP = perceptual(raw);
  vec4 flow = sampleColor2(uv);
  vec2 tangent = normalize(flow.xy + vec2(1e-5, 0.0));
  vec2 normal = vec2(-tangent.y, tangent.x);
  float aniso = flow.z;

  float depth = linearDepth(sampleDepth(uv));
  float distFactor = smoothstep(2.2, 26.0, abs(depth - focus));
  float radiusPx = 2.35 * pixelRatio * mix(0.76, 1.52, distFactor);
  float stretch = 1.0 + 0.85 * aniso;
  vec2 majorAxis = tangent * (radiusPx * stretch);
  vec2 minorAxis = normal * (radiusPx / stretch);

  vec3 ringLin[8];
  vec3 ringPer[8];
  for (int i = 0; i < 8; i++) {
    vec2 dir = SECTORS[i];
    vec2 off = (majorAxis * dir.x + minorAxis * dir.y) * texel;
    vec3 c = sampleColor(clamp(uv + off, vec2(0.0), vec2(1.0))).rgb;
    ringLin[i] = c;
    ringPer[i] = perceptual(c);
  }

  vec3 colourSum = vec3(0.0);
  float weightSum = 0.0;
  for (int i = 0; i < 8; i++) {
    int prev = (i + 7) & 7;
    int next = (i + 1) & 7;
    vec3 meanLin = raw * 0.22 + ringLin[i] * 0.38 + ringLin[prev] * 0.20 + ringLin[next] * 0.20;
    vec3 meanP = rawP * 0.22 + ringPer[i] * 0.38 + ringPer[prev] * 0.20 + ringPer[next] * 0.20;
    vec3 m2P = rawP * rawP * 0.22
      + ringPer[i] * ringPer[i] * 0.38
      + ringPer[prev] * ringPer[prev] * 0.20
      + ringPer[next] * ringPer[next] * 0.20;
    vec3 varRgb = max(m2P - meanP * meanP, vec3(0.0));
    float variance = varRgb.r + varRgb.g + varRgb.b;
    float inv = 1.0 / (1.0 + 230.0 * variance);
    float inv2 = inv * inv;
    float w = inv2 * inv2;
    colourSum += meanLin * w;
    weightSum += w;
  }

  vec3 kuwahara = colourSum / max(weightSum, 1e-6);
  float hdrBlend = smoothstep(4.2, 10.0, dot(raw, luma));
  vec3 light = mix(raw, kuwahara, mix(0.76, 0.28, hdrBlend));

  float level = max(dot(light, luma), 0.0001);
  vec3 rolled = light * (gradeShoulder(level, peak) / level);
  float rolledLevel = dot(rolled, luma);
  vec3 toed = rolled * 0.96 + vec3(0.009, 0.012, 0.025);
  vec3 sdrTint = mix(vec3(0.82, 0.91, 1.18), vec3(1.12, 1.02, 0.86), smoothstep(0.05, 0.58, rolledLevel));
  vec3 tinted = toed * mix(sdrTint, vec3(1.0), smoothstep(0.95, 1.4, rolledLevel));
  float middling = smoothstep(0.01, 0.11, rolledLevel) * smoothstep(0.86, 0.38, rolledLevel);
  float sdrDesat = smoothstep(0.74, 0.98, rolledLevel) * (1.0 - smoothstep(1.0, 1.35, rolledLevel)) * 0.22;
  float hdrDesat = smoothstep(2.0, max(peak, 2.2), rolledLevel) * 0.24;
  float saturation = 1.0 + middling * 0.34 - sdrDesat - hdrDesat;
  vec3 painted = mix(vec3(dot(tinted, luma)), tinted, saturation);

  vec2 cssPx = uv / texel / pixelRatio;
  vec2 strokeCoord = vec2(dot(cssPx, tangent) * 0.13, dot(cssPx, normal) * 0.72);
  float bristle = (brushNoise(strokeCoord) - 0.5) * 0.058;
  float bristleMask = smoothstep(0.015, 0.14, rolledLevel) * (1.0 - smoothstep(0.95, 2.2, rolledLevel));
  float weave = (sin(cssPx.x * 2.1) * sin(cssPx.y * 2.1)) * 0.015;
  vec2 cell = floor(cssPx / 1.4);
  float impasto = (gradeFibre(cell) - 0.5) * 0.042 + (gradeFibre(floor(cell * 0.3) + vec2(17.0)) - 0.5) * 0.028;
  float tooth = 1.0 + weave + bristle * bristleMask + impasto * (0.72 + 0.45 * min(rolledLevel, 1.0));

  float corner = length((uv - 0.5) * vec2(1.0, 0.8)) * 1.6;
  vec3 dark = uGrade.rgb;
  vec3 vignetted = mix(painted * tooth, dark, smoothstep(0.54, 1.18, corner) * 0.44);
  float topBand = smoothstep(0.0, 0.24, uv.y);
  float titleEllipse = length(vec2((uv.x - 0.5) * 1.9, max(0.0, uv.y - 0.14) * 3.8));
  float titleScrim = mix(0.46, 1.0, smoothstep(0.35, 1.05, titleEllipse));
  return vec4(mix(dark, vignetted, mix(0.24, 1.0, topBand) * titleScrim), 1.0);
}
`,
};

/** Paints the picture with contour-following anisotropic oil brushwork onto its linen canvas, last of all. */
export default class PainterlyEffect extends PostEffect {
  protected override readonly uniforms = new UniformGroup({
    uGrade: { value: new Float32Array([0, 0, 0, 1]), type: "vec4<f32>" },
    uTone: { value: new Float32Array([0.96, 8.5, 0, 0]), type: "vec4<f32>" },
  });

  /** Sets the dark the picture fades into, in linear light. */
  setDark([r, g, b]: Vec3) {
    for (const [lane, value] of [r, g, b].entries())
      this.writeLane(this.uniforms, "uGrade", lane, value);
  }

  /** Sets the device pixels per CSS pixel, so the canvas weave and brushstrokes stay the same size. */
  setPixelRatio(ratio: number) {
    this.writeLane(this.uniforms, "uGrade", 3, ratio);
  }

  /** Sets the peak linear luminance the shoulder rolls towards (0.96 on SDR, higher on HDR). */
  setPeak(peak: number) {
    this.writeLane(this.uniforms, "uTone", 0, peak);
  }

  /** Sets the focal distance in metres so brushstrokes stay tight on the party and loosen in the distance. */
  setFocus(distance: number) {
    this.writeLane(this.uniforms, "uTone", 1, Math.max(2, distance));
  }

  public override build(graph: RenderGraph, io: EffectIO): void {
    const flow = addStructureFlowPasses(graph, io);
    graph.addPass(
      new FullscreenPass({
        renderer: io.renderer,
        label: "painterly:finish",
        fragment: PAINTERLY,
        uniforms: this.uniforms,
        reads: { color: io.input, color2: flow, depth: graph.sceneDepth },
        writes: io.output,
      }),
    );
  }
}
