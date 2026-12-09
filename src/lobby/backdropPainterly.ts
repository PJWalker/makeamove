/* eslint-disable @typescript-eslint/no-magic-numbers, import/avoid-importing-barrel-files, max-lines */
import { FullscreenPass, PostEffect, passthroughFragment } from "@pixi/3d";
import type { EffectFragment, EffectIO, RenderGraph, RenderSession } from "@pixi/3d";
import { RenderTexture, UniformGroup } from "pixi.js";
import HistoryLoadPass from "./backdropHistoryPass";
import type { BackdropDebugView, SceneFlow } from "./backdropParams";
import type { Vec3 } from "./diorama/kit";

/*
 * Persistent oil-brushstroke overpainting renderer (last pass of backdropGrade.ts):
 *   1. `painterly:guide` (half-res) runs ONCE per frame before stroke evaluation,
 *      packing:
 *        - RG: blended stroke tangent (conceptual scene flow + Oklab gradient + motion)
 *        - B:  Oklab high-pass detail (distance from each pixel's local 'home' colour)
 *        - A:  Oklab ΔE between the current scene and the persistent painted canvas
 *   2. `painterly:strokes` reads `guide` in 1 fetch per cell, enabling a 5×5 broad
 *      search grid (genuinely long sweeping strokes without 3×3 cell-boundary clipping)
 *      with two organic brush archetypes (curved ribbon and soft oval filbert).
 *   3. `painterly:composite` blends the new strokes onto the persistent canvas with
 *      wet-on-wet paint pickup and stacked impasto height, then `painterly:save`
 *      persists it across frames (and across resizes without resetting).
 *   4. `painterly:finish` applies filmic shoulder, colour harmony, vibrance, and
 *      light-tinted 3D impasto relief & varnish specular lighting.
 *
 * `uGrade`   is (darkR, darkG, darkB, devicePixelRatio).
 * `uTone`    is (peakLuminance, focusDistance, unused, swirl).
 * `uPaint`   is (brushStrength, strokeMinPx, saturationBoost, impasto).
 * `uStyle`   is (colorBreak, frameIndex, strokeMaxPx, paintInProgress).
 * `uFlowA`   is (focusScreenX, focusScreenY, radialWeight, vortexWeight).
 * `uFlowB`   is (driftX, driftY, waveFreq, curlMix).
 * `uRefresh` is (baseRefresh, repaintDelta, detailMix, edgeSoftness).
 * `uStroke`  is (strokeLength, regionBend, strokeLaziness, colourTolerance).
 * `uBlend`   is (wetMix, 0, 0, 0).
 */

const KAWASE_DOWN: EffectFragment = {
  gpu: /* wgsl */ `
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let step = inputTexel();
  let c = sampleColor(uv).rgb * 4.0;
  let nw = sampleColor(clamp(uv + vec2<f32>(-step.x, -step.y), vec2<f32>(0.0), vec2<f32>(1.0))).rgb;
  let ne = sampleColor(clamp(uv + vec2<f32>(step.x, -step.y), vec2<f32>(0.0), vec2<f32>(1.0))).rgb;
  let sw = sampleColor(clamp(uv + vec2<f32>(-step.x, step.y), vec2<f32>(0.0), vec2<f32>(1.0))).rgb;
  let se = sampleColor(clamp(uv + vec2<f32>(step.x, step.y), vec2<f32>(0.0), vec2<f32>(1.0))).rgb;
  return vec4<f32>((c + nw + ne + sw + se) * 0.125, 1.0);
}
`,
  gl: /* glsl */ `
vec4 effect(vec2 uv) {
  vec2 step = inputTexel();
  vec3 c = sampleColor(uv).rgb * 4.0;
  vec3 nw = sampleColor(clamp(uv + vec2(-step.x, -step.y), vec2(0.0), vec2(1.0))).rgb;
  vec3 ne = sampleColor(clamp(uv + vec2(step.x, -step.y), vec2(0.0), vec2(1.0))).rgb;
  vec3 sw = sampleColor(clamp(uv + vec2(-step.x, step.y), vec2(0.0), vec2(1.0))).rgb;
  vec3 se = sampleColor(clamp(uv + vec2(step.x, step.y), vec2(0.0), vec2(1.0))).rgb;
  return vec4((c + nw + ne + sw + se) * 0.125, 1.0);
}
`,
};

const GUIDE: EffectFragment = {
  gpu: /* wgsl */ `
fn hash21(p: vec2<f32>) -> f32 {
  var p3 = fract(vec3<f32>(p.x, p.y, p.x) * vec3<f32>(0.1031, 0.1030, 0.0973));
  p3 += vec3<f32>(dot(p3, p3.yxz + vec3<f32>(33.33)));
  return fract((p3.x + p3.y) * p3.z);
}

fn vnoise(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = mix(hash21(i), hash21(i + vec2<f32>(1.0, 0.0)), u.x);
  let b = mix(hash21(i + vec2<f32>(0.0, 1.0)), hash21(i + vec2<f32>(1.0, 1.0)), u.x);
  return mix(a, b, u.y);
}

fn curlSwirl(p: vec2<f32>) -> vec2<f32> {
  let e = 0.08;
  let nx = vnoise(p + vec2<f32>(e, 0.0)) - vnoise(p - vec2<f32>(e, 0.0));
  let ny = vnoise(p + vec2<f32>(0.0, e)) - vnoise(p - vec2<f32>(0.0, e));
  let c = vec2<f32>(ny, -nx);
  let len = length(c);
  if (len < 1e-4) {
    return vec2<f32>(1.0, 0.0);
  }
  return c / len;
}

fn perceptualRgb(raw: vec3<f32>) -> vec3<f32> {
  let pos = max(raw, vec3<f32>(0.0));
  return sqrt(pos / (vec3<f32>(1.0) + pos * 0.45));
}

fn colourDist(a: vec3<f32>, b: vec3<f32>) -> f32 {
  let d = (a - b) * vec3<f32>(0.62, 0.82, 0.46);
  return length(d);
}

fn colourLuma(c: vec3<f32>) -> f32 {
  return dot(c, vec3<f32>(0.299, 0.587, 0.114));
}

fn blendTangent(tA: vec2<f32>, tB: vec2<f32>, w: f32) -> vec2<f32> {
  let a2 = vec2<f32>(tA.x * tA.x - tA.y * tA.y, 2.0 * tA.x * tA.y);
  let b2 = vec2<f32>(tB.x * tB.x - tB.y * tB.y, 2.0 * tB.x * tB.y);
  let m2 = mix(a2, b2, w);
  let angle = 0.5 * atan2(m2.y, m2.x);
  return vec2<f32>(cos(angle), sin(angle));
}

fn conceptualFlow(uv: vec2<f32>, flowA: vec4<f32>, flowB: vec4<f32>, swirlAmt: f32) -> vec2<f32> {
  let toFocus = (uv - flowA.xy) * vec2<f32>(1.5, 1.0);
  let rLen = length(toFocus);
  let radial = toFocus / max(rLen, 0.02);
  let vortex = vec2<f32>(-radial.y, radial.x);
  let swirlFalloff = exp(-rLen * 1.15);
  let swirlGain = 0.35 + swirlAmt * 0.32;
  let wave = sin(uv.y * (5.0 + flowB.z * 9.0) + uv.x * (3.0 + flowB.z * 5.0)) * flowB.z * 0.45;
  let drift = vec2<f32>(flowB.x, flowB.y + wave);
  let curl = curlSwirl(uv * vec2<f32>(4.6, 2.9));
  let combined = radial * flowA.z * (0.55 + 0.45 * swirlFalloff)
    + vortex * flowA.w * (0.45 + 0.95 * swirlFalloff) * swirlGain
    + drift * 0.85
    + curl * flowB.w * 0.65 * swirlGain;
  let len = length(combined);
  if (len < 1e-4) {
    return vec2<f32>(1.0, 0.0);
  }
  return combined / len;
}

fn effect(uv: vec2<f32>) -> vec4<f32> {
  let swirlAmt = fx.uTone.w;
  let isInit = fx.uStyle.y < 0.5;
  let stepUv = inputTexel() * 1.5;

  // Dual Kawase 2nd stage on the 0.5x pre-blurred input: smooth 'home' colour + anti-aliased gradient.
  let cRgb = sampleColor(uv).rgb;
  let nwRgb = sampleColor(clamp(uv + vec2<f32>(-stepUv.x, -stepUv.y), vec2<f32>(0.0), vec2<f32>(1.0))).rgb;
  let neRgb = sampleColor(clamp(uv + vec2<f32>(stepUv.x, -stepUv.y), vec2<f32>(0.0), vec2<f32>(1.0))).rgb;
  let swRgb = sampleColor(clamp(uv + vec2<f32>(-stepUv.x, stepUv.y), vec2<f32>(0.0), vec2<f32>(1.0))).rgb;
  let seRgb = sampleColor(clamp(uv + vec2<f32>(stepUv.x, stepUv.y), vec2<f32>(0.0), vec2<f32>(1.0))).rgb;
  let homeRgb = (cRgb * 4.0 + nwRgb + neRgb + swRgb + seRgb) * 0.125;

  let centerP = perceptualRgb(cRgb);
  let homeP = perceptualRgb(homeRgb);
  let pNW = perceptualRgb(nwRgb);
  let pNE = perceptualRgb(neRgb);
  let pSW = perceptualRgb(swRgb);
  let pSE = perceptualRgb(seRgb);

  let highPass = colourDist(centerP, homeP);
  let meanEdge = (colourDist(pNW, centerP) + colourDist(pNE, centerP) + colourDist(pSW, centerP) + colourDist(pSE, centerP)) * 0.25;
  let detail = smoothstep(0.02, 0.19, max(highPass * 1.35, meanEdge));

  let lNW = colourLuma(pNW);
  let lNE = colourLuma(pNE);
  let lSW = colourLuma(pSW);
  let lSE = colourLuma(pSE);
  let gx = (lNE + lSE) - (lNW + lSW);
  let gy = (lSW + lSE) - (lNW + lNE);
  let gradMag = length(vec2<f32>(gx, gy));
  var colourTan = vec2<f32>(1.0, 0.0);
  if (gradMag > 1e-4) {
    colourTan = vec2<f32>(-gy, gx) / gradMag;
  }

  let sceneDir = conceptualFlow(uv, fx.uFlowA, fx.uFlowB, swirlAmt);
  let swirlBias = clamp(swirlAmt / (swirlAmt + 1.8), 0.0, 0.96);
  let colourWeight = clamp(smoothstep(0.02, 0.16, gradMag) * (1.0 - swirlBias * 0.88), 0.0, 0.92);
  var dir = blendTangent(sceneDir, colourTan, colourWeight);

  var seedDiff = 1.0;
  if (!isInit) {
    let prevP = perceptualRgb(sampleColor2(uv).rgb);
    seedDiff = colourDist(centerP, prevP);
    if (gradMag > 0.018) {
      let it = colourLuma(centerP) - colourLuma(prevP);
      if (abs(it) > 0.022) {
        let flowVec = -vec2<f32>(gx, gy) * (it / (gradMag * gradMag + 0.003));
        let fLen = length(flowVec);
        if (fLen > 0.05) {
          let motionW = smoothstep(0.06, 0.20, seedDiff) * smoothstep(0.05, 0.45, fLen);
          dir = blendTangent(dir, flowVec / fLen, motionW * 0.78);
        }
      }
    }
  }
  return vec4<f32>(dir.x, dir.y, detail, seedDiff);
}
`,
  gl: /* glsl */ `
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.x, p.y, p.x) * vec3(0.1031, 0.1030, 0.0973));
  p3 += vec3(dot(p3, p3.yxz + vec3(33.33)));
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x);
  float b = mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x);
  return mix(a, b, u.y);
}

vec2 curlSwirl(vec2 p) {
  float e = 0.08;
  float nx = vnoise(p + vec2(e, 0.0)) - vnoise(p - vec2(e, 0.0));
  float ny = vnoise(p + vec2(0.0, e)) - vnoise(p - vec2(0.0, e));
  vec2 c = vec2(ny, -nx);
  float len = length(c);
  if (len < 1e-4) {
    return vec2(1.0, 0.0);
  }
  return c / len;
}

vec3 perceptualRgb(vec3 raw) {
  vec3 pos = max(raw, vec3(0.0));
  return sqrt(pos / (vec3(1.0) + pos * 0.45));
}

float colourDist(vec3 a, vec3 b) {
  vec3 d = (a - b) * vec3(0.62, 0.82, 0.46);
  return length(d);
}

float colourLuma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

vec2 blendTangent(vec2 tA, vec2 tB, float w) {
  vec2 a2 = vec2(tA.x * tA.x - tA.y * tA.y, 2.0 * tA.x * tA.y);
  vec2 b2 = vec2(tB.x * tB.x - tB.y * tB.y, 2.0 * tB.x * tB.y);
  vec2 m2 = mix(a2, b2, w);
  float angle = 0.5 * atan(m2.y, m2.x);
  return vec2(cos(angle), sin(angle));
}

vec2 conceptualFlow(vec2 uv, vec4 flowA, vec4 flowB, float swirlAmt) {
  vec2 toFocus = (uv - flowA.xy) * vec2(1.5, 1.0);
  float rLen = length(toFocus);
  vec2 radial = toFocus / max(rLen, 0.02);
  vec2 vortex = vec2(-radial.y, radial.x);
  float swirlFalloff = exp(-rLen * 1.15);
  float swirlGain = 0.35 + swirlAmt * 0.32;
  float wave = sin(uv.y * (5.0 + flowB.z * 9.0) + uv.x * (3.0 + flowB.z * 5.0)) * flowB.z * 0.45;
  vec2 drift = vec2(flowB.x, flowB.y + wave);
  vec2 curl = curlSwirl(uv * vec2(4.6, 2.9));
  vec2 combined = radial * flowA.z * (0.55 + 0.45 * swirlFalloff)
    + vortex * flowA.w * (0.45 + 0.95 * swirlFalloff) * swirlGain
    + drift * 0.85
    + curl * flowB.w * 0.65 * swirlGain;
  float len = length(combined);
  if (len < 1e-4) {
    return vec2(1.0, 0.0);
  }
  return combined / len;
}

vec4 effect(vec2 uv) {
  float swirlAmt = uTone.w;
  bool isInit = uStyle.y < 0.5;
  vec2 stepUv = inputTexel() * 1.5;

  vec3 cRgb = sampleColor(uv).rgb;
  vec3 nwRgb = sampleColor(clamp(uv + vec2(-stepUv.x, -stepUv.y), vec2(0.0), vec2(1.0))).rgb;
  vec3 neRgb = sampleColor(clamp(uv + vec2(stepUv.x, -stepUv.y), vec2(0.0), vec2(1.0))).rgb;
  vec3 swRgb = sampleColor(clamp(uv + vec2(-stepUv.x, stepUv.y), vec2(0.0), vec2(1.0))).rgb;
  vec3 seRgb = sampleColor(clamp(uv + vec2(stepUv.x, stepUv.y), vec2(0.0), vec2(1.0))).rgb;
  vec3 homeRgb = (cRgb * 4.0 + nwRgb + neRgb + swRgb + seRgb) * 0.125;

  vec3 centerP = perceptualRgb(cRgb);
  vec3 homeP = perceptualRgb(homeRgb);
  vec3 pNW = perceptualRgb(nwRgb);
  vec3 pNE = perceptualRgb(neRgb);
  vec3 pSW = perceptualRgb(swRgb);
  vec3 pSE = perceptualRgb(seRgb);

  float highPass = colourDist(centerP, homeP);
  float meanEdge = (colourDist(pNW, centerP) + colourDist(pNE, centerP) + colourDist(pSW, centerP) + colourDist(pSE, centerP)) * 0.25;
  float detail = smoothstep(0.02, 0.19, max(highPass * 1.35, meanEdge));

  float lNW = colourLuma(pNW);
  float lNE = colourLuma(pNE);
  float lSW = colourLuma(pSW);
  float lSE = colourLuma(pSE);
  float gx = (lNE + lSE) - (lNW + lSW);
  float gy = (lSW + lSE) - (lNW + lNE);
  float gradMag = length(vec2(gx, gy));
  vec2 colourTan = vec2(1.0, 0.0);
  if (gradMag > 1e-4) {
    colourTan = vec2(-gy, gx) / gradMag;
  }

  vec2 sceneDir = conceptualFlow(uv, uFlowA, uFlowB, swirlAmt);
  float swirlBias = clamp(swirlAmt / (swirlAmt + 1.8), 0.0, 0.96);
  float colourWeight = clamp(smoothstep(0.02, 0.16, gradMag) * (1.0 - swirlBias * 0.88), 0.0, 0.92);
  vec2 dir = blendTangent(sceneDir, colourTan, colourWeight);

  float seedDiff = 1.0;
  if (!isInit) {
    vec3 prevP = perceptualRgb(sampleColor2(uv).rgb);
    seedDiff = colourDist(centerP, prevP);
    if (gradMag > 0.018) {
      float it = colourLuma(centerP) - colourLuma(prevP);
      if (abs(it) > 0.022) {
        vec2 flowVec = -vec2(gx, gy) * (it / (gradMag * gradMag + 0.003));
        float fLen = length(flowVec);
        if (fLen > 0.05) {
          float motionW = smoothstep(0.06, 0.20, seedDiff) * smoothstep(0.05, 0.45, fLen);
          dir = blendTangent(dir, flowVec / fLen, motionW * 0.78);
        }
      }
    }
  }
  return vec4(dir.x, dir.y, detail, seedDiff);
}
`,
};

const KAWASE_DOWN_GUIDE: EffectFragment = {
  gpu: /* wgsl */ `
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let offset = clamp(fx.uBlend.y * 0.32, 0.5, 1.5);
  let step = inputTexel() * offset;
  let c = sampleColor(uv) * 4.0;
  let nw = sampleColor(clamp(uv + vec2<f32>(-step.x, -step.y), vec2<f32>(0.0), vec2<f32>(1.0)));
  let ne = sampleColor(clamp(uv + vec2<f32>(step.x, -step.y), vec2<f32>(0.0), vec2<f32>(1.0)));
  let sw = sampleColor(clamp(uv + vec2<f32>(-step.x, step.y), vec2<f32>(0.0), vec2<f32>(1.0)));
  let se = sampleColor(clamp(uv + vec2<f32>(step.x, step.y), vec2<f32>(0.0), vec2<f32>(1.0)));
  return (c + nw + ne + sw + se) * 0.125;
}
`,
  gl: /* glsl */ `
vec4 effect(vec2 uv) {
  float offset = clamp(uBlend.y * 0.32, 0.5, 1.5);
  vec2 step = inputTexel() * offset;
  vec4 c = sampleColor(uv) * 4.0;
  vec4 nw = sampleColor(clamp(uv + vec2(-step.x, -step.y), vec2(0.0), vec2(1.0)));
  vec4 ne = sampleColor(clamp(uv + vec2(step.x, -step.y), vec2(0.0), vec2(1.0)));
  vec4 sw = sampleColor(clamp(uv + vec2(-step.x, step.y), vec2(0.0), vec2(1.0)));
  vec4 se = sampleColor(clamp(uv + vec2(step.x, step.y), vec2(0.0), vec2(1.0)));
  return (c + nw + ne + sw + se) * 0.125;
}
`,
};

const KAWASE_UP_GUIDE: EffectFragment = {
  gpu: /* wgsl */ `
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let offset = clamp(fx.uBlend.y * 0.32, 0.5, 1.5);
  let hp = inputTexel() * 0.5 * offset;
  let s1 = sampleColor(clamp(uv + vec2<f32>(-hp.x * 2.0, 0.0), vec2<f32>(0.0), vec2<f32>(1.0)));
  let s2 = sampleColor(clamp(uv + vec2<f32>(hp.x * 2.0, 0.0), vec2<f32>(0.0), vec2<f32>(1.0)));
  let s3 = sampleColor(clamp(uv + vec2<f32>(0.0, -hp.y * 2.0), vec2<f32>(0.0), vec2<f32>(1.0)));
  let s4 = sampleColor(clamp(uv + vec2<f32>(0.0, hp.y * 2.0), vec2<f32>(0.0), vec2<f32>(1.0)));
  let d1 = sampleColor(clamp(uv + vec2<f32>(-hp.x, hp.y), vec2<f32>(0.0), vec2<f32>(1.0))) * 2.0;
  let d2 = sampleColor(clamp(uv + vec2<f32>(hp.x, hp.y), vec2<f32>(0.0), vec2<f32>(1.0))) * 2.0;
  let d3 = sampleColor(clamp(uv + vec2<f32>(-hp.x, -hp.y), vec2<f32>(0.0), vec2<f32>(1.0))) * 2.0;
  let d4 = sampleColor(clamp(uv + vec2<f32>(hp.x, -hp.y), vec2<f32>(0.0), vec2<f32>(1.0))) * 2.0;
  return (s1 + s2 + s3 + s4 + d1 + d2 + d3 + d4) / 12.0;
}
`,
  gl: /* glsl */ `
vec4 effect(vec2 uv) {
  float offset = clamp(uBlend.y * 0.32, 0.5, 1.5);
  vec2 hp = inputTexel() * 0.5 * offset;
  vec4 s1 = sampleColor(clamp(uv + vec2(-hp.x * 2.0, 0.0), vec2(0.0), vec2(1.0)));
  vec4 s2 = sampleColor(clamp(uv + vec2(hp.x * 2.0, 0.0), vec2(0.0), vec2(1.0)));
  vec4 s3 = sampleColor(clamp(uv + vec2(0.0, -hp.y * 2.0), vec2(0.0), vec2(1.0)));
  vec4 s4 = sampleColor(clamp(uv + vec2(0.0, hp.y * 2.0), vec2(0.0), vec2(1.0)));
  vec4 d1 = sampleColor(clamp(uv + vec2(-hp.x, hp.y), vec2(0.0), vec2(1.0))) * 2.0;
  vec4 d2 = sampleColor(clamp(uv + vec2(hp.x, hp.y), vec2(0.0), vec2(1.0))) * 2.0;
  vec4 d3 = sampleColor(clamp(uv + vec2(-hp.x, -hp.y), vec2(0.0), vec2(1.0))) * 2.0;
  vec4 d4 = sampleColor(clamp(uv + vec2(hp.x, -hp.y), vec2(0.0), vec2(1.0))) * 2.0;
  return (s1 + s2 + s3 + s4 + d1 + d2 + d3 + d4) / 12.0;
}
`,
};

const KAWASE_UP_MERGE: EffectFragment = {
  gpu: /* wgsl */ `
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let raw = sampleColor2(uv);
  let blurAmt = fx.uBlend.y;
  if (blurAmt <= 0.01) {
    return raw;
  }
  let offset = clamp(blurAmt * 0.32, 0.5, 1.5);
  let hp = inputTexel() * 0.5 * offset;
  let s1 = sampleColor(clamp(uv + vec2<f32>(-hp.x * 2.0, 0.0), vec2<f32>(0.0), vec2<f32>(1.0)));
  let s2 = sampleColor(clamp(uv + vec2<f32>(hp.x * 2.0, 0.0), vec2<f32>(0.0), vec2<f32>(1.0)));
  let s3 = sampleColor(clamp(uv + vec2<f32>(0.0, -hp.y * 2.0), vec2<f32>(0.0), vec2<f32>(1.0)));
  let s4 = sampleColor(clamp(uv + vec2<f32>(0.0, hp.y * 2.0), vec2<f32>(0.0), vec2<f32>(1.0)));
  let d1 = sampleColor(clamp(uv + vec2<f32>(-hp.x, hp.y), vec2<f32>(0.0), vec2<f32>(1.0))) * 2.0;
  let d2 = sampleColor(clamp(uv + vec2<f32>(hp.x, hp.y), vec2<f32>(0.0), vec2<f32>(1.0))) * 2.0;
  let d3 = sampleColor(clamp(uv + vec2<f32>(-hp.x, -hp.y), vec2<f32>(0.0), vec2<f32>(1.0))) * 2.0;
  let d4 = sampleColor(clamp(uv + vec2<f32>(hp.x, -hp.y), vec2<f32>(0.0), vec2<f32>(1.0))) * 2.0;
  let up = (s1 + s2 + s3 + s4 + d1 + d2 + d3 + d4) / 12.0;
  let blended = mix(raw, up, clamp(blurAmt, 0.0, 1.0));
  let dLen = length(blended.rg);
  let dir = select(raw.rg, blended.rg / max(dLen, 1e-4), dLen > 1e-3);
  return vec4<f32>(dir.x, dir.y, blended.b, blended.a);
}
`,
  gl: /* glsl */ `
vec4 effect(vec2 uv) {
  vec4 raw = sampleColor2(uv);
  float blurAmt = uBlend.y;
  if (blurAmt <= 0.01) {
    return raw;
  }
  float offset = clamp(blurAmt * 0.32, 0.5, 1.5);
  vec2 hp = inputTexel() * 0.5 * offset;
  vec4 s1 = sampleColor(clamp(uv + vec2(-hp.x * 2.0, 0.0), vec2(0.0), vec2(1.0)));
  vec4 s2 = sampleColor(clamp(uv + vec2(hp.x * 2.0, 0.0), vec2(0.0), vec2(1.0)));
  vec4 s3 = sampleColor(clamp(uv + vec2(0.0, -hp.y * 2.0), vec2(0.0), vec2(1.0)));
  vec4 s4 = sampleColor(clamp(uv + vec2(0.0, hp.y * 2.0), vec2(0.0), vec2(1.0)));
  vec4 d1 = sampleColor(clamp(uv + vec2(-hp.x, hp.y), vec2(0.0), vec2(1.0))) * 2.0;
  vec4 d2 = sampleColor(clamp(uv + vec2(hp.x, hp.y), vec2(0.0), vec2(1.0))) * 2.0;
  vec4 d3 = sampleColor(clamp(uv + vec2(-hp.x, -hp.y), vec2(0.0), vec2(1.0))) * 2.0;
  vec4 d4 = sampleColor(clamp(uv + vec2(hp.x, -hp.y), vec2(0.0), vec2(1.0))) * 2.0;
  vec4 up = (s1 + s2 + s3 + s4 + d1 + d2 + d3 + d4) / 12.0;
  vec4 blended = mix(raw, up, clamp(blurAmt, 0.0, 1.0));
  float dLen = length(blended.rg);
  vec2 dir = dLen > 1e-3 ? blended.rg / max(dLen, 1e-4) : raw.rg;
  return vec4(dir.x, dir.y, blended.b, blended.a);
}
`,
};

const STROKES: EffectFragment = {
  gpu: /* wgsl */ `
fn hash21(p: vec2<f32>) -> f32 {
  var p3 = fract(vec3<f32>(p.x, p.y, p.x) * vec3<f32>(0.1031, 0.1030, 0.0973));
  p3 += vec3<f32>(dot(p3, p3.yxz + vec3<f32>(33.33)));
  return fract((p3.x + p3.y) * p3.z);
}

fn hash22(p: vec2<f32>) -> vec2<f32> {
  return vec2<f32>(hash21(p), hash21(p + vec2<f32>(127.1, 311.7)));
}

fn vnoise(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = mix(hash21(i), hash21(i + vec2<f32>(1.0, 0.0)), u.x);
  let b = mix(hash21(i + vec2<f32>(0.0, 1.0)), hash21(i + vec2<f32>(1.0, 1.0)), u.x);
  return mix(a, b, u.y);
}

fn perceptualRgb(raw: vec3<f32>) -> vec3<f32> {
  let pos = max(raw, vec3<f32>(0.0));
  return sqrt(pos / (vec3<f32>(1.0) + pos * 0.45));
}

fn colourDist(a: vec3<f32>, b: vec3<f32>) -> f32 {
  let d = (a - b) * vec3<f32>(0.62, 0.82, 0.46);
  return length(d);
}

fn colourLuma(c: vec3<f32>) -> f32 {
  return dot(c, vec3<f32>(0.299, 0.587, 0.114));
}

struct StrokeHit {
  color: vec3<f32>,
  alpha: f32,
  hash: f32,
}

fn evalStrokeGrid(
  cssPx: vec2<f32>,
  texel: vec2<f32>,
  pixelRatio: f32,
  cellPx: f32,
  salt: vec2<f32>,
  mode: f32,
  paintIn: f32,
  focus: f32,
  strokeMin: f32,
  strokeMax: f32,
  detailOnly: bool,
  radius: i32
) -> StrokeHit {
  let isInit = mode < 0.5;
  let isPaintIn = mode > 0.5 && mode < 1.5;
  let baseRate = fx.uRefresh.x;
  let deltaLo = fx.uRefresh.y;
  let detailMix = fx.uRefresh.z;
  let soft = fx.uRefresh.w;
  let lenScale = fx.uStroke.x;
  let regionBend = fx.uStroke.y;
  let laziness = fx.uStroke.z;
  let colourTol = fx.uStroke.w;

  let shift = (hash22(salt * 0.37) - vec2<f32>(0.5)) * cellPx;
  let shifted = cssPx + shift;
  let baseCell = floor(shifted / cellPx);

  var bestCol = vec3<f32>(0.0);
  var bestAlpha = 0.0;
  var bestHash = 0.5;
  var bestOrder = -1e6;

  for (var oy = -radius; oy <= radius; oy++) {
    for (var ox = -radius; ox <= radius; ox++) {
      let id = baseCell + vec2<f32>(f32(ox), f32(oy));
      let h2 = hash21(id + salt * 1.73 + vec2<f32>(13.7, 29.3));
      if (detailOnly && h2 > detailMix) {
        continue;
      }

      let rnd = hash22(id + salt);
      let seedPx = (id + 0.14 + rnd * 0.72) * cellPx - shift;
      let delta = cssPx - seedPx;
      let seedUv = clamp(seedPx * pixelRatio * texel, vec2<f32>(0.0), vec2<f32>(1.0));

      // Single half-res guide fetch supplies flow tangent (RG), high-pass detail (B), and canvas ΔE (A).
      let guide = sampleColor2(seedUv);
      let seedDiff = guide.a;

      var paintStrength = 1.0;
      if (!isInit) {
        if (isPaintIn) {
          let needsPaint = smoothstep(deltaLo * 0.55, deltaLo * 1.65, seedDiff);
          if (needsPaint <= 0.01) {
            continue;
          }
          let stage = clamp(paintIn, 0.0, 1.0);
          let sweep = vnoise(seedUv * vec2<f32>(3.0, 2.0) + vec2<f32>(1.7, 4.3));
          let waveMask = smoothstep(sweep * 0.55 - 0.12, sweep * 0.55 + 0.30, stage);
          let finishBoost = smoothstep(0.76, 0.98, stage) * 0.55;
          let cov = clamp(((0.08 + stage * 0.24) * waveMask + finishBoost) * needsPaint, 0.0, 0.96);
          if (h2 > cov) {
            continue;
          }
          paintStrength = mix(0.75, 0.96, stage);
        } else {
          let demand = smoothstep(deltaLo, deltaLo * 2.6, seedDiff);
          let strong = smoothstep(deltaLo * 2.0, deltaLo * 4.2, seedDiff);
          let cov = clamp(baseRate + demand * 0.65 + strong * 0.28, 0.0, 0.98);
          if (h2 > cov) {
            continue;
          }
          paintStrength = mix(0.48, 0.95, max(demand, strong));
        }
      }

      let seedDepth = linearDepth(sampleDepth(seedUv));
      if (detailOnly) {
        let nearFocus = 1.0 - smoothstep(3.5, 15.0, abs(seedDepth - focus));
        let fgKeep = clamp((nearFocus * 0.90 + 0.10) * detailMix, 0.0, 1.0);
        if (h2 > fgKeep) {
          continue;
        }
      }

      let depthPriority = 1.0 / (1.0 + seedDepth * 0.14);
      if (depthPriority * 2.4 + h2 * 0.65 + 0.25 <= bestOrder) {
        continue;
      }

      let rawDir = guide.rg;
      let dirLen = length(rawDir);
      let dir0 = select(vec2<f32>(1.0, 0.0), rawDir / max(dirLen, 1e-4), dirLen > 1e-3);
      let detail = guide.b;

      let distFactor = smoothstep(2.0, 22.0, abs(seedDepth - focus));
      let lowDetail = (1.0 - detail) * mix(0.55, 1.0, distFactor);
      let baseWidthPx = mix(strokeMin * 0.44, strokeMax * 0.54, lowDetail);
      let baseLenPx = mix(strokeMin * 1.45, strokeMax * 1.85, lowDetail) * lenScale;

      // Unified organic curved tapered brushstroke marched as a colour-hugging streamline polyline.
      let h3 = hash21(id + salt * 2.19 + vec2<f32>(47.1, 7.9));
      let halfLen = baseLenPx * (0.64 + rnd.x * 0.44);
      let halfWid = baseWidthPx * (0.38 + rnd.y * 0.18);
      var squareness = 1.42;
      let bristleFreq = 16.0;
      if (halfLen < halfWid * 1.35) {
        squareness = 1.55;
      }

      let maxR = halfLen + halfWid * 1.4;
      if (dot(delta, delta) > maxR * maxR) {
        continue;
      }

      let jitter = (rnd.y - 0.5) * 0.22;
      let cj = cos(jitter);
      let sj = sin(jitter);
      let t = vec2<f32>(dir0.x * cj - dir0.y * sj, dir0.x * sj + dir0.y * cj);
      let sideSign = select(-1.0, 1.0, dot(delta, t) >= 0.0);

      let seedCol = sampleColor(seedUv).rgb;
      let seedP = perceptualRgb(seedCol);
      let segCount = clamp(i32(round(fx.uBlend.w)), 1, 6);
      let stepLen = halfLen / f32(segCount);
      let lenNorm = clamp((halfLen * 2.0 - strokeMin) / max(strokeMax * 1.8 - strokeMin, 4.0), 0.0, 1.0);
      let steerAng = clamp(0.28 + regionBend * 0.042, 0.28, 0.78);
      let cs = cos(steerAng);
      let ss = sin(steerAng);

      var curPos = seedPx;
      var curDir = t * sideSign;
      var reach = 0.0;
      var bestDSq = 1e12;
      var bestArc = 0.0;
      var bestSignedSide = 1.0;

      for (var k = 0; k < 6; k++) {
        if (k >= segCount) {
          break;
        }
        let curUv = clamp(curPos * pixelRatio * texel, vec2<f32>(0.0), vec2<f32>(1.0));
        let gDirRaw = sampleColor2(curUv).rg;
        let gLen = length(gDirRaw);
        var localFlow = select(curDir, gDirRaw / max(gLen, 1e-4), gLen > 1e-3);
        if (dot(localFlow, curDir) < 0.0) {
          localFlow = -localFlow;
        }
        var nextDir = normalize(mix(curDir, localFlow, 0.55));
        let frac = f32(k + 1) / f32(segCount);
        let tolLo = colourTol * (1.0 + laziness * lenNorm * (0.55 + 1.45 * frac));
        let tolHi = tolLo * 2.15;

        let cand0 = curPos + nextDir * stepLen;
        let uv0 = clamp(cand0 * pixelRatio * texel, vec2<f32>(0.0), vec2<f32>(1.0));
        let d0 = linearDepth(sampleDepth(uv0));
        let fg0 = max(0.0, seedDepth - d0 - (0.8 + d0 * 0.08));
        var bestErr = colourDist(perceptualRgb(sampleColor(uv0).rgb), seedP) + fg0 * 0.35;
        var chosenDir = nextDir;

        if (regionBend > 0.01 && bestErr > tolLo) {
          let dirL = vec2<f32>(nextDir.x * cs - nextDir.y * ss, nextDir.x * ss + nextDir.y * cs);
          let uvL = clamp((curPos + dirL * stepLen) * pixelRatio * texel, vec2<f32>(0.0), vec2<f32>(1.0));
          let dL = linearDepth(sampleDepth(uvL));
          let fgL = max(0.0, seedDepth - dL - (0.8 + dL * 0.08));
          let errL = colourDist(perceptualRgb(sampleColor(uvL).rgb), seedP) + fgL * 0.35;
          if (errL < bestErr) {
            bestErr = errL;
            chosenDir = dirL;
          }

          let dirR = vec2<f32>(nextDir.x * cs + nextDir.y * ss, -nextDir.x * ss + nextDir.y * cs);
          let uvR = clamp((curPos + dirR * stepLen) * pixelRatio * texel, vec2<f32>(0.0), vec2<f32>(1.0));
          let dR = linearDepth(sampleDepth(uvR));
          let fgR = max(0.0, seedDepth - dR - (0.8 + dR * 0.08));
          let errR = colourDist(perceptualRgb(sampleColor(uvR).rgb), seedP) + fgR * 0.35;
          if (errR < bestErr) {
            bestErr = errR;
            chosenDir = dirR;
          }
        }

        var segLen = stepLen;
        var stopHere = false;
        if (bestErr > tolHi) {
          if (bestErr < tolHi * 1.45) {
            segLen = stepLen * 0.45;
            stopHere = true;
          } else {
            break;
          }
        }

        let nextPos = curPos + chosenDir * segLen;
        let ab = nextPos - curPos;
        let proj = clamp(dot(cssPx - curPos, ab) / max(segLen * segLen, 1.0), 0.0, 1.0);
        let closest = curPos + ab * proj;
        let diffV = cssPx - closest;
        let dSq = dot(diffV, diffV);
        if (dSq < bestDSq) {
          bestDSq = dSq;
          bestArc = reach + proj * segLen;
          let segN = vec2<f32>(-ab.y, ab.x) / max(segLen, 1e-4);
          bestSignedSide = select(-1.0, 1.0, dot(diffV, segN) >= 0.0);
        }
        reach += segLen;
        curPos = nextPos;
        curDir = chosenDir;
        if (stopHere) {
          break;
        }
      }

      if (reach < strokeMin * 0.45) {
        reach = strokeMin * 0.45;
        bestDSq = dot(delta, delta);
        bestArc = 0.0;
      }

      // Shrink stroke width proportionally when constrained so short strokes stay graceful instead of blocky.
      let fitRatio = clamp(reach / max(halfLen, 1.0), 0.18, 1.0);
      let actualHalfWid = max(strokeMin * 0.40, halfWid * mix(0.34, 1.0, sqrt(fitRatio)));
      let ax = clamp(bestArc / max(reach, 1.5), 0.0, 1.25);
      let across = (sqrt(bestDSq) / max(actualHalfWid, 1.0)) * bestSignedSide;
      if (ax > 1.18 || abs(across) > 1.35) {
        continue;
      }

      let u = 0.5 + 0.5 * sideSign * ax;
      let taper = clamp(1.0 - 0.46 * ax * ax + sin(ax * 5.2 + h3 * 19.0) * 0.08, 0.28, 1.12);
      let ay = abs(across) / taper;
      let shape = pow(pow(ax, squareness) + pow(ay, squareness), 2.0 / squareness);

      let paintLoad = 1.0 - smoothstep(0.48, 1.04, u) * 0.54;
      let bPhase = across * bristleFreq + h2 * 37.0 + sin(ax * 4.2 + h3 * 9.0) * 0.7;
      let bristle = sin(bPhase) * 0.5 + sin(bPhase * 2.17 + 1.4) * 0.28;
      let dryThresh = (0.62 - soft * 0.30) * paintLoad * (1.0 - 0.16 * ax * ax) + bristle * (0.14 + (1.0 - paintLoad) * 0.26 + soft * 0.08);
      let dryEdge = 1.0 - smoothstep(dryThresh, 1.02 + soft * 0.22 + bristle * 0.12, shape);
      if (dryEdge <= 0.02) {
        continue;
      }

      // Flank foreground guard at pixel so broad strokes never bleed over closer characters.
      let pxUv = clamp(cssPx * pixelRatio * texel, vec2<f32>(0.0), vec2<f32>(1.0));
      let pxDepth = linearDepth(sampleDepth(pxUv));
      let fgGap = seedDepth - pxDepth;
      let fgGuard = 1.0 - smoothstep(0.8 + pxDepth * 0.08, 2.2 + pxDepth * 0.18, fgGap);
      if (fgGuard <= 0.03) {
        continue;
      }

      let alpha = dryEdge * fgGuard * paintStrength * (0.48 + 0.52 * paintLoad);
      let order = depthPriority * 2.4 + h2 * 0.65 + alpha * 0.25;
      if (order > bestOrder) {
        bestOrder = order;
        bestCol = seedCol;
        bestAlpha = alpha;
        bestHash = h3;
      }
    }
  }

  var out: StrokeHit;
  out.color = bestCol;
  out.alpha = bestAlpha;
  out.hash = bestHash;
  return out;
}

fn applyBrokenColor(col: vec3<f32>, h: f32, colorBreak: f32) -> vec3<f32> {
  let luma = dot(col, vec3<f32>(0.2126, 0.7152, 0.0722));
  let hdrKeep = smoothstep(3.5, 9.0, luma);
  let tempShift = (h - 0.5) * 0.24 * colorBreak * (1.0 - hdrKeep);
  let valShift = (fract(h * 13.7) - 0.5) * 0.14 * colorBreak * (1.0 - hdrKeep);
  return col * vec3<f32>(1.0 + tempShift + valShift, 1.0 + tempShift * 0.22 + valShift, 1.0 - tempShift * 1.15 + valShift);
}

fn effect(uv: vec2<f32>) -> vec4<f32> {
  let texel = viewTexel();
  let pixelRatio = fx.uGrade.w;
  let focus = fx.uTone.y;
  let strokeMin = fx.uPaint.y;
  let colorBreak = fx.uStyle.x;
  let frameIndex = fx.uStyle.y;
  let strokeMax = max(strokeMin + 1.0, fx.uStyle.z);
  let paintIn = fx.uStyle.w;
  let detailMix = fx.uRefresh.z;

  let cssPx = uv / texel / pixelRatio;
  let isInit = frameIndex < 0.5;
  let isPaintIn = !isInit && paintIn < 0.999;
  let mode = select(select(2.0, 1.0, isPaintIn), 0.0, isInit);
  let fSalt = select(vec2<f32>(fract(frameIndex * 0.1731) * 97.3, fract(frameIndex * 0.3197) * 83.1), vec2<f32>(0.0), isInit);

  var outRgb = vec3<f32>(0.0);
  var outAlpha = 0.0;
  let broadGrid = mix(strokeMin, strokeMax, 0.65);

  let broad = evalStrokeGrid(cssPx, texel, pixelRatio, broadGrid, fSalt + vec2<f32>(11.3, 27.9), mode, paintIn, focus, strokeMin, strokeMax, false, 2);
  if (broad.alpha > 0.015) {
    outRgb = applyBrokenColor(broad.color, broad.hash, colorBreak);
    outAlpha = broad.alpha;
  }
  if (detailMix > 0.005 && (isInit || !isPaintIn || paintIn > 0.35)) {
    let detail = evalStrokeGrid(cssPx, texel, pixelRatio, strokeMin * 1.15, fSalt + vec2<f32>(73.1, 41.7), mode, paintIn, focus, strokeMin, strokeMax, true, 1);
    if (detail.alpha > 0.015) {
      let c2 = applyBrokenColor(detail.color, detail.hash, colorBreak);
      let dA = detail.alpha * select(1.0, 0.92, isInit);
      outRgb = select(mix(outRgb, c2, dA), c2, outAlpha <= 0.015);
      outAlpha = outAlpha + dA * (1.0 - outAlpha);
    }
  }

  return vec4<f32>(outRgb, outAlpha);
}
`,
  gl: /* glsl */ `
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.x, p.y, p.x) * vec3(0.1031, 0.1030, 0.0973));
  p3 += vec3(dot(p3, p3.yxz + vec3(33.33)));
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
  return vec2(hash21(p), hash21(p + vec2(127.1, 311.7)));
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x);
  float b = mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x);
  return mix(a, b, u.y);
}

vec3 perceptualRgb(vec3 raw) {
  vec3 pos = max(raw, vec3(0.0));
  return sqrt(pos / (vec3(1.0) + pos * 0.45));
}

float colourDist(vec3 a, vec3 b) {
  vec3 d = (a - b) * vec3(0.62, 0.82, 0.46);
  return length(d);
}

float colourLuma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

struct StrokeHit {
  vec3 color;
  float alpha;
  float hash;
};

StrokeHit evalStrokeGrid(
  vec2 cssPx,
  vec2 texel,
  float pixelRatio,
  float cellPx,
  vec2 salt,
  float mode,
  float paintIn,
  float focus,
  float strokeMin,
  float strokeMax,
  bool detailOnly,
  int radius
) {
  bool isInit = mode < 0.5;
  bool isPaintIn = mode > 0.5 && mode < 1.5;
  float baseRate = uRefresh.x;
  float deltaLo = uRefresh.y;
  float detailMix = uRefresh.z;
  float soft = uRefresh.w;
  float lenScale = uStroke.x;
  float regionBend = uStroke.y;
  float laziness = uStroke.z;
  float colourTol = uStroke.w;

  vec2 shift = (hash22(salt * 0.37) - vec2(0.5)) * cellPx;
  vec2 shifted = cssPx + shift;
  vec2 baseCell = floor(shifted / cellPx);

  vec3 bestCol = vec3(0.0);
  float bestAlpha = 0.0;
  float bestHash = 0.5;
  float bestOrder = -1e6;

  for (int oy = -2; oy <= 2; oy++) {
    if (oy < -radius || oy > radius) continue;
    for (int ox = -2; ox <= 2; ox++) {
      if (ox < -radius || ox > radius) continue;
      vec2 id = baseCell + vec2(float(ox), float(oy));
      float h2 = hash21(id + salt * 1.73 + vec2(13.7, 29.3));
      if (detailOnly && h2 > detailMix) {
        continue;
      }

      vec2 rnd = hash22(id + salt);
      vec2 seedPx = (id + 0.14 + rnd * 0.72) * cellPx - shift;
      vec2 delta = cssPx - seedPx;
      vec2 seedUv = clamp(seedPx * pixelRatio * texel, vec2(0.0), vec2(1.0));

      vec4 guide = sampleColor2(seedUv);
      float seedDiff = guide.a;

      float paintStrength = 1.0;
      if (!isInit) {
        if (isPaintIn) {
          float needsPaint = smoothstep(deltaLo * 0.55, deltaLo * 1.65, seedDiff);
          if (needsPaint <= 0.01) {
            continue;
          }
          float stage = clamp(paintIn, 0.0, 1.0);
          float sweep = vnoise(seedUv * vec2(3.0, 2.0) + vec2(1.7, 4.3));
          float waveMask = smoothstep(sweep * 0.55 - 0.12, sweep * 0.55 + 0.30, stage);
          float finishBoost = smoothstep(0.76, 0.98, stage) * 0.55;
          float cov = clamp(((0.08 + stage * 0.24) * waveMask + finishBoost) * needsPaint, 0.0, 0.96);
          if (h2 > cov) {
            continue;
          }
          paintStrength = mix(0.75, 0.96, stage);
        } else {
          float demand = smoothstep(deltaLo, deltaLo * 2.6, seedDiff);
          float strong = smoothstep(deltaLo * 2.0, deltaLo * 4.2, seedDiff);
          float cov = clamp(baseRate + demand * 0.65 + strong * 0.28, 0.0, 0.98);
          if (h2 > cov) {
            continue;
          }
          paintStrength = mix(0.48, 0.95, max(demand, strong));
        }
      }

      float seedDepth = linearDepth(sampleDepth(seedUv));
      if (detailOnly) {
        float nearFocus = 1.0 - smoothstep(3.5, 15.0, abs(seedDepth - focus));
        float fgKeep = clamp((nearFocus * 0.90 + 0.10) * detailMix, 0.0, 1.0);
        if (h2 > fgKeep) {
          continue;
        }
      }

      float depthPriority = 1.0 / (1.0 + seedDepth * 0.14);
      if (depthPriority * 2.4 + h2 * 0.65 + 0.25 <= bestOrder) {
        continue;
      }

      vec2 rawDir = guide.rg;
      float dirLen = length(rawDir);
      vec2 dir0 = dirLen > 1e-3 ? rawDir / max(dirLen, 1e-4) : vec2(1.0, 0.0);
      float detail = guide.b;

      float distFactor = smoothstep(2.0, 22.0, abs(seedDepth - focus));
      float lowDetail = (1.0 - detail) * mix(0.55, 1.0, distFactor);
      float baseWidthPx = mix(strokeMin * 0.44, strokeMax * 0.54, lowDetail);
      float baseLenPx = mix(strokeMin * 1.45, strokeMax * 1.85, lowDetail) * lenScale;

      float h3 = hash21(id + salt * 2.19 + vec2(47.1, 7.9));
      float halfLen = baseLenPx * (0.64 + rnd.x * 0.44);
      float halfWid = baseWidthPx * (0.38 + rnd.y * 0.18);
      float squareness = 1.42;
      float bristleFreq = 16.0;
      if (halfLen < halfWid * 1.35) {
        squareness = 1.55;
      }

      float maxR = halfLen + halfWid * 1.4;
      if (dot(delta, delta) > maxR * maxR) {
        continue;
      }

      float jitter = (rnd.y - 0.5) * 0.22;
      float cj = cos(jitter);
      float sj = sin(jitter);
      vec2 t = vec2(dir0.x * cj - dir0.y * sj, dir0.x * sj + dir0.y * cj);
      float sideSign = dot(delta, t) >= 0.0 ? 1.0 : -1.0;

      vec3 seedCol = sampleColor(seedUv).rgb;
      vec3 seedP = perceptualRgb(seedCol);
      int segCount = clamp(int(floor(uBlend.w + 0.5)), 1, 6);
      float stepLen = halfLen / float(segCount);
      float lenNorm = clamp((halfLen * 2.0 - strokeMin) / max(strokeMax * 1.8 - strokeMin, 4.0), 0.0, 1.0);
      float steerAng = clamp(0.28 + regionBend * 0.042, 0.28, 0.78);
      float cs = cos(steerAng);
      float ss = sin(steerAng);

      vec2 curPos = seedPx;
      vec2 curDir = t * sideSign;
      float reach = 0.0;
      float bestDSq = 1e12;
      float bestArc = 0.0;
      float bestSignedSide = 1.0;

      for (int k = 0; k < 6; k++) {
        if (k >= segCount) {
          break;
        }
        vec2 curUv = clamp(curPos * pixelRatio * texel, vec2(0.0), vec2(1.0));
        vec2 gDirRaw = sampleColor2(curUv).rg;
        float gLen = length(gDirRaw);
        vec2 localFlow = gLen > 1e-3 ? gDirRaw / max(gLen, 1e-4) : curDir;
        if (dot(localFlow, curDir) < 0.0) {
          localFlow = -localFlow;
        }
        vec2 nextDir = normalize(mix(curDir, localFlow, 0.55));
        float frac = float(k + 1) / float(segCount);
        float tolLo = colourTol * (1.0 + laziness * lenNorm * (0.55 + 1.45 * frac));
        float tolHi = tolLo * 2.15;

        vec2 cand0 = curPos + nextDir * stepLen;
        vec2 uv0 = clamp(cand0 * pixelRatio * texel, vec2(0.0), vec2(1.0));
        float d0 = linearDepth(sampleDepth(uv0));
        float fg0 = max(0.0, seedDepth - d0 - (0.8 + d0 * 0.08));
        float bestErr = colourDist(perceptualRgb(sampleColor(uv0).rgb), seedP) + fg0 * 0.35;
        vec2 chosenDir = nextDir;

        if (regionBend > 0.01 && bestErr > tolLo) {
          vec2 dirL = vec2(nextDir.x * cs - nextDir.y * ss, nextDir.x * ss + nextDir.y * cs);
          vec2 uvL = clamp((curPos + dirL * stepLen) * pixelRatio * texel, vec2(0.0), vec2(1.0));
          float dL = linearDepth(sampleDepth(uvL));
          float fgL = max(0.0, seedDepth - dL - (0.8 + dL * 0.08));
          float errL = colourDist(perceptualRgb(sampleColor(uvL).rgb), seedP) + fgL * 0.35;
          if (errL < bestErr) {
            bestErr = errL;
            chosenDir = dirL;
          }

          vec2 dirR = vec2(nextDir.x * cs + nextDir.y * ss, -nextDir.x * ss + nextDir.y * cs);
          vec2 uvR = clamp((curPos + dirR * stepLen) * pixelRatio * texel, vec2(0.0), vec2(1.0));
          float dR = linearDepth(sampleDepth(uvR));
          float fgR = max(0.0, seedDepth - dR - (0.8 + dR * 0.08));
          float errR = colourDist(perceptualRgb(sampleColor(uvR).rgb), seedP) + fgR * 0.35;
          if (errR < bestErr) {
            bestErr = errR;
            chosenDir = dirR;
          }
        }

        float segLen = stepLen;
        bool stopHere = false;
        if (bestErr > tolHi) {
          if (bestErr < tolHi * 1.45) {
            segLen = stepLen * 0.45;
            stopHere = true;
          } else {
            break;
          }
        }

        vec2 nextPos = curPos + chosenDir * segLen;
        vec2 ab = nextPos - curPos;
        float proj = clamp(dot(cssPx - curPos, ab) / max(segLen * segLen, 1.0), 0.0, 1.0);
        vec2 closest = curPos + ab * proj;
        vec2 diffV = cssPx - closest;
        float dSq = dot(diffV, diffV);
        if (dSq < bestDSq) {
          bestDSq = dSq;
          bestArc = reach + proj * segLen;
          vec2 segN = vec2(-ab.y, ab.x) / max(segLen, 1e-4);
          bestSignedSide = dot(diffV, segN) >= 0.0 ? 1.0 : -1.0;
        }
        reach += segLen;
        curPos = nextPos;
        curDir = chosenDir;
        if (stopHere) {
          break;
        }
      }

      if (reach < strokeMin * 0.45) {
        reach = strokeMin * 0.45;
        bestDSq = dot(delta, delta);
        bestArc = 0.0;
      }

      float fitRatio = clamp(reach / max(halfLen, 1.0), 0.18, 1.0);
      float actualHalfWid = max(strokeMin * 0.40, halfWid * mix(0.34, 1.0, sqrt(fitRatio)));
      float ax = clamp(bestArc / max(reach, 1.5), 0.0, 1.25);
      float across = (sqrt(bestDSq) / max(actualHalfWid, 1.0)) * bestSignedSide;
      if (ax > 1.18 || abs(across) > 1.35) {
        continue;
      }

      float u = 0.5 + 0.5 * sideSign * ax;
      float taper = clamp(1.0 - 0.46 * ax * ax + sin(ax * 5.2 + h3 * 19.0) * 0.08, 0.28, 1.12);
      float ay = abs(across) / taper;
      float shape = pow(pow(ax, squareness) + pow(ay, squareness), 2.0 / squareness);

      float paintLoad = 1.0 - smoothstep(0.48, 1.04, u) * 0.54;
      float bPhase = across * bristleFreq + h2 * 37.0 + sin(ax * 4.2 + h3 * 9.0) * 0.7;
      float bristle = sin(bPhase) * 0.5 + sin(bPhase * 2.17 + 1.4) * 0.28;
      float dryThresh = (0.62 - soft * 0.30) * paintLoad * (1.0 - 0.16 * ax * ax) + bristle * (0.14 + (1.0 - paintLoad) * 0.26 + soft * 0.08);
      float dryEdge = 1.0 - smoothstep(dryThresh, 1.02 + soft * 0.22 + bristle * 0.12, shape);
      if (dryEdge <= 0.02) {
        continue;
      }

      vec2 pxUv = clamp(cssPx * pixelRatio * texel, vec2(0.0), vec2(1.0));
      float pxDepth = linearDepth(sampleDepth(pxUv));
      float fgGap = seedDepth - pxDepth;
      float fgGuard = 1.0 - smoothstep(0.8 + pxDepth * 0.08, 2.2 + pxDepth * 0.18, fgGap);
      if (fgGuard <= 0.03) {
        continue;
      }

      float alpha = dryEdge * fgGuard * paintStrength * (0.48 + 0.52 * paintLoad);
      float order = depthPriority * 2.4 + h2 * 0.65 + alpha * 0.25;
      if (order > bestOrder) {
        bestOrder = order;
        bestCol = seedCol;
        bestAlpha = alpha;
        bestHash = h3;
      }
    }
  }

  StrokeHit res;
  res.color = bestCol;
  res.alpha = bestAlpha;
  res.hash = bestHash;
  return res;
}

vec3 applyBrokenColor(vec3 col, float h, float colorBreak) {
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float hdrKeep = smoothstep(3.5, 9.0, luma);
  float tempShift = (h - 0.5) * 0.24 * colorBreak * (1.0 - hdrKeep);
  float valShift = (fract(h * 13.7) - 0.5) * 0.14 * colorBreak * (1.0 - hdrKeep);
  return col * vec3(1.0 + tempShift + valShift, 1.0 + tempShift * 0.22 + valShift, 1.0 - tempShift * 1.15 + valShift);
}

vec4 effect(vec2 uv) {
  vec2 texel = viewTexel();
  float pixelRatio = uGrade.w;
  float focus = uTone.y;
  float strokeMin = uPaint.y;
  float colorBreak = uStyle.x;
  float frameIndex = uStyle.y;
  float strokeMax = max(strokeMin + 1.0, uStyle.z);
  float paintIn = uStyle.w;
  float detailMix = uRefresh.z;

  vec2 cssPx = uv / texel / pixelRatio;
  bool isInit = frameIndex < 0.5;
  bool isPaintIn = !isInit && paintIn < 0.999;
  float mode = isInit ? 0.0 : (isPaintIn ? 1.0 : 2.0);
  vec2 fSalt = isInit ? vec2(0.0) : vec2(fract(frameIndex * 0.1731) * 97.3, fract(frameIndex * 0.3197) * 83.1);

  vec3 outRgb = vec3(0.0);
  float outAlpha = 0.0;
  float broadGrid = mix(strokeMin, strokeMax, 0.65);

  StrokeHit broad = evalStrokeGrid(cssPx, texel, pixelRatio, broadGrid, fSalt + vec2(11.3, 27.9), mode, paintIn, focus, strokeMin, strokeMax, false, 2);
  if (broad.alpha > 0.015) {
    outRgb = applyBrokenColor(broad.color, broad.hash, colorBreak);
    outAlpha = broad.alpha;
  }
  if (detailMix > 0.005 && (isInit || !isPaintIn || paintIn > 0.35)) {
    StrokeHit detail = evalStrokeGrid(cssPx, texel, pixelRatio, strokeMin * 1.15, fSalt + vec2(73.1, 41.7), mode, paintIn, focus, strokeMin, strokeMax, true, 1);
    if (detail.alpha > 0.015) {
      vec3 c2 = applyBrokenColor(detail.color, detail.hash, colorBreak);
      float dA = detail.alpha * (isInit ? 0.92 : 1.0);
      outRgb = outAlpha <= 0.015 ? c2 : mix(outRgb, c2, dA);
      outAlpha = outAlpha + dA * (1.0 - outAlpha);
    }
  }

  return vec4(outRgb, outAlpha);
}
`,
};

const COMPOSITE: EffectFragment = {
  gpu: /* wgsl */ `
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let stroke = sampleColor(uv);
  let isInit = fx.uStyle.y < 0.5;
  if (isInit) {
    let ground = fx.uGrade.rgb * 0.75 + vec3<f32>(0.014, 0.012, 0.010);
    let blendW = smoothstep(0.0, 0.30, stroke.a);
    let paintRgb = mix(ground, stroke.rgb, blendW);
    let paintH = mix(0.15, 0.26 + stroke.a * 0.74, blendW);
    return vec4<f32>(paintRgb, paintH);
  }
  let prev = sampleColor2(uv);
  if (stroke.a <= 0.015) {
    return prev;
  }
  var pigment = stroke.rgb;
  let wetMix = fx.uBlend.x;
  if (wetMix > 0.005) {
    let stepUv = viewTexel() * fx.uGrade.w * 6.0;
    let pR = sampleColor2(clamp(uv + vec2<f32>(stepUv.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0))).rgb;
    let pL = sampleColor2(clamp(uv - vec2<f32>(stepUv.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0))).rgb;
    let pU = sampleColor2(clamp(uv + vec2<f32>(0.0, stepUv.y), vec2<f32>(0.0), vec2<f32>(1.0))).rgb;
    let pD = sampleColor2(clamp(uv - vec2<f32>(0.0, stepUv.y), vec2<f32>(0.0), vec2<f32>(1.0))).rgb;
    let pickup = (pR + pL + pU + pD) * 0.25;
    pigment = mix(pigment, pickup, wetMix * (1.0 - stroke.a * 0.45));
  }
  let paintRgb = mix(prev.rgb, pigment, stroke.a);
  let paintH = mix(prev.a, 0.24 + stroke.a * 0.76, stroke.a);
  return vec4<f32>(paintRgb, paintH);
}
`,
  gl: /* glsl */ `
vec4 effect(vec2 uv) {
  vec4 stroke = sampleColor(uv);
  bool isInit = uStyle.y < 0.5;
  if (isInit) {
    vec3 ground = uGrade.rgb * 0.75 + vec3(0.014, 0.012, 0.010);
    float blendW = smoothstep(0.0, 0.30, stroke.a);
    vec3 paintRgb = mix(ground, stroke.rgb, blendW);
    float paintH = mix(0.15, 0.26 + stroke.a * 0.74, blendW);
    return vec4(paintRgb, paintH);
  }
  vec4 prev = sampleColor2(uv);
  if (stroke.a <= 0.015) {
    return prev;
  }
  vec3 pigment = stroke.rgb;
  float wetMix = uBlend.x;
  if (wetMix > 0.005) {
    vec2 stepUv = viewTexel() * uGrade.w * 6.0;
    vec3 pR = sampleColor2(clamp(uv + vec2(stepUv.x, 0.0), vec2(0.0), vec2(1.0))).rgb;
    vec3 pL = sampleColor2(clamp(uv - vec2(stepUv.x, 0.0), vec2(0.0), vec2(1.0))).rgb;
    vec3 pU = sampleColor2(clamp(uv + vec2(0.0, stepUv.y), vec2(0.0), vec2(1.0))).rgb;
    vec3 pD = sampleColor2(clamp(uv - vec2(0.0, stepUv.y), vec2(0.0), vec2(1.0))).rgb;
    vec3 pickup = (pR + pL + pU + pD) * 0.25;
    pigment = mix(pigment, pickup, wetMix * (1.0 - stroke.a * 0.45));
  }
  vec3 paintRgb = mix(prev.rgb, pigment, stroke.a);
  float paintH = mix(prev.a, 0.24 + stroke.a * 0.76, stroke.a);
  return vec4(paintRgb, paintH);
}
`,
};

const FINISH: EffectFragment = {
  gpu: /* wgsl */ `
fn gradeShoulder(light: f32, peak: f32) -> f32 {
  let sdr = mix(light, 0.62 + 0.36 * (1.0 - exp(-(light - 0.62) / 0.36)), step(0.62, light));
  let reserve = max(peak - 0.98, 0.0);
  let excess = max(light - 1.45, 0.0);
  return sdr + reserve * (1.0 - exp(-excess / 4.5));
}

fn effect(uv: vec2<f32>) -> vec4<f32> {
  let luma = vec3<f32>(0.2126, 0.7152, 0.0722);
  let texel = viewTexel();
  let pixelRatio = fx.uGrade.w;
  let peak = fx.uTone.x;
  let brushMix = fx.uPaint.x;
  let satBoost = fx.uPaint.z;
  let impastoAmt = fx.uPaint.w;
  let debugView = fx.uBlend.z;

  if (debugView > 0.5) {
    if (debugView < 1.5) {
      let raw = sampleColor(uv).rgb;
      let lvl = max(dot(raw, luma), 0.0001);
      return vec4<f32>(raw * (gradeShoulder(lvl, peak) / lvl), 1.0);
    }
    if (debugView > 4.5) {
      let h = sampleColor2(uv).a;
      return vec4<f32>(vec3<f32>(clamp(h, 0.0, 1.0)), 1.0);
    }
    // For flow (2), high-pass (3), and delta-E (4), color is bound directly to the Dual-Kawase-blurred guide texture.
    let g = sampleColor(uv);
    if (debugView > 3.5) {
      let dE = clamp(g.a / max(fx.uRefresh.y * 2.5, 0.05), 0.0, 1.0);
      return vec4<f32>(mix(vec3<f32>(0.02, 0.04, 0.08), vec3<f32>(1.0, 0.35, 0.85), dE), 1.0);
    }
    if (debugView > 2.5) {
      return vec4<f32>(mix(vec3<f32>(0.03, 0.06, 0.14), vec3<f32>(1.0, 0.82, 0.28), clamp(g.b, 0.0, 1.0)), 1.0);
    }
    let ang = atan2(g.g, g.r);
    let wheel = 0.5 + 0.5 * cos(vec3<f32>(ang * 2.0, ang * 2.0 + 2.094, ang * 2.0 + 4.188));
    return vec4<f32>(wheel, 1.0);
  }

  let canvas = sampleColor2(uv);
  var light = canvas.rgb;
  if (brushMix < 0.999) {
    light = mix(sampleColor(uv).rgb, canvas.rgb, brushMix);
  }

  let level = max(dot(light, luma), 0.0001);
  let rolled = light * (gradeShoulder(level, peak) / level);
  let rolledLevel = dot(rolled, luma);
  let toed = rolled * 0.96 + vec3<f32>(0.008, 0.012, 0.026);
  let sdrTint = mix(vec3<f32>(0.80, 0.90, 1.20), vec3<f32>(1.14, 1.03, 0.84), smoothstep(0.05, 0.58, rolledLevel));
  let tinted = toed * mix(sdrTint, vec3<f32>(1.0), smoothstep(0.95, 1.4, rolledLevel));
  let middling = smoothstep(0.01, 0.11, rolledLevel) * smoothstep(0.88, 0.36, rolledLevel);
  let sdrDesat = smoothstep(0.76, 0.99, rolledLevel) * (1.0 - smoothstep(1.0, 1.35, rolledLevel)) * 0.20;
  let hdrDesat = smoothstep(2.0, max(peak, 2.2), rolledLevel) * 0.22;
  let saturation = 1.0 + middling * satBoost - sdrDesat - hdrDesat;
  let painted = mix(vec3<f32>(dot(tinted, luma)), tinted, saturation);

  if (impastoAmt <= 0.005 || brushMix <= 0.005) {
    return vec4<f32>(painted, 1.0);
  }
  let stepUv = texel * pixelRatio * 1.5;
  let hR = sampleColor2(clamp(uv + vec2<f32>(stepUv.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0))).a;
  let hL = sampleColor2(clamp(uv - vec2<f32>(stepUv.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0))).a;
  let hU = sampleColor2(clamp(uv + vec2<f32>(0.0, stepUv.y), vec2<f32>(0.0), vec2<f32>(1.0))).a;
  let hD = sampleColor2(clamp(uv - vec2<f32>(0.0, stepUv.y), vec2<f32>(0.0), vec2<f32>(1.0))).a;

  let nearUv = texel * pixelRatio * 18.0;
  let cR = sampleColor2(clamp(uv + vec2<f32>(nearUv.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0))).rgb;
  let cL = sampleColor2(clamp(uv - vec2<f32>(nearUv.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0))).rgb;
  let cU = sampleColor2(clamp(uv + vec2<f32>(0.0, nearUv.y), vec2<f32>(0.0), vec2<f32>(1.0))).rgb;
  let cD = sampleColor2(clamp(uv - vec2<f32>(0.0, nearUv.y), vec2<f32>(0.0), vec2<f32>(1.0))).rgb;
  var brightCol = max(max(canvas.rgb, cR), max(cL, max(cU, cD)));
  let brightPeak = max(max(brightCol.r, brightCol.g), max(brightCol.b, 0.001));
  let highlightCol = mix(vec3<f32>(1.0, 0.97, 0.92), brightCol / brightPeak, 0.72);

  let paintedLuma = dot(painted, luma);
  let reliefMask = brushMix * impastoAmt * smoothstep(0.01, 0.09, paintedLuma) * (1.0 - smoothstep(1.1, 2.4, paintedLuma));
  let bump = vec2<f32>(hR - hL, hU - hD) * 1.9 * reliefMask;
  let surfN = normalize(vec3<f32>(-bump.x, -bump.y, 1.0));
  let lightDir = vec3<f32>(-0.4614, -0.6018, 0.6519);
  let halfDir = vec3<f32>(-0.2535, -0.3306, 0.9091);
  let ndl = clamp(dot(surfN, lightDir), 0.0, 1.0);
  let diffuseRelief = mix(1.0, 0.84 + 0.28 * ndl, clamp(reliefMask * 0.72, 0.0, 0.92));
  let varnishSpec = pow(max(dot(surfN, halfDir), 0.0), 22.0) * 0.16 * clamp(reliefMask, 0.0, 1.6);
  return vec4<f32>(painted * diffuseRelief + highlightCol * varnishSpec, 1.0);
}
`,
  gl: /* glsl */ `
float gradeShoulder(float light, float peak) {
  float sdr = mix(light, 0.62 + 0.36 * (1.0 - exp(-(light - 0.62) / 0.36)), step(0.62, light));
  float reserve = max(peak - 0.98, 0.0);
  float excess = max(light - 1.45, 0.0);
  return sdr + reserve * (1.0 - exp(-excess / 4.5));
}

vec4 effect(vec2 uv) {
  vec3 luma = vec3(0.2126, 0.7152, 0.0722);
  vec2 texel = viewTexel();
  float pixelRatio = uGrade.w;
  float peak = uTone.x;
  float brushMix = uPaint.x;
  float satBoost = uPaint.z;
  float impastoAmt = uPaint.w;
  float debugView = uBlend.z;

  if (debugView > 0.5) {
    if (debugView < 1.5) {
      vec3 raw = sampleColor(uv).rgb;
      float lvl = max(dot(raw, luma), 0.0001);
      return vec4(raw * (gradeShoulder(lvl, peak) / lvl), 1.0);
    }
    if (debugView > 4.5) {
      float h = sampleColor2(uv).a;
      return vec4(vec3(clamp(h, 0.0, 1.0)), 1.0);
    }
    vec4 g = sampleColor(uv);
    if (debugView > 3.5) {
      float dE = clamp(g.a / max(uRefresh.y * 2.5, 0.05), 0.0, 1.0);
      return vec4(mix(vec3(0.02, 0.04, 0.08), vec3(1.0, 0.35, 0.85), dE), 1.0);
    }
    if (debugView > 2.5) {
      return vec4(mix(vec3(0.03, 0.06, 0.14), vec3(1.0, 0.82, 0.28), clamp(g.b, 0.0, 1.0)), 1.0);
    }
    float ang = atan(g.g, g.r);
    vec3 wheel = 0.5 + 0.5 * cos(vec3(ang * 2.0, ang * 2.0 + 2.094, ang * 2.0 + 4.188));
    return vec4(wheel, 1.0);
  }

  vec4 canvas = sampleColor2(uv);
  vec3 light = brushMix < 0.999 ? mix(sampleColor(uv).rgb, canvas.rgb, brushMix) : canvas.rgb;

  float level = max(dot(light, luma), 0.0001);
  vec3 rolled = light * (gradeShoulder(level, peak) / level);
  float rolledLevel = dot(rolled, luma);
  vec3 toed = rolled * 0.96 + vec3(0.008, 0.012, 0.026);
  vec3 sdrTint = mix(vec3(0.80, 0.90, 1.20), vec3(1.14, 1.03, 0.84), smoothstep(0.05, 0.58, rolledLevel));
  vec3 tinted = toed * mix(sdrTint, vec3(1.0), smoothstep(0.95, 1.4, rolledLevel));
  float middling = smoothstep(0.01, 0.11, rolledLevel) * smoothstep(0.88, 0.36, rolledLevel);
  float sdrDesat = smoothstep(0.76, 0.99, rolledLevel) * (1.0 - smoothstep(1.0, 1.35, rolledLevel)) * 0.20;
  float hdrDesat = smoothstep(2.0, max(peak, 2.2), rolledLevel) * 0.22;
  float saturation = 1.0 + middling * satBoost - sdrDesat - hdrDesat;
  vec3 painted = mix(vec3(dot(tinted, luma)), tinted, saturation);

  if (impastoAmt <= 0.005 || brushMix <= 0.005) {
    return vec4(painted, 1.0);
  }
  vec2 stepUv = texel * pixelRatio * 1.5;
  float hR = sampleColor2(clamp(uv + vec2(stepUv.x, 0.0), vec2(0.0), vec2(1.0))).a;
  float hL = sampleColor2(clamp(uv - vec2(stepUv.x, 0.0), vec2(0.0), vec2(1.0))).a;
  float hU = sampleColor2(clamp(uv + vec2(0.0, stepUv.y), vec2(0.0), vec2(1.0))).a;
  float hD = sampleColor2(clamp(uv - vec2(0.0, stepUv.y), vec2(0.0), vec2(1.0))).a;

  vec2 nearUv = texel * pixelRatio * 18.0;
  vec3 cR = sampleColor2(clamp(uv + vec2(nearUv.x, 0.0), vec2(0.0), vec2(1.0))).rgb;
  vec3 cL = sampleColor2(clamp(uv - vec2(nearUv.x, 0.0), vec2(0.0), vec2(1.0))).rgb;
  vec3 cU = sampleColor2(clamp(uv + vec2(0.0, nearUv.y), vec2(0.0), vec2(1.0))).rgb;
  vec3 cD = sampleColor2(clamp(uv - vec2(0.0, nearUv.y), vec2(0.0), vec2(1.0))).rgb;
  vec3 brightCol = max(max(canvas.rgb, cR), max(cL, max(cU, cD)));
  float brightPeak = max(max(brightCol.r, brightCol.g), max(brightCol.b, 0.001));
  vec3 highlightCol = mix(vec3(1.0, 0.97, 0.92), brightCol / brightPeak, 0.72);

  float paintedLuma = dot(painted, luma);
  float reliefMask = brushMix * impastoAmt * smoothstep(0.01, 0.09, paintedLuma) * (1.0 - smoothstep(1.1, 2.4, paintedLuma));
  vec2 bump = vec2(hR - hL, hU - hD) * 1.9 * reliefMask;
  vec3 surfN = normalize(vec3(-bump.x, -bump.y, 1.0));
  vec3 lightDir = vec3(-0.4614, -0.6018, 0.6519);
  vec3 halfDir = vec3(-0.2535, -0.3306, 0.9091);
  float ndl = clamp(dot(surfN, lightDir), 0.0, 1.0);
  float diffuseRelief = mix(1.0, 0.84 + 0.28 * ndl, clamp(reliefMask * 0.72, 0.0, 0.92));
  float varnishSpec = pow(max(dot(surfN, halfDir), 0.0), 22.0) * 0.16 * clamp(reliefMask, 0.0, 1.6);
  return vec4(painted * diffuseRelief + highlightCol * varnishSpec, 1.0);
}
`,
};

/** Paints detail-adaptive, long-sweeping oil brushstrokes onto a persistent canvas via a half-res high-pass & flow guide. */
export default class PainterlyEffect extends PostEffect {
  protected override readonly uniforms = new UniformGroup({
    uGrade: { value: new Float32Array([0, 0, 0, 1]), type: "vec4<f32>" },
    uTone: { value: new Float32Array([0.96, 8.5, 1, 6]), type: "vec4<f32>" },
    uPaint: { value: new Float32Array([1, 6.5, 0.46, 0.4]), type: "vec4<f32>" },
    uStyle: { value: new Float32Array([3.5, 0, 56, 1]), type: "vec4<f32>" },
    uFlowA: { value: new Float32Array([0.5, 0.45, 0.3, 0.4]), type: "vec4<f32>" },
    uFlowB: { value: new Float32Array([0.6, -0.15, 0.4, 0.5]), type: "vec4<f32>" },
    uRefresh: { value: new Float32Array([0.002, 0.085, 0.22, 1]), type: "vec4<f32>" },
    uStroke: { value: new Float32Array([3.5, 12, 0.15, 0.05]), type: "vec4<f32>" },
    uBlend: { value: new Float32Array([0.08, 1.5, 0, 3]), type: "vec4<f32>" },
  });

  private _frame = 0;
  private _width = 0;
  private _height = 0;
  private _canvas: RenderTexture | null = null;
  /** Previous-size canvas kept for 1 frame across resizes/DPR changes so strokes never reset. */
  private _staleCanvas: RenderTexture | null = null;
  private _loadPass: HistoryLoadPass | null = null;
  private _guideDebug = false;

  private ensureCanvas(session: RenderSession): RenderTexture {
    const width = Math.max(1, Math.round(session.viewport.width));
    const height = Math.max(1, Math.round(session.viewport.height));
    if (!this._canvas || this._width !== width || this._height !== height) {
      if (this._canvas) {
        this._staleCanvas?.destroy(true);
        this._staleCanvas = this._canvas;
      }
      this._canvas = RenderTexture.create({
        width,
        height,
        resolution: 1,
        format: "rgba16float",
        scaleMode: "linear",
      });
      this._width = width;
      this._height = height;
      if (!this._staleCanvas) {
        this._frame = 0;
        this.writeLane(this.uniforms, "uStyle", 1, 0);
      }
    }
    return this._canvas;
  }

  /** Clears the persistent canvas so the next frame paints a fresh full base coat. */
  resetCanvas() {
    this._staleCanvas?.destroy(true);
    this._staleCanvas = null;
    this._frame = 0;
    this.writeLane(this.uniforms, "uStyle", 1, 0);
    this.writeLane(this.uniforms, "uStyle", 3, 1);
  }

  /** Sets the paint-in transition progress (0..1; 1 = steady-state normal overpainting). */
  setPaintIn(progress: number) {
    this.writeLane(this.uniforms, "uStyle", 3, Math.max(0, Math.min(1, progress)));
  }

  /** Advances the stroke seed counter and releases any previous-size resize buffer. */
  afterRender(advance: boolean) {
    if (this._staleCanvas) {
      this._staleCanvas.destroy(true);
      this._staleCanvas = null;
    }
    if (this._frame === 0 || advance) {
      this._frame++;
      this.writeLane(this.uniforms, "uStyle", 1, this._frame);
    }
  }

  /** Releases persistent canvas textures when the stage is disposed. */
  dispose() {
    this._loadPass?.destroy();
    this._loadPass = null;
    this._staleCanvas?.destroy(true);
    this._staleCanvas = null;
    this._canvas?.destroy(true);
    this._canvas = null;
  }

  /** Sets the dark the picture fades into, in linear light. */
  setDark([r, g, b]: Vec3) {
    for (const [lane, value] of [r, g, b].entries())
      this.writeLane(this.uniforms, "uGrade", lane, value);
  }

  /** Sets the device pixels per CSS pixel, so brushstrokes stay the same physical size. */
  setPixelRatio(ratio: number) {
    this.writeLane(this.uniforms, "uGrade", 3, ratio);
  }

  /** Sets the peak linear luminance the shoulder rolls towards (0.96 on SDR, higher on HDR). */
  setPeak(peak: number) {
    this.writeLane(this.uniforms, "uTone", 0, peak);
  }

  /** Sets the focal distance in metres so strokes stay tighter on the party and broader in the distance. */
  setFocus(distance: number) {
    this.writeLane(this.uniforms, "uTone", 1, Math.max(2, distance));
  }

  /** Sets conceptual flow / curl swirl strength. */
  setSwirl(swirl: number) {
    this.writeLane(this.uniforms, "uTone", 3, Math.max(0, swirl));
  }

  /** Sets overall painterly brushstroke blend (0 = raw 3D, 1 = pure strokes). */
  setBrushStrength(strength: number) {
    this.writeLane(this.uniforms, "uPaint", 0, Math.max(0, Math.min(1, strength)));
  }

  /** Sets the minimum and maximum stroke cell sizes in CSS pixels. */
  setStrokeRange(minPx: number, maxPx: number) {
    const lo = Math.max(2, minPx);
    const hi = Math.max(lo + 1, maxPx);
    this.writeLane(this.uniforms, "uPaint", 1, lo);
    this.writeLane(this.uniforms, "uStyle", 2, hi);
  }

  /** Sets stroke length multiplier, colour-region bend steering, length-driven laziness, and base Oklab colour tolerance. */
  setStrokeShape({
    strokeLength,
    regionBend,
    strokeLaziness,
    colourTolerance,
  }: {
    strokeLength: number;
    regionBend: number;
    strokeLaziness: number;
    colourTolerance: number;
  }) {
    this.writeLane(this.uniforms, "uStroke", 0, Math.max(0.3, strokeLength));
    this.writeLane(this.uniforms, "uStroke", 1, Math.max(0, regionBend));
    this.writeLane(this.uniforms, "uStroke", 2, Math.max(0, strokeLaziness));
    this.writeLane(this.uniforms, "uStroke", 3, Math.max(0.02, colourTolerance));
  }

  /** Sets baseline repaint rate, Oklab ΔE repaint threshold, foreground detail density, and edge softness. */
  setPaintingControls({
    baseRefresh,
    repaintDelta,
    detailMix,
    edgeSoftness,
  }: {
    baseRefresh: number;
    repaintDelta: number;
    detailMix: number;
    edgeSoftness: number;
  }) {
    this.writeLane(this.uniforms, "uRefresh", 0, Math.max(0, Math.min(1, baseRefresh)));
    this.writeLane(this.uniforms, "uRefresh", 1, Math.max(0.01, repaintDelta));
    this.writeLane(this.uniforms, "uRefresh", 2, Math.max(0, Math.min(1, detailMix)));
    this.writeLane(this.uniforms, "uRefresh", 3, Math.max(0, Math.min(1, edgeSoftness)));
  }

  /** Sets how much wet paint each new stroke picks up from the canvas (0..0.85). */
  setWetMix(wetMix: number) {
    this.writeLane(this.uniforms, "uBlend", 0, Math.max(0, Math.min(0.85, wetMix)));
  }

  /** Sets the Kawase blur radius applied once to the quarter-res (flow, high-pass, delta-E) guide pass. */
  setGuideBlur(radius: number) {
    this.writeLane(this.uniforms, "uBlend", 1, Math.max(0, Math.min(8, radius)));
  }

  /** Sets how many curved streamline segments each stroke marches (1..6). */
  setCurveSegments(count: number) {
    this.writeLane(this.uniforms, "uBlend", 3, Math.max(1, Math.min(6, Math.round(count))));
  }

  /** Selects which render pass / diagnostic buffer is shown on screen; returns true if the render graph binding changed. */
  setDebugView(view: BackdropDebugView): boolean {
    const modes: Record<BackdropDebugView, number> = {
      final: 0,
      scene: 1,
      flow: 2,
      highpass: 3,
      delta: 4,
      impasto: 5,
    };
    this.writeLane(this.uniforms, "uBlend", 2, modes[view]);
    const needsGuide = view === "flow" || view === "highpass" || view === "delta";
    const changed = needsGuide !== this._guideDebug;
    this._guideDebug = needsGuide;
    return changed;
  }

  /** Sets the midtone painterly saturation boost. */
  setSaturationBoost(boost: number) {
    this.writeLane(this.uniforms, "uPaint", 2, Math.max(0, boost));
  }

  /** Sets the 3D lit impasto relief and oil-varnish specular intensity. */
  setImpasto(impasto: number) {
    this.writeLane(this.uniforms, "uPaint", 3, Math.max(0, impasto));
  }

  /** Sets Van Gogh broken-colour per-stroke pigment/temperature variation. */
  setColorBreak(colorBreak: number) {
    this.writeLane(this.uniforms, "uStyle", 0, Math.max(0, colorBreak));
  }

  /** Sets the projected 3D landmark screen UV and conceptual scene flow descriptor. */
  setSceneFlow(focusX: number, focusY: number, flow: Readonly<SceneFlow>) {
    this.writeLane(this.uniforms, "uFlowA", 0, focusX);
    this.writeLane(this.uniforms, "uFlowA", 1, focusY);
    this.writeLane(this.uniforms, "uFlowA", 2, flow.radial);
    this.writeLane(this.uniforms, "uFlowA", 3, flow.vortex);
    this.writeLane(this.uniforms, "uFlowB", 0, flow.driftX);
    this.writeLane(this.uniforms, "uFlowB", 1, flow.driftY);
    this.writeLane(this.uniforms, "uFlowB", 2, flow.waveFreq);
    this.writeLane(this.uniforms, "uFlowB", 3, flow.curl);
  }

  public override build(graph: RenderGraph, io: EffectIO): void {
    const canvasPrev = graph.createColor({ format: "rgba16float", label: "painterly:prev" });
    const kawaseHalf = graph.createColor({
      resolution: 0.5,
      format: "rgba16float",
      label: "painterly:kawaseHalf",
    });
    const guideRaw = graph.createColor({
      resolution: 0.25,
      format: "rgba16float",
      label: "painterly:guideRaw",
    });
    const guideD1 = graph.createColor({
      resolution: 0.125,
      format: "rgba16float",
      label: "painterly:guideD1",
    });
    const guideD2 = graph.createColor({
      resolution: 0.0625,
      format: "rgba16float",
      label: "painterly:guideD2",
    });
    const guideU1 = graph.createColor({
      resolution: 0.125,
      format: "rgba16float",
      label: "painterly:guideU1",
    });
    const guide = graph.createColor({
      resolution: 0.25,
      format: "rgba16float",
      label: "painterly:guide",
    });
    const strokeLayer = graph.createColor({ format: "rgba16float", label: "painterly:strokes" });
    const canvasNext = graph.createColor({ format: "rgba16float", label: "painterly:next" });
    const canvasStore = graph.importColor((session) => this.ensureCanvas(session));

    this._loadPass = new HistoryLoadPass(io.renderer, canvasPrev, (session) => {
      const current = this.ensureCanvas(session);
      return this._staleCanvas ?? current;
    });
    graph.addPass(this._loadPass);
    graph.addPass(
      new FullscreenPass({
        renderer: io.renderer,
        label: "painterly:kawaseHalf",
        fragment: KAWASE_DOWN,
        reads: { color: io.input },
        writes: kawaseHalf,
      }),
    );
    graph.addPass(
      new FullscreenPass({
        renderer: io.renderer,
        label: "painterly:guide",
        fragment: GUIDE,
        uniforms: this.uniforms,
        reads: { color: kawaseHalf, color2: canvasPrev },
        writes: guideRaw,
      }),
    );
    graph.addPass(
      new FullscreenPass({
        renderer: io.renderer,
        label: "painterly:guideD1",
        fragment: KAWASE_DOWN_GUIDE,
        uniforms: this.uniforms,
        reads: { color: guideRaw },
        writes: guideD1,
      }),
    );
    graph.addPass(
      new FullscreenPass({
        renderer: io.renderer,
        label: "painterly:guideD2",
        fragment: KAWASE_DOWN_GUIDE,
        uniforms: this.uniforms,
        reads: { color: guideD1 },
        writes: guideD2,
      }),
    );
    graph.addPass(
      new FullscreenPass({
        renderer: io.renderer,
        label: "painterly:guideU1",
        fragment: KAWASE_UP_GUIDE,
        uniforms: this.uniforms,
        reads: { color: guideD2 },
        writes: guideU1,
      }),
    );
    graph.addPass(
      new FullscreenPass({
        renderer: io.renderer,
        label: "painterly:guideUp",
        fragment: KAWASE_UP_MERGE,
        uniforms: this.uniforms,
        reads: { color: guideU1, color2: guideRaw },
        writes: guide,
      }),
    );
    graph.addPass(
      new FullscreenPass({
        renderer: io.renderer,
        label: "painterly:strokes",
        fragment: STROKES,
        uniforms: this.uniforms,
        reads: { color: io.input, color2: guide, depth: graph.sceneDepth },
        writes: strokeLayer,
      }),
    );
    graph.addPass(
      new FullscreenPass({
        renderer: io.renderer,
        label: "painterly:composite",
        fragment: COMPOSITE,
        uniforms: this.uniforms,
        reads: { color: strokeLayer, color2: canvasPrev },
        writes: canvasNext,
      }),
    );
    graph.addPass(
      new FullscreenPass({
        renderer: io.renderer,
        label: "painterly:save",
        fragment: passthroughFragment,
        reads: { color: canvasNext },
        writes: canvasStore,
      }),
    );
    graph.addPass(
      new FullscreenPass({
        renderer: io.renderer,
        label: "painterly:finish",
        fragment: FINISH,
        uniforms: this.uniforms,
        reads: { color: this._guideDebug ? guide : io.input, color2: canvasNext },
        writes: io.output,
      }),
    );
  }
}
