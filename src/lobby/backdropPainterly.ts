/* eslint-disable @typescript-eslint/no-magic-numbers, import/avoid-importing-barrel-files, max-lines */
import { FullscreenPass, passthroughFragment, PostEffect } from "@pixi/3d";
import type { EffectFragment, EffectIO, RenderGraph, RenderSession } from "@pixi/3d";
import { RenderTexture, UniformGroup } from "pixi.js";
import HistoryLoadPass from "./backdropHistoryPass";
import type { SceneFlow } from "./backdropParams";
import type { Vec3 } from "./diorama/kit";

/*
 * Temporal overpainting Van Gogh renderer (last pass of backdropGrade.ts):
 *   1. `painterly:overpaint` maintains a persistent ping-pong canvas (RGB = oil
 *      paint in linear light, A = stacked impasto height). Each frame advances a
 *      stochastic stroke seed and paints fresh, varied brushstrokes ON TOP of
 *      earlier paint wherever there is significant movement or colour change
 *      (live scene vs persistent canvas), plus a gentle organic refresh:
 *        - 4 distinct brush archetypes: broad flat hog-bristle filberts, long
 *          curved Van Gogh ribbons, chunky palette-knife impasto dabs, and fine
 *          tapered detail strokes;
 *        - stroke orientation driven by live motion (optical flow between scene
 *          and canvas) where things move, and by reconstructed 3D surface normal
 *          tangents + each scene's conceptual flow where still.
 *   2. `painterly:finish` differentiates the stacked impasto heightfield in
 *      canvas.a for 3D raking-light relief & oil-varnish specular sheen, then
 *      applies the HDR filmic shoulder, colour harmony, vignette, and scrim.
 *
 * `uGrade` is (darkR, darkG, darkB, devicePixelRatio).
 * `uTone`  is (peakLuminance, focusDistance, vignette, swirl).
 * `uPaint` is (brushStrength, brushSize, saturationBoost, impasto).
 * `uStyle` is (colorBreak, frameIndex, 0, 0).
 * `uFlowA` is (focusScreenX, focusScreenY, radialWeight, vortexWeight).
 * `uFlowB` is (driftX, driftY, waveFreq, curlMix).
 */

const OVERPAINT: EffectFragment = {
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

fn perceptual(c: vec3<f32>) -> vec3<f32> {
  let p = max(c, vec3<f32>(0.0));
  return p / (vec3<f32>(1.0) + p);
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
    + vortex * flowA.w * (0.45 + 0.95 * swirlFalloff)
    + drift * 0.85
    + curl * flowB.w * 0.65;
  let len = length(combined);
  if (len < 1e-4) {
    return vec2<f32>(1.0, 0.0);
  }
  return combined / len;
}

struct StrokeSample {
  seedUv: vec2<f32>,
  alpha: f32,
  height: f32,
  hash: f32,
}

fn evalVariedStrokes(
  cssPx: vec2<f32>,
  texel: vec2<f32>,
  pixelRatio: f32,
  cellPx: f32,
  dir: vec2<f32>,
  salt: vec2<f32>,
  coverage: f32
) -> StrokeSample {
  // Shift grid every frame so new strokes land in fresh overlapping positions.
  let shift = (hash22(salt * 0.37) - vec2<f32>(0.5)) * cellPx;
  let shifted = cssPx + shift;
  let baseCell = floor(shifted / cellPx);

  var bestAlpha = 0.0;
  var bestHeight = 0.0;
  var bestSeedPx = cssPx;
  var bestHash = 0.5;
  var bestOrder = -1.0;

  for (var oy = -1; oy <= 1; oy++) {
    for (var ox = -1; ox <= 1; ox++) {
      let id = baseCell + vec2<f32>(f32(ox), f32(oy));
      let rnd = hash22(id + salt);
      let h2 = hash21(id + salt * 1.73 + vec2<f32>(13.7, 29.3));
      let h3 = hash21(id + salt * 2.19 + vec2<f32>(47.1, 7.9));
      // Sparse stochastic gating: only paint cells that fire this frame.
      if (h2 > coverage) {
        continue;
      }
      let seedPx = (id + 0.14 + rnd * 0.72) * cellPx - shift;
      let delta = cssPx - seedPx;

      // 4 distinct brush archetypes:
      //  [0..0.28)  Broad flat hog-bristle filbert
      //  [0.28..0.60) Long curved Van Gogh ribbon
      //  [0.60..0.82) Short chunky palette-knife impasto dab
      //  [0.82..1.0]  Fine tapered detail brush
      var lenMul = 1.45;
      var widMul = 0.52;
      var curve = 0.0;
      var squareness = 2.0;
      var bristleFreq = 16.0;
      var rimBoost = 0.35;
      if (h3 < 0.28) {
        lenMul = 1.55 + rnd.x * 0.55;
        widMul = 0.72 + rnd.y * 0.28;
        squareness = 3.2;
        bristleFreq = 22.0;
        rimBoost = 0.42;
      } else if (h3 < 0.60) {
        lenMul = 2.15 + rnd.x * 0.85;
        widMul = 0.44 + rnd.y * 0.18;
        curve = (rnd.x - 0.5) * 0.72;
        squareness = 2.2;
        bristleFreq = 18.0;
        rimBoost = 0.38;
      } else if (h3 < 0.82) {
        lenMul = 0.92 + rnd.x * 0.42;
        widMul = 0.58 + rnd.y * 0.26;
        squareness = 2.8;
        bristleFreq = 11.0;
        rimBoost = 0.62;
      } else {
        lenMul = 1.35 + rnd.x * 0.50;
        widMul = 0.28 + rnd.y * 0.12;
        curve = (rnd.y - 0.5) * 0.35;
        squareness = 1.8;
        bristleFreq = 26.0;
        rimBoost = 0.25;
      }

      let jitter = (rnd.y - 0.5) * 0.28;
      let cj = cos(jitter);
      let sj = sin(jitter);
      let t = vec2<f32>(dir.x * cj - dir.y * sj, dir.x * sj + dir.y * cj);
      let n = vec2<f32>(-t.y, t.x);
      let along = dot(delta, t) / (cellPx * lenMul);
      let acrossRaw = dot(delta, n) / (cellPx * widMul);
      // Quadratic arc bend for curved Van Gogh ribbons.
      let across = acrossRaw - curve * along * along;
      let taper = 1.0 - 0.18 * along * along;
      let ax = abs(along);
      let ay = abs(across) / max(taper, 0.55);
      let shape = pow(pow(ax, squareness) + pow(ay, squareness), 2.0 / squareness);

      // Dry-brush bristle streaks at stroke ends so edges look painterly, not stamped ovals.
      let bPhase = across * bristleFreq + h2 * 37.0 + sin(along * 4.2 + h3 * 9.0) * 0.7;
      let bristle = sin(bPhase) * 0.5 + sin(bPhase * 2.17 + 1.4) * 0.28;
      let dryEdge = 1.0 - smoothstep(0.58 + bristle * 0.14, 1.04 + bristle * 0.10, shape);
      if (dryEdge <= 0.01) {
        continue;
      }
      // Deterministic top-to-bottom stroke layering order.
      let order = h2 + dryEdge * 0.25;
      if (order > bestOrder) {
        bestOrder = order;
        bestAlpha = dryEdge;
        let r = sqrt(max(shape, 1e-4));
        let dome = max(0.0, 1.0 - shape);
        let rim = exp(-pow(r - 0.78, 2.0) * 18.0) * rimBoost;
        bestHeight = clamp(0.18 + dome * 0.44 + rim + bristle * 0.16 * (0.45 + 0.55 * dome), 0.0, 1.25);
        bestSeedPx = seedPx;
        bestHash = h3;
      }
    }
  }

  var out: StrokeSample;
  out.seedUv = clamp(bestSeedPx * pixelRatio * texel, vec2<f32>(0.0), vec2<f32>(1.0));
  out.alpha = bestAlpha;
  out.height = bestHeight;
  out.hash = bestHash;
  return out;
}

fn effect(uv: vec2<f32>) -> vec4<f32> {
  let luma = vec3<f32>(0.2126, 0.7152, 0.0722);
  let texel = viewTexel();
  let pixelRatio = fx.uGrade.w;
  let focus = fx.uTone.y;
  let swirlAmt = fx.uTone.w;
  let brushSize = fx.uPaint.y;
  let colorBreak = fx.uStyle.x;
  let frameIndex = fx.uStyle.y;

  let curr = sampleColor(uv).rgb;
  let prevCanvas = sampleColor2(uv);
  let dTex = depthTexel();
  let dUv = clamp((floor(uv / dTex) + vec2<f32>(0.5)) * dTex, vec2<f32>(0.0), vec2<f32>(1.0));
  let p = viewPos(dUv);
  let depth = max(0.2, -p.z);

  // 1. Reconstruct 3D surface normal tangent from depth so strokes wrap around 3D forms.
  let dt = max(texel * 1.5, dTex);
  let pR = viewPos(clamp(dUv + vec2<f32>(dt.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0)));
  let pL = viewPos(clamp(dUv - vec2<f32>(dt.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0)));
  let pU = viewPos(clamp(dUv + vec2<f32>(0.0, dt.y), vec2<f32>(0.0), vec2<f32>(1.0)));
  let pD = viewPos(clamp(dUv - vec2<f32>(0.0, dt.y), vec2<f32>(0.0), vec2<f32>(1.0)));
  let dx = select(p - pL, pR - p, abs(pR.z - p.z) < abs(p.z - pL.z));
  let dy = select(p - pD, pU - p, abs(pU.z - p.z) < abs(p.z - pD.z));
  let rawN = cross(dx, dy);
  let nLen = length(rawN);
  var normalTan = vec2<f32>(1.0, 0.0);
  var hasNormal = 0.0;
  if (nLen > 1e-5 && depth < 70.0) {
    var n3 = rawN / nLen;
    if (dot(n3, normalize(-p)) < 0.0) {
      n3 = -n3;
    }
    // Project 3D normal contour tangent onto screen plane (perpendicular to screen-space normal).
    let n2 = vec2<f32>(-n3.y, n3.x);
    let n2Len = length(n2);
    if (n2Len > 0.08) {
      normalTan = n2 / n2Len;
      hasNormal = smoothstep(0.08, 0.42, n2Len) * (1.0 - smoothstep(32.0, 68.0, depth));
    }
  }

  // 2. Spatial gradient (contour) & temporal optical flow (motion direction + colour change).
  let stepUv = texel * pixelRatio * 1.5;
  let cR = perceptual(sampleColor(clamp(uv + vec2<f32>(stepUv.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0))).rgb);
  let cL = perceptual(sampleColor(clamp(uv - vec2<f32>(stepUv.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0))).rgb);
  let cU = perceptual(sampleColor(clamp(uv + vec2<f32>(0.0, stepUv.y), vec2<f32>(0.0), vec2<f32>(1.0))).rgb);
  let cD = perceptual(sampleColor(clamp(uv - vec2<f32>(0.0, stepUv.y), vec2<f32>(0.0), vec2<f32>(1.0))).rgb);
  let gx = dot(cR - cL, luma);
  let gy = dot(cU - cD, luma);
  let gradMag = length(vec2<f32>(gx, gy));
  var contourTan = vec2<f32>(1.0, 0.0);
  if (gradMag > 1e-4) {
    contourTan = vec2<f32>(-gy, gx) / gradMag;
  }

  let currP = perceptual(curr);
  let prevP = perceptual(prevCanvas.rgb);
  let colorChange = length(currP - prevP);
  let temporalIt = dot(currP - prevP, luma);
  // Optical flow direction along spatial gradient driven by temporal difference.
  var motionDir = contourTan;
  var motionWeight = 0.0;
  if (frameIndex > 0.5 && gradMag > 0.015 && abs(temporalIt) > 0.018) {
    let flowVec = -vec2<f32>(gx, gy) * (temporalIt / (gradMag * gradMag + 0.002));
    let fLen = length(flowVec);
    if (fLen > 0.05) {
      motionDir = flowVec / fLen;
      motionWeight = smoothstep(0.03, 0.16, colorChange) * smoothstep(0.05, 0.45, fLen);
    }
  }

  // 3. Compose final stroke direction:
  //    conceptual scene flow -> 3D surface normal tangent -> colour contour -> motion vector.
  let sceneDir = conceptualFlow(uv, fx.uFlowA, fx.uFlowB);
  let surfDir = blendTangent(sceneDir, normalTan, hasNormal * clamp(1.0 - swirlAmt * 0.35, 0.25, 0.85));
  let edgeStrength = smoothstep(0.02, 0.16, gradMag);
  let staticDir = blendTangent(surfDir, contourTan, edgeStrength * 0.65);
  let strokeDir = blendTangent(staticDir, motionDir, motionWeight * 0.82);

  let cssPx = uv / texel / pixelRatio;
  let distFactor = smoothstep(2.0, 24.0, abs(depth - focus));
  let isInit = frameIndex < 0.5;
  let fSalt = vec2<f32>(fract(frameIndex * 0.1731) * 97.3, fract(frameIndex * 0.3197) * 83.1);

  var paintRgb = prevCanvas.rgb;
  var paintH = prevCanvas.a;
  let hdrKeep = smoothstep(3.5, 9.0, dot(curr, luma));

  if (isInit) {
    // Frame 0: paint 2 rich stacked opaque stroke layers over canvas ground — zero raw 3D bleed.
    let basePx = 12.0 * brushSize * mix(0.76, 1.44, distFactor);
    let topPx = 6.5 * brushSize * mix(0.76, 1.28, distFactor);
    let s1 = evalVariedStrokes(cssPx, texel, pixelRatio, basePx, strokeDir, vec2<f32>(11.3, 27.9), 1.0);
    let s2 = evalVariedStrokes(cssPx, texel, pixelRatio, topPx, strokeDir, vec2<f32>(73.1, 41.7), 0.86);
    let d1 = linearDepth(sampleDepth(s1.seedUv));
    let d2 = linearDepth(sampleDepth(s2.seedUv));
    let safe1 = 1.0 - smoothstep(0.6 + depth * 0.08, 2.4 + depth * 0.22, abs(d1 - depth));
    let safe2 = 1.0 - smoothstep(0.5 + depth * 0.07, 1.8 + depth * 0.18, abs(d2 - depth));
    var col1 = sampleColor(select(uv, s1.seedUv, safe1 > 0.45)).rgb;
    var col2 = sampleColor(select(uv, s2.seedUv, safe2 > 0.45)).rgb;
    let t1 = (s1.hash - 0.5) * 0.24 * colorBreak * (1.0 - hdrKeep);
    let t2 = (s2.hash - 0.5) * 0.26 * colorBreak * (1.0 - hdrKeep);
    col1 *= vec3<f32>(1.0 + t1, 1.0 + t1 * 0.2, 1.0 - t1 * 1.1);
    col2 *= vec3<f32>(1.0 + t2, 1.0 + t2 * 0.2, 1.0 - t2 * 1.1);
    let ground = fx.uGrade.rgb * 0.75 + vec3<f32>(0.014, 0.012, 0.010);
    paintRgb = mix(ground, col1, smoothstep(0.0, 0.45, s1.alpha));
    paintH = s1.height * s1.alpha;
    let w2 = s2.alpha * (0.76 + edgeStrength * 0.22);
    paintRgb = mix(paintRgb, col2, w2);
    paintH = mix(paintH, s2.height, w2);
  } else {
    // Subsequent frames: only paint fresh strokes ON TOP where there is movement or colour change.
    let demand = smoothstep(0.03, 0.20, colorChange);
    let cellPx = mix(11.0, 5.8, clamp(demand * 0.58 + edgeStrength * 0.42, 0.0, 1.0)) * brushSize * mix(0.78, 1.38, distFactor);
    let coverage = clamp(0.015 + demand * 0.94, 0.0, 0.99);
    let s = evalVariedStrokes(cssPx, texel, pixelRatio, cellPx, strokeDir, fSalt, coverage);
    if (s.alpha > 0.02) {
      let sDepth = linearDepth(sampleDepth(s.seedUv));
      let safe = 1.0 - smoothstep(0.5 + depth * 0.07, 2.0 + depth * 0.20, abs(sDepth - depth));
      var dabCol = sampleColor(select(uv, s.seedUv, safe > 0.45)).rgb;
      let tempShift = (s.hash - 0.5) * 0.26 * colorBreak * (1.0 - hdrKeep);
      let valShift = (fract(s.hash * 13.7) - 0.5) * 0.16 * colorBreak * (1.0 - hdrKeep);
      dabCol *= vec3<f32>(1.0 + tempShift + valShift, 1.0 + tempShift * 0.22 + valShift, 1.0 - tempShift * 1.15 + valShift);
      let paintAlpha = s.alpha * mix(0.65, 1.0, demand);
      paintRgb = mix(paintRgb, dabCol, paintAlpha);
      paintH = mix(paintH, s.height, paintAlpha);
    }
  }

  return vec4<f32>(paintRgb, paintH);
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

vec3 perceptual(vec3 c) {
  vec3 p = max(c, vec3(0.0));
  return p / (vec3(1.0) + p);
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
    + vortex * flowA.w * (0.45 + 0.95 * swirlFalloff)
    + drift * 0.85
    + curl * flowB.w * 0.65;
  float len = length(combined);
  if (len < 1e-4) {
    return vec2(1.0, 0.0);
  }
  return combined / len;
}

struct StrokeSample {
  vec2 seedUv;
  float alpha;
  float height;
  float hash;
};

StrokeSample evalVariedStrokes(
  vec2 cssPx,
  vec2 texel,
  float pixelRatio,
  float cellPx,
  vec2 dir,
  vec2 salt,
  float coverage
) {
  vec2 shift = (hash22(salt * 0.37) - vec2(0.5)) * cellPx;
  vec2 shifted = cssPx + shift;
  vec2 baseCell = floor(shifted / cellPx);

  float bestAlpha = 0.0;
  float bestHeight = 0.0;
  vec2 bestSeedPx = cssPx;
  float bestHash = 0.5;
  float bestOrder = -1.0;

  for (int oy = -1; oy <= 1; oy++) {
    for (int ox = -1; ox <= 1; ox++) {
      vec2 id = baseCell + vec2(float(ox), float(oy));
      vec2 rnd = hash22(id + salt);
      float h2 = hash21(id + salt * 1.73 + vec2(13.7, 29.3));
      float h3 = hash21(id + salt * 2.19 + vec2(47.1, 7.9));
      if (h2 > coverage) {
        continue;
      }
      vec2 seedPx = (id + 0.14 + rnd * 0.72) * cellPx - shift;
      vec2 delta = cssPx - seedPx;

      float lenMul = 1.45;
      float widMul = 0.52;
      float curve = 0.0;
      float squareness = 2.0;
      float bristleFreq = 16.0;
      float rimBoost = 0.35;
      if (h3 < 0.28) {
        lenMul = 1.55 + rnd.x * 0.55;
        widMul = 0.72 + rnd.y * 0.28;
        squareness = 3.2;
        bristleFreq = 22.0;
        rimBoost = 0.42;
      } else if (h3 < 0.60) {
        lenMul = 2.15 + rnd.x * 0.85;
        widMul = 0.44 + rnd.y * 0.18;
        curve = (rnd.x - 0.5) * 0.72;
        squareness = 2.2;
        bristleFreq = 18.0;
        rimBoost = 0.38;
      } else if (h3 < 0.82) {
        lenMul = 0.92 + rnd.x * 0.42;
        widMul = 0.58 + rnd.y * 0.26;
        squareness = 2.8;
        bristleFreq = 11.0;
        rimBoost = 0.62;
      } else {
        lenMul = 1.35 + rnd.x * 0.50;
        widMul = 0.28 + rnd.y * 0.12;
        curve = (rnd.y - 0.5) * 0.35;
        squareness = 1.8;
        bristleFreq = 26.0;
        rimBoost = 0.25;
      }

      float jitter = (rnd.y - 0.5) * 0.28;
      float cj = cos(jitter);
      float sj = sin(jitter);
      vec2 t = vec2(dir.x * cj - dir.y * sj, dir.x * sj + dir.y * cj);
      vec2 n = vec2(-t.y, t.x);
      float along = dot(delta, t) / (cellPx * lenMul);
      float acrossRaw = dot(delta, n) / (cellPx * widMul);
      float across = acrossRaw - curve * along * along;
      float taper = 1.0 - 0.18 * along * along;
      float ax = abs(along);
      float ay = abs(across) / max(taper, 0.55);
      float shape = pow(pow(ax, squareness) + pow(ay, squareness), 2.0 / squareness);

      float bPhase = across * bristleFreq + h2 * 37.0 + sin(along * 4.2 + h3 * 9.0) * 0.7;
      float bristle = sin(bPhase) * 0.5 + sin(bPhase * 2.17 + 1.4) * 0.28;
      float dryEdge = 1.0 - smoothstep(0.58 + bristle * 0.14, 1.04 + bristle * 0.10, shape);
      if (dryEdge <= 0.01) {
        continue;
      }
      float order = h2 + dryEdge * 0.25;
      if (order > bestOrder) {
        bestOrder = order;
        bestAlpha = dryEdge;
        float r = sqrt(max(shape, 1e-4));
        float dome = max(0.0, 1.0 - shape);
        float rim = exp(-pow(r - 0.78, 2.0) * 18.0) * rimBoost;
        bestHeight = clamp(0.18 + dome * 0.44 + rim + bristle * 0.16 * (0.45 + 0.55 * dome), 0.0, 1.25);
        bestSeedPx = seedPx;
        bestHash = h3;
      }
    }
  }

  StrokeSample res;
  res.seedUv = clamp(bestSeedPx * pixelRatio * texel, vec2(0.0), vec2(1.0));
  res.alpha = bestAlpha;
  res.height = bestHeight;
  res.hash = bestHash;
  return res;
}

vec4 effect(vec2 uv) {
  vec3 luma = vec3(0.2126, 0.7152, 0.0722);
  vec2 texel = viewTexel();
  float pixelRatio = uGrade.w;
  float focus = uTone.y;
  float swirlAmt = uTone.w;
  float brushSize = uPaint.y;
  float colorBreak = uStyle.x;
  float frameIndex = uStyle.y;

  vec3 curr = sampleColor(uv).rgb;
  vec4 prevCanvas = sampleColor2(uv);
  vec2 dTex = depthTexel();
  vec2 dUv = clamp((floor(uv / dTex) + vec2(0.5)) * dTex, vec2(0.0), vec2(1.0));
  vec3 p = viewPos(dUv);
  float depth = max(0.2, -p.z);

  vec2 dt = max(texel * 1.5, dTex);
  vec3 pR = viewPos(clamp(dUv + vec2(dt.x, 0.0), vec2(0.0), vec2(1.0)));
  vec3 pL = viewPos(clamp(dUv - vec2(dt.x, 0.0), vec2(0.0), vec2(1.0)));
  vec3 pU = viewPos(clamp(dUv + vec2(0.0, dt.y), vec2(0.0), vec2(1.0)));
  vec3 pD = viewPos(clamp(dUv - vec2(0.0, dt.y), vec2(0.0), vec2(1.0)));
  vec3 dx = abs(pR.z - p.z) < abs(p.z - pL.z) ? (pR - p) : (p - pL);
  vec3 dy = abs(pU.z - p.z) < abs(p.z - pD.z) ? (pU - p) : (p - pD);
  vec3 rawN = cross(dx, dy);
  float nLen = length(rawN);
  vec2 normalTan = vec2(1.0, 0.0);
  float hasNormal = 0.0;
  if (nLen > 1e-5 && depth < 70.0) {
    vec3 n3 = rawN / nLen;
    if (dot(n3, normalize(-p)) < 0.0) {
      n3 = -n3;
    }
    vec2 n2 = vec2(-n3.y, n3.x);
    float n2Len = length(n2);
    if (n2Len > 0.08) {
      normalTan = n2 / n2Len;
      hasNormal = smoothstep(0.08, 0.42, n2Len) * (1.0 - smoothstep(32.0, 68.0, depth));
    }
  }

  vec2 stepUv = texel * pixelRatio * 1.5;
  vec3 cR = perceptual(sampleColor(clamp(uv + vec2(stepUv.x, 0.0), vec2(0.0), vec2(1.0))).rgb);
  vec3 cL = perceptual(sampleColor(clamp(uv - vec2(stepUv.x, 0.0), vec2(0.0), vec2(1.0))).rgb);
  vec3 cU = perceptual(sampleColor(clamp(uv + vec2(0.0, stepUv.y), vec2(0.0), vec2(1.0))).rgb);
  vec3 cD = perceptual(sampleColor(clamp(uv - vec2(0.0, stepUv.y), vec2(0.0), vec2(1.0))).rgb);
  float gx = dot(cR - cL, luma);
  float gy = dot(cU - cD, luma);
  float gradMag = length(vec2(gx, gy));
  vec2 contourTan = vec2(1.0, 0.0);
  if (gradMag > 1e-4) {
    contourTan = vec2(-gy, gx) / gradMag;
  }

  vec3 currP = perceptual(curr);
  vec3 prevP = perceptual(prevCanvas.rgb);
  float colorChange = length(currP - prevP);
  float temporalIt = dot(currP - prevP, luma);
  vec2 motionDir = contourTan;
  float motionWeight = 0.0;
  if (frameIndex > 0.5 && gradMag > 0.015 && abs(temporalIt) > 0.018) {
    vec2 flowVec = -vec2(gx, gy) * (temporalIt / (gradMag * gradMag + 0.002));
    float fLen = length(flowVec);
    if (fLen > 0.05) {
      motionDir = flowVec / fLen;
      motionWeight = smoothstep(0.03, 0.16, colorChange) * smoothstep(0.05, 0.45, fLen);
    }
  }

  vec2 sceneDir = conceptualFlow(uv, uFlowA, uFlowB);
  vec2 surfDir = blendTangent(sceneDir, normalTan, hasNormal * clamp(1.0 - swirlAmt * 0.35, 0.25, 0.85));
  float edgeStrength = smoothstep(0.02, 0.16, gradMag);
  vec2 staticDir = blendTangent(surfDir, contourTan, edgeStrength * 0.65);
  vec2 strokeDir = blendTangent(staticDir, motionDir, motionWeight * 0.82);

  vec2 cssPx = uv / texel / pixelRatio;
  float distFactor = smoothstep(2.0, 24.0, abs(depth - focus));
  bool isInit = frameIndex < 0.5;
  vec2 fSalt = vec2(fract(frameIndex * 0.1731) * 97.3, fract(frameIndex * 0.3197) * 83.1);

  vec3 paintRgb = prevCanvas.rgb;
  float paintH = prevCanvas.a;
  float hdrKeep = smoothstep(3.5, 9.0, dot(curr, luma));

  if (isInit) {
    float basePx = 12.0 * brushSize * mix(0.76, 1.44, distFactor);
    float topPx = 6.5 * brushSize * mix(0.76, 1.28, distFactor);
    StrokeSample s1 = evalVariedStrokes(cssPx, texel, pixelRatio, basePx, strokeDir, vec2(11.3, 27.9), 1.0);
    StrokeSample s2 = evalVariedStrokes(cssPx, texel, pixelRatio, topPx, strokeDir, vec2(73.1, 41.7), 0.86);
    float d1 = linearDepth(sampleDepth(s1.seedUv));
    float d2 = linearDepth(sampleDepth(s2.seedUv));
    float safe1 = 1.0 - smoothstep(0.6 + depth * 0.08, 2.4 + depth * 0.22, abs(d1 - depth));
    float safe2 = 1.0 - smoothstep(0.5 + depth * 0.07, 1.8 + depth * 0.18, abs(d2 - depth));
    vec3 col1 = sampleColor(safe1 > 0.45 ? s1.seedUv : uv).rgb;
    vec3 col2 = sampleColor(safe2 > 0.45 ? s2.seedUv : uv).rgb;
    float t1 = (s1.hash - 0.5) * 0.24 * colorBreak * (1.0 - hdrKeep);
    float t2 = (s2.hash - 0.5) * 0.26 * colorBreak * (1.0 - hdrKeep);
    col1 *= vec3(1.0 + t1, 1.0 + t1 * 0.2, 1.0 - t1 * 1.1);
    col2 *= vec3(1.0 + t2, 1.0 + t2 * 0.2, 1.0 - t2 * 1.1);
    vec3 ground = uGrade.rgb * 0.75 + vec3(0.014, 0.012, 0.010);
    paintRgb = mix(ground, col1, smoothstep(0.0, 0.45, s1.alpha));
    paintH = s1.height * s1.alpha;
    float w2 = s2.alpha * (0.76 + edgeStrength * 0.22);
    paintRgb = mix(paintRgb, col2, w2);
    paintH = mix(paintH, s2.height, w2);
  } else {
    float demand = smoothstep(0.03, 0.20, colorChange);
    float cellPx = mix(11.0, 5.8, clamp(demand * 0.58 + edgeStrength * 0.42, 0.0, 1.0)) * brushSize * mix(0.78, 1.38, distFactor);
    float coverage = clamp(0.015 + demand * 0.94, 0.0, 0.99);
    StrokeSample s = evalVariedStrokes(cssPx, texel, pixelRatio, cellPx, strokeDir, fSalt, coverage);
    if (s.alpha > 0.02) {
      float sDepth = linearDepth(sampleDepth(s.seedUv));
      float safe = 1.0 - smoothstep(0.5 + depth * 0.07, 2.0 + depth * 0.20, abs(sDepth - depth));
      vec3 dabCol = sampleColor(safe > 0.45 ? s.seedUv : uv).rgb;
      float tempShift = (s.hash - 0.5) * 0.26 * colorBreak * (1.0 - hdrKeep);
      float valShift = (fract(s.hash * 13.7) - 0.5) * 0.16 * colorBreak * (1.0 - hdrKeep);
      dabCol *= vec3(1.0 + tempShift + valShift, 1.0 + tempShift * 0.22 + valShift, 1.0 - tempShift * 1.15 + valShift);
      float paintAlpha = s.alpha * mix(0.65, 1.0, demand);
      paintRgb = mix(paintRgb, dabCol, paintAlpha);
      paintH = mix(paintH, s.height, paintAlpha);
    }
  }

  return vec4(paintRgb, paintH);
}
`,
};

const FINISH: EffectFragment = {
  gpu: /* wgsl */ `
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
  let vignetteAmt = fx.uTone.z;
  let brushMix = fx.uPaint.x;
  let satBoost = fx.uPaint.z;
  let impastoAmt = fx.uPaint.w;

  let raw = sampleColor(uv).rgb;
  let canvas = sampleColor2(uv);
  let light = mix(raw, canvas.rgb, brushMix);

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
  var painted = mix(vec3<f32>(dot(tinted, luma)), tinted, saturation);

  // Differentiate the persistent stacked impasto heightfield in canvas.a for physical 3D paint relief.
  let stepUv = texel * pixelRatio;
  let hR = sampleColor2(clamp(uv + vec2<f32>(stepUv.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0))).a;
  let hL = sampleColor2(clamp(uv - vec2<f32>(stepUv.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0))).a;
  let hU = sampleColor2(clamp(uv + vec2<f32>(0.0, stepUv.y), vec2<f32>(0.0), vec2<f32>(1.0))).a;
  let hD = sampleColor2(clamp(uv - vec2<f32>(0.0, stepUv.y), vec2<f32>(0.0), vec2<f32>(1.0))).a;
  let cssPx = uv / texel / pixelRatio;
  let weaveGrad = vec2<f32>(cos(cssPx.x * 2.1) * sin(cssPx.y * 2.1), sin(cssPx.x * 2.1) * cos(cssPx.y * 2.1)) * 0.06;
  let reliefMask = brushMix * impastoAmt * smoothstep(0.012, 0.10, rolledLevel) * (1.0 - smoothstep(1.1, 2.4, rolledLevel));
  let bump = (vec2<f32>(hR - hL, hU - hD) * 2.1 + weaveGrad) * reliefMask;
  let surfN = normalize(vec3<f32>(-bump.x, -bump.y, 1.0));
  let lightDir = normalize(vec3<f32>(-0.46, -0.60, 0.65));
  let halfDir = normalize(lightDir + vec3<f32>(0.0, 0.0, 1.0));
  let ndl = clamp(dot(surfN, lightDir), 0.0, 1.0);
  let diffuseRelief = mix(1.0, 0.80 + 0.34 * ndl, clamp(reliefMask * 0.78, 0.0, 0.96));
  let varnishSpec = pow(max(dot(surfN, halfDir), 0.0), 28.0) * 0.16 * clamp(reliefMask, 0.0, 1.6);
  painted = painted * diffuseRelief + vec3<f32>(1.0, 0.96, 0.88) * varnishSpec;

  let corner = length((uv - 0.5) * vec2<f32>(1.0, 0.8)) * 1.6;
  let dark = fx.uGrade.rgb;
  let vignetted = mix(painted, dark, smoothstep(0.54, 1.18, corner) * vignetteAmt);
  let topBand = smoothstep(0.0, 0.24, uv.y);
  let titleEllipse = length(vec2<f32>((uv.x - 0.5) * 1.9, max(0.0, uv.y - 0.14) * 3.8));
  let titleScrim = mix(0.46, 1.0, smoothstep(0.35, 1.05, titleEllipse));
  return vec4<f32>(mix(dark, vignetted, mix(0.24, 1.0, topBand) * titleScrim), 1.0);
}
`,
  gl: /* glsl */ `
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
  float vignetteAmt = uTone.z;
  float brushMix = uPaint.x;
  float satBoost = uPaint.z;
  float impastoAmt = uPaint.w;

  vec3 raw = sampleColor(uv).rgb;
  vec4 canvas = sampleColor2(uv);
  vec3 light = mix(raw, canvas.rgb, brushMix);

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

  vec2 stepUv = texel * pixelRatio;
  float hR = sampleColor2(clamp(uv + vec2(stepUv.x, 0.0), vec2(0.0), vec2(1.0))).a;
  float hL = sampleColor2(clamp(uv - vec2(stepUv.x, 0.0), vec2(0.0), vec2(1.0))).a;
  float hU = sampleColor2(clamp(uv + vec2(0.0, stepUv.y), vec2(0.0), vec2(1.0))).a;
  float hD = sampleColor2(clamp(uv - vec2(0.0, stepUv.y), vec2(0.0), vec2(1.0))).a;
  vec2 cssPx = uv / texel / pixelRatio;
  vec2 weaveGrad = vec2(cos(cssPx.x * 2.1) * sin(cssPx.y * 2.1), sin(cssPx.x * 2.1) * cos(cssPx.y * 2.1)) * 0.06;
  float reliefMask = brushMix * impastoAmt * smoothstep(0.012, 0.10, rolledLevel) * (1.0 - smoothstep(1.1, 2.4, rolledLevel));
  vec2 bump = (vec2(hR - hL, hU - hD) * 2.1 + weaveGrad) * reliefMask;
  vec3 surfN = normalize(vec3(-bump.x, -bump.y, 1.0));
  vec3 lightDir = normalize(vec3(-0.46, -0.60, 0.65));
  vec3 halfDir = normalize(lightDir + vec3(0.0, 0.0, 1.0));
  float ndl = clamp(dot(surfN, lightDir), 0.0, 1.0);
  float diffuseRelief = mix(1.0, 0.80 + 0.34 * ndl, clamp(reliefMask * 0.78, 0.0, 0.96));
  float varnishSpec = pow(max(dot(surfN, halfDir), 0.0), 28.0) * 0.16 * clamp(reliefMask, 0.0, 1.6);
  painted = painted * diffuseRelief + vec3(1.0, 0.96, 0.88) * varnishSpec;

  float corner = length((uv - 0.5) * vec2(1.0, 0.8)) * 1.6;
  vec3 dark = uGrade.rgb;
  vec3 vignetted = mix(painted, dark, smoothstep(0.54, 1.18, corner) * vignetteAmt);
  float topBand = smoothstep(0.0, 0.24, uv.y);
  float titleEllipse = length(vec2((uv.x - 0.5) * 1.9, max(0.0, uv.y - 0.14) * 3.8));
  float titleScrim = mix(0.46, 1.0, smoothstep(0.35, 1.05, titleEllipse));
  return vec4(mix(dark, vignetted, mix(0.24, 1.0, topBand) * titleScrim), 1.0);
}
`,
};

/** Paints varied, motion- and normal-aligned brushstrokes onto a persistent canvas with 3D impasto relief. */
export default class PainterlyEffect extends PostEffect {
  protected override readonly uniforms = new UniformGroup({
    uGrade: { value: new Float32Array([0, 0, 0, 1]), type: "vec4<f32>" },
    uTone: { value: new Float32Array([0.96, 8.5, 0.42, 0.75]), type: "vec4<f32>" },
    uPaint: { value: new Float32Array([1, 1, 0.36, 1]), type: "vec4<f32>" },
    uStyle: { value: new Float32Array([0.55, 0, 0, 0]), type: "vec4<f32>" },
    uFlowA: { value: new Float32Array([0.5, 0.45, 0.3, 0.4]), type: "vec4<f32>" },
    uFlowB: { value: new Float32Array([0.6, -0.15, 0.4, 0.5]), type: "vec4<f32>" },
  });

  private _frame = 0;
  private _width = 0;
  private _height = 0;
  private _canvas: RenderTexture | null = null;
  private _loadPass: HistoryLoadPass | null = null;

  private ensureCanvas(session: RenderSession): RenderTexture {
    const width = Math.max(1, Math.round(session.viewport.width));
    const height = Math.max(1, Math.round(session.viewport.height));
    if (!this._canvas || this._width !== width || this._height !== height) {
      this._canvas?.destroy(true);
      this._canvas = RenderTexture.create({
        width,
        height,
        resolution: 1,
        format: "rgba16float",
        scaleMode: "linear",
      });
      this._width = width;
      this._height = height;
      this._frame = 0;
      this.writeLane(this.uniforms, "uStyle", 1, 0);
    }
    return this._canvas;
  }

  /** Clears the persistent canvas so the next frame paints a fresh full base coat. */
  resetCanvas() {
    this._frame = 0;
    this.writeLane(this.uniforms, "uStyle", 1, 0);
  }

  /** Advances the stochastic stroke seed after a frame renders. */
  afterRender(advance: boolean) {
    if (this._frame === 0 || advance) {
      this._frame++;
      this.writeLane(this.uniforms, "uStyle", 1, this._frame);
    }
  }

  /** Releases persistent canvas textures when the stage is disposed. */
  dispose() {
    this._loadPass?.destroy();
    this._loadPass = null;
    this._canvas?.destroy(true);
    this._canvas = null;
  }

  /** Sets the dark the picture fades into, in linear light. */
  setDark([r, g, b]: Vec3) {
    for (const [lane, value] of [r, g, b].entries())
      this.writeLane(this.uniforms, "uGrade", lane, value);
  }

  /** Sets the device pixels per CSS pixel, so brushstrokes and canvas weave stay the same size. */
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

  /** Sets corner vignette strength (0 disables vignette; default 0.42). */
  setVignette(vignette: number) {
    this.writeLane(this.uniforms, "uTone", 2, Math.max(0, Math.min(1, vignette)));
  }

  /** Sets conceptual flow / curl swirl strength (default 0.75). */
  setSwirl(swirl: number) {
    this.writeLane(this.uniforms, "uTone", 3, Math.max(0, swirl));
  }

  /** Sets overall painterly brushstroke blend (0 = raw 3D, 1 = full oil strokes; default 0.90). */
  setBrushStrength(strength: number) {
    this.writeLane(this.uniforms, "uPaint", 0, Math.max(0, Math.min(1, strength)));
  }

  /** Scales the brushstroke cell size (default 1.0). */
  setBrushSize(size: number) {
    this.writeLane(this.uniforms, "uPaint", 1, Math.max(0.3, size));
  }

  /** Sets the midtone painterly saturation boost (default 0.36). */
  setSaturationBoost(boost: number) {
    this.writeLane(this.uniforms, "uPaint", 2, Math.max(0, boost));
  }

  /** Sets the 3D lit impasto relief and oil-varnish specular intensity (default 1.0). */
  setImpasto(impasto: number) {
    this.writeLane(this.uniforms, "uPaint", 3, Math.max(0, impasto));
  }

  /** Sets Van Gogh broken-colour per-stroke pigment/temperature variation (default 0.55). */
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
    const canvasNext = graph.createColor({ format: "rgba16float", label: "painterly:next" });
    const canvasStore = graph.importColor((session) => this.ensureCanvas(session));

    this._loadPass = new HistoryLoadPass(io.renderer, canvasPrev, (session) =>
      this.ensureCanvas(session),
    );
    graph.addPass(this._loadPass);
    graph.addPass(
      new FullscreenPass({
        renderer: io.renderer,
        label: "painterly:overpaint",
        fragment: OVERPAINT,
        uniforms: this.uniforms,
        reads: { color: io.input, color2: canvasPrev, depth: graph.sceneDepth },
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
        reads: { color: io.input, color2: canvasNext },
        writes: io.output,
      }),
    );
  }
}
