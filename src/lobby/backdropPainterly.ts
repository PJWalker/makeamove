/* eslint-disable @typescript-eslint/no-magic-numbers, import/avoid-importing-barrel-files, max-lines */
import { FullscreenPass, PostEffect } from "@pixi/3d";
import type { EffectFragment, EffectIO, RenderGraph, RenderSession } from "@pixi/3d";
import { RenderTexture, UniformGroup } from "pixi.js";
import HistoryLoadPass from "./backdropHistoryPass";
import { MARGIN, STROKE_DRAW, STROKE_PLAN, TEXELS } from "./backdropStrokes";
import type { BackdropDebugView, SceneFlow } from "./backdropParams";
import type { Vec3 } from "./diorama/kit";

/*
 * Persistent brushstroke overpainting renderer (last pass of backdropGrade.ts):
 *   1. `painterly:guide` (quarter-res) runs ONCE per frame before stroke evaluation,
 *      packing:
 *        - RG: blended stroke tangent, at twice its angle so that opposite ways agree (conceptual scene flow + perceptual gradient + motion)
 *        - B:  perceptual high-pass detail (distance from each pixel's local 'home' colour)
 *        - A:  perceptual ΔE between the current scene and the persistent painted canvas
 *   2. `painterly:plan` works out where each stroke lies, and `painterly:strokes` draws
 *      them (backdropStrokes.ts). On high-density screens they're drawn at three quarters
 *      of the picture's resolution, being too soft-edged to show it. Their colour is held
 *      multiplied by alpha, so that edges scale up cleanly.
 *   3. `painterly:composite` blends the new strokes onto the persistent canvas, then
 *      `painterly:save` persists it across frames (and across resizes without resetting).
 *   4. `painterly:finish` draws the contours in, brings up the canvas's weave, and applies
 *      filmic shoulder, colour harmony, and vibrance.
 *
 * `uGrade`   is (darkR, darkG, darkB, devicePixelRatio).
 * `uTone`    is (peakLuminance, focusDistance, unused, unused).
 * `uPaint`   is (brushStrength, canvasGrain, saturationBoost, unused).
 * `uStyle`   is (colorBreak, frameIndex, unused, paintInProgress).
 * `uFlowA`   is (focusScreenX, focusScreenY, radialWeight, vortexWeight).
 * `uFlowB`   is (driftX, driftY, waveFreq, curlMix).
 * `uRefresh` is (unused, repaintDelta, detailMix, edgeSoftness).
 * `uStroke`  is (unused, regionBend, strokeLaziness, colourTolerance).
 * `uBlend`   is (unused, guideBlur, debugView, curveSegments).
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

fn conceptualFlow(uv: vec2<f32>, flowA: vec4<f32>, flowB: vec4<f32>) -> vec2<f32> {
  let toFocus = (uv - flowA.xy) * vec2<f32>(1.5, 1.0);
  let rLen = length(toFocus);
  let radial = toFocus / max(rLen, 0.02);
  let vortex = vec2<f32>(-radial.y, radial.x);
  let swirlFalloff = exp(-rLen * 1.15);
  let wave = sin(uv.y * (5.0 + flowB.z * 9.0) + uv.x * (3.0 + flowB.z * 5.0)) * flowB.z * 0.45;
  let drift = vec2<f32>(flowB.x, flowB.y + wave);
  let curl = curlSwirl(uv * vec2<f32>(4.6, 2.9));
  let combined = radial * flowA.z * (0.55 + 0.45 * swirlFalloff)
    + vortex * flowA.w * (0.45 + 0.95 * swirlFalloff) * 0.35
    + drift * 0.85
    + curl * flowB.w * 0.2275;
  let len = length(combined);
  if (len < 1e-4) {
    return vec2<f32>(1.0, 0.0);
  }
  return combined / len;
}

/**
 * How far the canvas is from the picture hereabouts. It's the paint's colour
 * that must match, not each hair's, so its brushwork is evened out; but a
 * speck left behind by something that has moved on counts by itself.
 */
fn canvasOff(uv: vec2<f32>, near: vec2<f32>, picture: vec3<f32>) -> vec4<f32> {
  var sum = vec3<f32>(0.0);
  var speck = 0.0;
  for (var tap = 0; tap < 5; tap++) {
    let angle = f32(tap) * 1.5708 + 0.42;
    let away = select(vec2<f32>(cos(angle), sin(angle)), vec2<f32>(0.0), tap == 4);
    let paint = perceptualRgb(sampleColor2(uv + near * away).rgb);
    sum += paint;
    speck = max(speck, colourDist(paint, picture));
  }
  let mean = sum * 0.2;
  return vec4<f32>(mean, max(colourDist(mean, picture), (speck - 0.09) * 1.3));
}

fn effect(uv: vec2<f32>) -> vec4<f32> {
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

  let sceneDir = conceptualFlow(uv, fx.uFlowA, fx.uFlowB);
  let colourWeight = clamp(smoothstep(0.02, 0.16, gradMag), 0.0, 0.92);
  var dir = blendTangent(sceneDir, colourTan, colourWeight);

  var seedDiff = 1.0;
  if (!isInit) {
    let canvas = canvasOff(uv, inputTexel(), centerP);
    let prevP = canvas.rgb;
    seedDiff = canvas.a;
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
  return vec4<f32>(dir.x * dir.x - dir.y * dir.y, 2.0 * dir.x * dir.y, detail, seedDiff);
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

vec2 conceptualFlow(vec2 uv, vec4 flowA, vec4 flowB) {
  vec2 toFocus = (uv - flowA.xy) * vec2(1.5, 1.0);
  float rLen = length(toFocus);
  vec2 radial = toFocus / max(rLen, 0.02);
  vec2 vortex = vec2(-radial.y, radial.x);
  float swirlFalloff = exp(-rLen * 1.15);
  float wave = sin(uv.y * (5.0 + flowB.z * 9.0) + uv.x * (3.0 + flowB.z * 5.0)) * flowB.z * 0.45;
  vec2 drift = vec2(flowB.x, flowB.y + wave);
  vec2 curl = curlSwirl(uv * vec2(4.6, 2.9));
  vec2 combined = radial * flowA.z * (0.55 + 0.45 * swirlFalloff)
    + vortex * flowA.w * (0.45 + 0.95 * swirlFalloff) * 0.35
    + drift * 0.85
    + curl * flowB.w * 0.2275;
  float len = length(combined);
  if (len < 1e-4) {
    return vec2(1.0, 0.0);
  }
  return combined / len;
}

/**
 * How far the canvas is from the picture hereabouts. It's the paint's colour
 * that must match, not each hair's, so its brushwork is evened out; but a
 * speck left behind by something that has moved on counts by itself.
 */
vec4 canvasOff(vec2 uv, vec2 near, vec3 picture) {
  vec3 sum = vec3(0.0);
  float speck = 0.0;
  for (int tap = 0; tap < 5; tap++) {
    float angle = float(tap) * 1.5708 + 0.42;
    vec2 away = tap == 4 ? vec2(0.0) : vec2(cos(angle), sin(angle));
    vec3 paint = perceptualRgb(sampleColor2(uv + near * away).rgb);
    sum += paint;
    speck = max(speck, colourDist(paint, picture));
  }
  vec3 mean = sum * 0.2;
  return vec4(mean, max(colourDist(mean, picture), (speck - 0.09) * 1.3));
}

vec4 effect(vec2 uv) {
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

  vec2 sceneDir = conceptualFlow(uv, uFlowA, uFlowB);
  float colourWeight = clamp(smoothstep(0.02, 0.16, gradMag), 0.0, 0.92);
  vec2 dir = blendTangent(sceneDir, colourTan, colourWeight);

  float seedDiff = 1.0;
  if (!isInit) {
    vec4 canvas = canvasOff(uv, inputTexel(), centerP);
    vec3 prevP = canvas.rgb;
    seedDiff = canvas.a;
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
  return vec4(dir.x * dir.x - dir.y * dir.y, 2.0 * dir.x * dir.y, detail, seedDiff);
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
  // What a speck has left behind stands out further than its size, so that a broad brush nearby comes to cover it.
  let mean = (c + nw + ne + sw + se) * 0.125;
  let most = max(max(max(nw.a, ne.a), max(sw.a, se.a)), c.a * 0.25);
  return vec4<f32>(mean.rgb, max(mean.a, most * 0.65));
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
  // What a speck has left behind stands out further than its size, so that a broad brush nearby comes to cover it.
  vec4 mean = (c + nw + ne + sw + se) * 0.125;
  float most = max(max(max(nw.a, ne.a), max(sw.a, se.a)), c.a * 0.25);
  return vec4(mean.rgb, max(mean.a, most * 0.65));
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

const COMPOSITE: EffectFragment = {
  gpu: /* wgsl */ `
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let stroke = sampleColor(uv);
  let isInit = fx.uStyle.y < 0.5;
  if (isInit) {
    let ground = fx.uGrade.rgb * 0.75 + vec3<f32>(0.014, 0.012, 0.010);
    let blendW = smoothstep(0.0, 0.30, stroke.a);
    return vec4<f32>(mix(ground, stroke.rgb / max(stroke.a, 0.001), blendW), 1.0);
  }
  let prev = sampleColor2(uv);
  if (stroke.a <= 0.015) {
    return prev;
  }
  return vec4<f32>(prev.rgb * (1.0 - stroke.a) + stroke.rgb, 1.0);
}
`,
  gl: /* glsl */ `
vec4 effect(vec2 uv) {
  vec4 stroke = sampleColor(uv);
  bool isInit = uStyle.y < 0.5;
  if (isInit) {
    vec3 ground = uGrade.rgb * 0.75 + vec3(0.014, 0.012, 0.010);
    float blendW = smoothstep(0.0, 0.30, stroke.a);
    return vec4(mix(ground, stroke.rgb / max(stroke.a, 0.001), blendW), 1.0);
  }
  vec4 prev = sampleColor2(uv);
  if (stroke.a <= 0.015) {
    return prev;
  }
  return vec4(prev.rgb * (1.0 - stroke.a) + stroke.rgb, 1.0);
}
`,
};

/**
 * Copies the canvas to its store row for row, and lets whatever no longer
 * matches the picture at all (where a leaf, an ember or a lock of hair has
 * moved on, and no stroke has yet fallen) sink away within a second or so. The
 * variety in the brushwork itself is too slight to be touched, and the picture
 * comes in blurred, so that no detail finer than the brush comes with it.
 *
 * On WebGL a pass turns the picture over when it draws into a texture of our
 * own rather than one of the graph's, and HistoryLoadPass doesn't, so it has
 * to be turned back here or each frame would paint over the last one's
 * reflection.
 */
const SAVE: EffectFragment = {
  gpu: /* wgsl */ `
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let paint = sampleColor(uv).rgb;
  let picture = sampleColor2(uv).rgb;
  let gap = sqrt(max(paint, vec3<f32>(0.0)) / (1.0 + max(paint, vec3<f32>(0.0)) * 0.45))
    - sqrt(max(picture, vec3<f32>(0.0)) / (1.0 + max(picture, vec3<f32>(0.0)) * 0.45));
  // A wrong hue shows more than a wrong tone. Only well behind the party, though: strokes on them, and on the
  // ground about them, are meant to stray in colour.
  let hue = gap - vec3<f32>(dot(gap, vec3<f32>(0.333)));
  let scenery = smoothstep(3.0, 8.0, linearDepth(sampleDepth(uv)) - fx.uTone.y);
  let stray = max(
    smoothstep(0.1, 0.28, length(gap * vec3<f32>(0.62, 0.82, 0.46))),
    smoothstep(0.05, 0.15, length(hue)) * scenery,
  );
  // Slower where the picture is the brighter, or a spark passing would draw its own path.
  let pace = mix(0.03, 0.18, smoothstep(-0.05, 0.05, dot(gap, vec3<f32>(0.333))));
  return vec4<f32>(mix(paint, picture, stray * pace), 1.0);
}
`,
  gl: /* glsl */ `
vec4 effect(vec2 uv) {
  vec2 at = vec2(uv.x, mix(uv.y, 1.0 - uv.y, uFxTexel.z));
  vec3 paint = sampleColor(at).rgb;
  vec3 picture = sampleColor2(at).rgb;
  vec3 gap = sqrt(max(paint, vec3(0.0)) / (1.0 + max(paint, vec3(0.0)) * 0.45))
    - sqrt(max(picture, vec3(0.0)) / (1.0 + max(picture, vec3(0.0)) * 0.45));
  // A wrong hue shows more than a wrong tone. Only well behind the party, though: strokes on them, and on the
  // ground about them, are meant to stray in colour.
  vec3 hue = gap - vec3(dot(gap, vec3(0.333)));
  float scenery = smoothstep(3.0, 8.0, linearDepth(sampleDepth(at)) - uTone.y);
  float stray = max(
    smoothstep(0.1, 0.28, length(gap * vec3(0.62, 0.82, 0.46))),
    smoothstep(0.05, 0.15, length(hue)) * scenery
  );
  // Slower where the picture is the brighter, or a spark passing would draw its own path.
  float pace = mix(0.03, 0.18, smoothstep(-0.05, 0.05, dot(gap, vec3(0.333))));
  return vec4(mix(paint, picture, stray * pace), 1.0);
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

fn grainHash(p: vec2<f32>) -> f32 {
  var p3 = fract(vec3<f32>(p.x, p.y, p.x) * vec3<f32>(0.1031, 0.1030, 0.0973));
  p3 += vec3<f32>(dot(p3, p3.yxz + vec3<f32>(33.33)));
  return fract((p3.x + p3.y) * p3.z);
}

fn grainNoise(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = mix(grainHash(i), grainHash(i + vec2<f32>(1.0, 0.0)), u.x);
  let b = mix(grainHash(i + vec2<f32>(0.0, 1.0)), grainHash(i + vec2<f32>(1.0, 1.0)), u.x);
  return mix(a, b, u.y);
}

/** How far a drawn line shows here: along the near side of every step in depth, pressed harder in places, and lost with distance. */
fn contour(uv: vec2<f32>) -> f32 {
  let view = fx.uSheet.xy;
  let px = uv * view;
  let hand = vec2<f32>(grainNoise(px * 0.045), grainNoise(px * 0.045 + vec2<f32>(37.0, 11.0))) - vec2<f32>(0.5);
  let at = uv + hand * 1.6 / view;
  let press = grainNoise(px * 0.021 + vec2<f32>(9.0, 53.0));
  let nib = (0.55 + press * 0.75) / view;
  let here = linearDepth(sampleDepth(at));
  let beside = max(linearDepth(sampleDepth(at + vec2<f32>(nib.x, 0.0))), linearDepth(sampleDepth(at - vec2<f32>(nib.x, 0.0))));
  let above = max(linearDepth(sampleDepth(at + vec2<f32>(0.0, nib.y))), linearDepth(sampleDepth(at - vec2<f32>(0.0, nib.y))));
  let drop = (max(beside, above) - here) / here;
  let focus = fx.uTone.y;
  let kept = 1.0 - smoothstep(focus * 1.1, focus * 2.6, here);
  return smoothstep(0.05, 0.16, drop) * smoothstep(0.12, 0.6, press) * kept;
}

/** A linen's weave: threads over and under, of uneven thickness. */
fn weave(px: vec2<f32>) -> f32 {
  let slub = grainNoise(px * vec2<f32>(0.03, 0.4)) + grainNoise(px * vec2<f32>(0.4, 0.03)) - 1.0;
  let threads = sin(px.x * 2.1) * sin(px.y * 2.1);
  return threads * 0.6 + slub;
}

fn effect(uv: vec2<f32>) -> vec4<f32> {
  let luma = vec3<f32>(0.2126, 0.7152, 0.0722);
  let peak = fx.uTone.x;
  let brushMix = fx.uPaint.x;
  let satBoost = fx.uPaint.z;
  let debugView = fx.uBlend.z;

  if (debugView > 0.5) {
    if (debugView < 1.5) {
      let raw = sampleColor(uv).rgb;
      let lvl = max(dot(raw, luma), 0.0001);
      return vec4<f32>(raw * (gradeShoulder(lvl, peak) / lvl), 1.0);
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
    let wheel = 0.5 + 0.5 * cos(vec3<f32>(ang, ang + 2.094, ang + 4.188));
    return vec4<f32>(wheel, 1.0);
  }

  let canvas = sampleColor2(uv);
  var light = canvas.rgb;
  if (brushMix < 0.999) {
    light = mix(sampleColor(uv).rgb, canvas.rgb, brushMix);
  }

  // Lines in burnt umber, not black, so that they belong to the paint.
  light *= mix(vec3<f32>(1.0), vec3<f32>(0.3, 0.22, 0.24), contour(uv) * fx.uWidths.w * brushMix);
  light *= 1.0 + weave(uv * fx.uSheet.xy) * fx.uPaint.y * 0.07 * brushMix;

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
  return vec4<f32>(painted, 1.0);
}
`,
  gl: /* glsl */ `
float gradeShoulder(float light, float peak) {
  float sdr = mix(light, 0.62 + 0.36 * (1.0 - exp(-(light - 0.62) / 0.36)), step(0.62, light));
  float reserve = max(peak - 0.98, 0.0);
  float excess = max(light - 1.45, 0.0);
  return sdr + reserve * (1.0 - exp(-excess / 4.5));
}

float grainHash(vec2 p) {
  vec3 p3 = fract(vec3(p.x, p.y, p.x) * vec3(0.1031, 0.1030, 0.0973));
  p3 += vec3(dot(p3, p3.yxz + vec3(33.33)));
  return fract((p3.x + p3.y) * p3.z);
}

float grainNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = mix(grainHash(i), grainHash(i + vec2(1.0, 0.0)), u.x);
  float b = mix(grainHash(i + vec2(0.0, 1.0)), grainHash(i + vec2(1.0, 1.0)), u.x);
  return mix(a, b, u.y);
}

/** How far a drawn line shows here: along the near side of every step in depth, pressed harder in places, and lost with distance. */
float contour(vec2 uv) {
  vec2 view = uSheet.xy;
  vec2 px = uv * view;
  vec2 hand = vec2(grainNoise(px * 0.045), grainNoise(px * 0.045 + vec2(37.0, 11.0))) - vec2(0.5);
  vec2 at = uv + hand * 1.6 / view;
  float press = grainNoise(px * 0.021 + vec2(9.0, 53.0));
  vec2 nib = (0.55 + press * 0.75) / view;
  float here = linearDepth(sampleDepth(at));
  float beside = max(linearDepth(sampleDepth(at + vec2(nib.x, 0.0))), linearDepth(sampleDepth(at - vec2(nib.x, 0.0))));
  float above = max(linearDepth(sampleDepth(at + vec2(0.0, nib.y))), linearDepth(sampleDepth(at - vec2(0.0, nib.y))));
  float drop = (max(beside, above) - here) / here;
  float focus = uTone.y;
  float kept = 1.0 - smoothstep(focus * 1.1, focus * 2.6, here);
  return smoothstep(0.05, 0.16, drop) * smoothstep(0.12, 0.6, press) * kept;
}

/** A linen's weave: threads over and under, of uneven thickness. */
float weave(vec2 px) {
  float slub = grainNoise(px * vec2(0.03, 0.4)) + grainNoise(px * vec2(0.4, 0.03)) - 1.0;
  float threads = sin(px.x * 2.1) * sin(px.y * 2.1);
  return threads * 0.6 + slub;
}

vec4 effect(vec2 uv) {
  vec3 luma = vec3(0.2126, 0.7152, 0.0722);
  float peak = uTone.x;
  float brushMix = uPaint.x;
  float satBoost = uPaint.z;
  float debugView = uBlend.z;

  if (debugView > 0.5) {
    if (debugView < 1.5) {
      vec3 raw = sampleColor(uv).rgb;
      float lvl = max(dot(raw, luma), 0.0001);
      return vec4(raw * (gradeShoulder(lvl, peak) / lvl), 1.0);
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
    vec3 wheel = 0.5 + 0.5 * cos(vec3(ang, ang + 2.094, ang + 4.188));
    return vec4(wheel, 1.0);
  }

  vec4 canvas = sampleColor2(uv);
  vec3 light = brushMix < 0.999 ? mix(sampleColor(uv).rgb, canvas.rgb, brushMix) : canvas.rgb;

  // Lines in burnt umber, not black, so that they belong to the paint.
  light *= mix(vec3(1.0), vec3(0.3, 0.22, 0.24), contour(uv) * uWidths.w * brushMix);
  light *= 1.0 + weave(uv * uSheet.xy) * uPaint.y * 0.07 * brushMix;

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
  return vec4(painted, 1.0);
}
`,
};

/** The strokes' share of the picture's resolution on high-density screens. */
const DENSE_STROKES = 0.75;

/** The finest brush, in the picture's own pixels. */
const FINEST = 1.8;

/** How far a stroke may run either way from its seed, in cells; backdropStrokes.ts looks two cells about, and strokes have width too. */
const REACH = 1.6;

/** The longest the broad strokes are for their width: shorter than the rest, so that they cover the canvas between them. */
const BLOCKING_IN = 4;

/** Paints detail-adaptive, long-sweeping brushstrokes onto a persistent canvas via a quarter-res high-pass & flow guide. */
export default class PainterlyEffect extends PostEffect {
  protected override readonly uniforms = new UniformGroup({
    uGrade: { value: new Float32Array([0, 0, 0, 1]), type: "vec4<f32>" },
    uTone: { value: new Float32Array([0.96, 8.5, 1, 0]), type: "vec4<f32>" },
    uPaint: { value: new Float32Array([1, 0, 0.12, 0]), type: "vec4<f32>" },
    uStyle: { value: new Float32Array([1, 0, 0, 1]), type: "vec4<f32>" },
    uFlowA: { value: new Float32Array([0.5, 0.45, 0.3, 0.4]), type: "vec4<f32>" },
    uFlowB: { value: new Float32Array([0.6, -0.15, 0.4, 0.5]), type: "vec4<f32>" },
    uRefresh: { value: new Float32Array([0, 0.045, 1, 1]), type: "vec4<f32>" },
    uStroke: { value: new Float32Array([0, 18, 0.15, 0.11]), type: "vec4<f32>" },
    uBlend: { value: new Float32Array([0, 0.7, 0, 10]), type: "vec4<f32>" },
    uCells: { value: new Float32Array([13, 6, 3, 1]), type: "vec4<f32>" },
    uWidths: { value: new Float32Array([12, 5, 2, 0]), type: "vec4<f32>" },
    uSheet: { value: new Float32Array([1, 1, 1, 1]), type: "vec4<f32>" },
  });

  private _frame = 0;
  private _width = 0;
  private _height = 0;
  private _canvas: RenderTexture | null = null;
  /** Previous-size canvas kept for 1 frame across resizes/DPR changes so strokes never reset. */
  private _staleCanvas: RenderTexture | null = null;
  private _guideDebug = false;
  private _pixelRatio = 1;
  private _strokes = { least: 2, most: 14, length: 6 };

  /** Lays the layers' cells out for the view as it is now. */
  private layOut(session: RenderSession) {
    const width = session.viewport.width / this._pixelRatio;
    const height = session.viewport.height / this._pixelRatio;
    const { least, most, length } = this._strokes;
    // A brush finer than a pixel or two of the picture would only draw noise.
    const fine = Math.max(least, FINEST / this._pixelRatio);
    const broad = Math.max(most, fine * 2);
    const layers = [
      { wide: broad, long: Math.min(length, BLOCKING_IN) },
      { wide: Math.sqrt(fine * broad), long: length },
      { wide: fine, long: length },
    ];
    // The plan is as wide as the picture, and has to hold a row of cells.
    const smallest = width / Math.max(1, session.viewport.width / TEXELS - 2 * MARGIN - 1);
    for (const [lane, { wide, long }] of layers.entries()) {
      const cell = Math.max(smallest, wide * 0.9, (wide * long) / (2 * REACH));
      this.writeLane(this.uniforms, "uWidths", lane, wide);
      this.writeLane(this.uniforms, "uCells", lane, cell);
    }
    this.writeLane(this.uniforms, "uSheet", 0, width);
    this.writeLane(this.uniforms, "uSheet", 1, height);
  }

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

  /**
   * Releases persistent canvas textures when the stage is disposed. The passes
   * belong to the render graph, which destroys them itself.
   */
  dispose() {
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
    this._pixelRatio = ratio;
  }

  /** Sets the peak linear luminance the shoulder rolls towards (0.96 on SDR, higher on HDR). */
  setPeak(peak: number) {
    this.writeLane(this.uniforms, "uTone", 0, peak);
  }

  /** Sets the focal distance in metres so strokes stay tighter on the party and broader in the distance. */
  setFocus(distance: number) {
    this.writeLane(this.uniforms, "uTone", 1, Math.max(2, distance));
  }

  /** Sets overall painterly brushstroke blend (0 = raw 3D, 1 = pure strokes). */
  setBrushStrength(strength: number) {
    this.writeLane(this.uniforms, "uPaint", 0, Math.max(0, Math.min(1, strength)));
  }

  /** Sets the finest and broadest brush's width in CSS pixels, and how many times its width a stroke runs. */
  setBrushes({ least, most, length }: { least: number; most: number; length: number }) {
    const finest = Math.max(1, least);
    this._strokes = {
      least: finest,
      most: Math.max(finest + 1, most),
      length: Math.max(1, length),
    };
  }

  /** Sets how far the paint stands up from the canvas, how strongly contours are drawn in, and how far the canvas's weave shows. */
  setSurface({ relief, lineWork, grain }: { relief: number; lineWork: number; grain: number }) {
    this.writeLane(this.uniforms, "uCells", 3, Math.max(0, relief));
    this.writeLane(this.uniforms, "uWidths", 3, Math.max(0, Math.min(1, lineWork)));
    this.writeLane(this.uniforms, "uPaint", 1, Math.max(0, grain));
  }

  /** Sets colour-region bend steering, length-driven laziness, and base Oklab colour tolerance. */
  setStrokeShape({
    regionBend,
    strokeLaziness,
    colourTolerance,
  }: {
    regionBend: number;
    strokeLaziness: number;
    colourTolerance: number;
  }) {
    this.writeLane(this.uniforms, "uStroke", 1, Math.max(0, regionBend));
    this.writeLane(this.uniforms, "uStroke", 2, Math.max(0, strokeLaziness));
    this.writeLane(this.uniforms, "uStroke", 3, Math.max(0.02, colourTolerance));
  }

  /** Sets perceptual ΔE repaint threshold, foreground detail density, and edge softness. */
  setPaintingControls({
    repaintDelta,
    detailMix,
    edgeSoftness,
  }: {
    repaintDelta: number;
    detailMix: number;
    edgeSoftness: number;
  }) {
    this.writeLane(this.uniforms, "uRefresh", 1, Math.max(0.01, repaintDelta));
    this.writeLane(this.uniforms, "uRefresh", 2, Math.max(0, Math.min(1, detailMix)));
    this.writeLane(this.uniforms, "uRefresh", 3, Math.max(0, Math.min(1, edgeSoftness)));
  }

  /** Sets the Kawase blur radius applied once to the quarter-res (flow, high-pass, delta-E) guide pass. */
  setGuideBlur(radius: number) {
    this.writeLane(this.uniforms, "uBlend", 1, Math.max(0, Math.min(8, radius)));
  }

  /** Sets how many curved streamline segments each stroke marches (1..64). */
  setCurveSegments(count: number) {
    this.writeLane(this.uniforms, "uBlend", 3, Math.max(1, Math.min(64, Math.round(count))));
  }

  /** Selects which render pass / diagnostic buffer is shown on screen; returns true if the render graph binding changed. */
  setDebugView(view: BackdropDebugView): boolean {
    const modes: Record<BackdropDebugView, number> = {
      final: 0,
      scene: 1,
      flow: 2,
      highpass: 3,
      delta: 4,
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

  /** Sets broken-colour per-stroke pigment/temperature variation. */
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
    const strokeLayer = graph.createColor({
      resolution: devicePixelRatio > 1 ? DENSE_STROKES : 1,
      format: "rgba16float",
      label: "painterly:strokes",
    });
    const canvasNext = graph.createColor({ format: "rgba16float", label: "painterly:next" });
    const plan = graph.createColor({ format: "rgba16float", label: "painterly:plan" });
    const canvasStore = graph.importColor((session) => this.ensureCanvas(session));

    graph.addPass(
      new HistoryLoadPass(io.renderer, canvasPrev, (session) => {
        this.layOut(session);
        const current = this.ensureCanvas(session);
        return this._staleCanvas ?? current;
      }),
    );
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
        label: "painterly:plan",
        fragment: STROKE_PLAN,
        uniforms: this.uniforms,
        reads: { color: io.input, color2: guide, depth: graph.sceneDepth },
        writes: plan,
      }),
    );
    graph.addPass(
      new FullscreenPass({
        renderer: io.renderer,
        label: "painterly:strokes",
        fragment: STROKE_DRAW,
        uniforms: this.uniforms,
        reads: { color: plan, color2: io.input, depth: graph.sceneDepth },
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
        fragment: SAVE,
        uniforms: this.uniforms,
        reads: { color: canvasNext, color2: kawaseHalf, depth: graph.sceneDepth },
        writes: canvasStore,
      }),
    );
    graph.addPass(
      new FullscreenPass({
        renderer: io.renderer,
        label: "painterly:finish",
        fragment: FINISH,
        uniforms: this.uniforms,
        reads: {
          color: this._guideDebug ? guide : io.input,
          color2: canvasNext,
          depth: graph.sceneDepth,
        },
        writes: io.output,
      }),
    );
  }
}
