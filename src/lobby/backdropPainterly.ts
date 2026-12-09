/* eslint-disable @typescript-eslint/no-magic-numbers, import/avoid-importing-barrel-files, max-lines */
import { FullscreenPass, PostEffect, passthroughFragment } from "@pixi/3d";
import type { EffectFragment, EffectIO, RenderGraph, RenderSession } from "@pixi/3d";
import { RenderTexture, UniformGroup } from "pixi.js";
import HistoryLoadPass from "./backdropHistoryPass";
import type { SceneFlow } from "./backdropParams";
import type { Vec3 } from "./diorama/kit";

/*
 * Temporal overpainting Van Gogh renderer (last pass of backdropGrade.ts):
 *   1. `painterly:overpaint` maintains a persistent canvas (RGB = linear oil
 *      paint, A = stacked impasto height) via HistoryLoadPass + passthrough save.
 *        - 100% seed-invariant brushstrokes on fixed uniform grids (`strokeMax`
 *          broad grid + `strokeMin` detail grid): every stroke's pigment,
 *          direction, depth priority, detail gate, and Oklab repaint trigger
 *          are evaluated strictly at `seedUv` (never `uv`), so strokes paint
 *          their entire unbroken bristle silhouette across edges with zero 1px
 *          3D polygon slicing.
 *        - True Oklab perceptual ΔE eliminates dark-area ghosting.
 *        - 4 brush archetypes (flat filbert, curved Van Gogh ribbon, chunky
 *          impasto dab, fine tapered detail), oriented along optical-flow motion
 *          at `seedUv`, 3D surface normal tangents, and each scene's conceptual
 *          flow.
 *        - Calm 2.4s paint-in transition gated by Oklab ΔE at `seedUv`.
 *   2. `painterly:finish` applies filmic shoulder, colour harmony, vignette,
 *      and title scrim BEFORE the final 3D impasto relief & varnish specular
 *      lighting so nothing sits flat on top of the painted brushstrokes.
 *
 * `uGrade`   is (darkR, darkG, darkB, devicePixelRatio).
 * `uTone`    is (peakLuminance, focusDistance, vignette, swirl).
 * `uPaint`   is (brushStrength, strokeMinPx, saturationBoost, impasto).
 * `uStyle`   is (colorBreak, frameIndex, strokeMaxPx, paintInProgress).
 * `uFlowA`   is (focusScreenX, focusScreenY, radialWeight, vortexWeight).
 * `uFlowB`   is (driftX, driftY, waveFreq, curlMix).
 * `uRefresh` is (baseRefresh, 0, 0, 0).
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

fn linearToOklab(raw: vec3<f32>) -> vec3<f32> {
  let c = max(raw, vec3<f32>(0.0)) / (vec3<f32>(1.0) + max(raw, vec3<f32>(0.0)) * 0.45);
  let l = 0.41222147 * c.r + 0.53633254 * c.g + 0.05144599 * c.b;
  let m = 0.21190350 * c.r + 0.68069955 * c.g + 0.10739696 * c.b;
  let s = 0.08830246 * c.r + 0.28171884 * c.g + 0.62997870 * c.b;
  let l_ = pow(max(l, 0.0), 1.0 / 3.0);
  let m_ = pow(max(m, 0.0), 1.0 / 3.0);
  let s_ = pow(max(s, 0.0), 1.0 / 3.0);
  return vec3<f32>(
    0.21045426 * l_ + 0.79361779 * m_ - 0.00407205 * s_,
    1.97799850 * l_ - 2.42859220 * m_ + 0.45059371 * s_,
    0.02590404 * l_ + 0.78277177 * m_ - 0.80867577 * s_
  );
}

fn oklabDist(a: vec3<f32>, b: vec3<f32>) -> f32 {
  let d = a - b;
  return length(vec3<f32>(d.x, d.y * 1.35, d.z * 1.35));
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

// Computes the stroke's orientation strictly at its seed (conceptual flow + 3D normal + contour + motion).
fn seedOrientation(
  seedUv: vec2<f32>,
  texel: vec2<f32>,
  pixelRatio: f32,
  seedLab: vec3<f32>,
  prevLab: vec3<f32>,
  swirlAmt: f32,
  isInit: bool
) -> vec2<f32> {
  let dTex = depthTexel();
  let dUv = clamp((floor(seedUv / dTex) + vec2<f32>(0.5)) * dTex, vec2<f32>(0.0), vec2<f32>(1.0));
  let p = viewPos(dUv);
  let depth = max(0.2, -p.z);
  let dt = max(texel * 1.5, dTex);
  let pR = viewPos(clamp(dUv + vec2<f32>(dt.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0)));
  let pU = viewPos(clamp(dUv + vec2<f32>(0.0, dt.y), vec2<f32>(0.0), vec2<f32>(1.0)));
  let rawN = cross(pR - p, pU - p);
  let nLen = length(rawN);
  var normalTan = vec2<f32>(1.0, 0.0);
  var hasNormal = 0.0;
  if (nLen > 1e-5 && depth < 70.0) {
    var n3 = rawN / nLen;
    if (dot(n3, normalize(-p)) < 0.0) {
      n3 = -n3;
    }
    let n2 = vec2<f32>(-n3.y, n3.x);
    let n2Len = length(n2);
    if (n2Len > 0.08) {
      normalTan = n2 / n2Len;
      hasNormal = smoothstep(0.08, 0.42, n2Len) * (1.0 - smoothstep(32.0, 68.0, depth));
    }
  }

  let stepUv = texel * pixelRatio * 2.0;
  let lR = linearToOklab(sampleColor(clamp(seedUv + vec2<f32>(stepUv.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0))).rgb).x;
  let lU = linearToOklab(sampleColor(clamp(seedUv + vec2<f32>(0.0, stepUv.y), vec2<f32>(0.0), vec2<f32>(1.0))).rgb).x;
  let gx = lR - seedLab.x;
  let gy = lU - seedLab.x;
  let gradMag = length(vec2<f32>(gx, gy));
  var contourTan = vec2<f32>(1.0, 0.0);
  if (gradMag > 1e-4) {
    contourTan = vec2<f32>(-gy, gx) / gradMag;
  }

  let sceneDir = conceptualFlow(seedUv, fx.uFlowA, fx.uFlowB);
  let surfDir = blendTangent(sceneDir, normalTan, hasNormal * clamp(1.0 - swirlAmt * 0.30, 0.25, 0.85));
  let edgeStr = smoothstep(0.025, 0.16, gradMag);
  var dir = blendTangent(surfDir, contourTan, edgeStr * 0.65);

  if (!isInit && gradMag > 0.015) {
    let diff = oklabDist(seedLab, prevLab);
    let it = seedLab.x - prevLab.x;
    if (abs(it) > 0.02) {
      let flowVec = -vec2<f32>(gx, gy) * (it / (gradMag * gradMag + 0.002));
      let fLen = length(flowVec);
      if (fLen > 0.05) {
        let motionW = smoothstep(0.06, 0.20, diff) * smoothstep(0.05, 0.45, fLen);
        dir = blendTangent(dir, flowVec / fLen, motionW * 0.82);
      }
    }
  }
  return dir;
}

struct StrokeHit {
  color: vec3<f32>,
  alpha: f32,
  height: f32,
  hash: f32,
}

// Evaluates a fixed uniform stroke grid where EVERY property (fire gate, pigment, direction,
// archetype, and depth layering) is computed at seedUv — zero pixel-space edge slicing.
fn evalSeedGrid(
  cssPx: vec2<f32>,
  texel: vec2<f32>,
  pixelRatio: f32,
  cellPx: f32,
  salt: vec2<f32>,
  mode: f32,
  paintIn: f32,
  baseRate: f32,
  swirlAmt: f32,
  focus: f32,
  detailOnly: bool
) -> StrokeHit {
  let shift = (hash22(salt * 0.37) - vec2<f32>(0.5)) * cellPx;
  let shifted = cssPx + shift;
  let baseCell = floor(shifted / cellPx);
  let isInit = mode < 0.5;
  let isPaintIn = mode > 0.5 && mode < 1.5;

  var bestCol = vec3<f32>(0.0);
  var bestAlpha = 0.0;
  var bestHeight = 0.0;
  var bestHash = 0.5;
  var bestOrder = -1e6;

  for (var oy = -1; oy <= 1; oy++) {
    for (var ox = -1; ox <= 1; ox++) {
      let id = baseCell + vec2<f32>(f32(ox), f32(oy));
      let rnd = hash22(id + salt);
      let seedPx = (id + 0.14 + rnd * 0.72) * cellPx - shift;
      let delta = cssPx - seedPx;
      // Fast bounding-radius reject before any texture reads.
      let maxReach = cellPx * 2.55;
      if (dot(delta, delta) > maxReach * maxReach) {
        continue;
      }

      let h2 = hash21(id + salt * 1.73 + vec2<f32>(13.7, 29.3));
      let h3 = hash21(id + salt * 2.19 + vec2<f32>(47.1, 7.9));
      let seedUv = clamp(seedPx * pixelRatio * texel, vec2<f32>(0.0), vec2<f32>(1.0));
      let seedCol = sampleColor(seedUv).rgb;
      let seedLab = linearToOklab(seedCol);
      let seedDepth = linearDepth(sampleDepth(seedUv));

      if (detailOnly) {
        let nearFocus = 1.0 - smoothstep(3.5, 15.0, abs(seedDepth - focus));
        let fgKeep = clamp((nearFocus * 0.92 + 0.08) * fx.uRefresh.z, 0.0, 1.0);
        if (h2 > fgKeep) {
          continue;
        }
      }

      // Evaluate Oklab repaint demand strictly at seedUv so strokes never get sliced by uv.
      let prevLab = linearToOklab(sampleColor2(seedUv).rgb);
      let seedDiff = oklabDist(seedLab, prevLab);
      let deltaLo = fx.uRefresh.y;
      var paintStrength = 1.0;
      if (isPaintIn) {
        let needsPaint = smoothstep(deltaLo * 0.55, deltaLo * 1.75, seedDiff);
        if (needsPaint <= 0.01) {
          continue;
        }
        let stage = clamp(paintIn, 0.0, 1.0);
        let sweep = vnoise(seedUv * vec2<f32>(3.2, 2.2) + vec2<f32>(1.7, 4.3));
        let waveMask = smoothstep(sweep * 0.55 - 0.10, sweep * 0.55 + 0.32, stage);
        let finishBoost = smoothstep(0.75, 0.98, stage) * 0.55;
        let cov = clamp(((0.06 + stage * 0.22) * waveMask + finishBoost) * needsPaint, 0.0, 0.96);
        if (h2 > cov) {
          continue;
        }
        paintStrength = mix(0.78, 0.98, stage);
      } else if (!isInit) {
        let demand = smoothstep(deltaLo, deltaLo * 2.8, seedDiff);
        let strong = smoothstep(deltaLo * 2.2, deltaLo * 4.5, seedDiff);
        let cov = clamp(baseRate + demand * 0.74 + strong * 0.24, 0.0, 0.98);
        if (h2 > cov) {
          continue;
        }
        paintStrength = mix(0.50, 0.96, max(demand, strong));
      }

      // 4 brush archetypes, all purely seed-determined.
      var lenMul = 1.35;
      var widMul = 0.56;
      var curve = 0.0;
      var squareness = 2.0;
      var bristleFreq = 16.0;
      var rimBoost = 0.35;
      if (h3 < 0.28) {
        lenMul = 1.45 + rnd.x * 0.50;
        widMul = 0.74 + rnd.y * 0.26;
        squareness = 3.2;
        bristleFreq = 20.0;
        rimBoost = 0.42;
      } else if (h3 < 0.60) {
        lenMul = 1.95 + rnd.x * 0.70;
        widMul = 0.48 + rnd.y * 0.18;
        curve = (rnd.x - 0.5) * 0.68;
        squareness = 2.2;
        bristleFreq = 17.0;
        rimBoost = 0.38;
      } else if (h3 < 0.82) {
        lenMul = 0.95 + rnd.x * 0.40;
        widMul = 0.60 + rnd.y * 0.24;
        squareness = 2.8;
        bristleFreq = 11.0;
        rimBoost = 0.60;
      } else {
        lenMul = 1.28 + rnd.x * 0.45;
        widMul = 0.38 + rnd.y * 0.14;
        curve = (rnd.y - 0.5) * 0.32;
        squareness = 1.8;
        bristleFreq = 24.0;
        rimBoost = 0.26;
      }

      let dir = seedOrientation(seedUv, texel, pixelRatio, seedLab, prevLab, swirlAmt, isInit);
      let jitter = (rnd.y - 0.5) * 0.26;
      let cj = cos(jitter);
      let sj = sin(jitter);
      let t = vec2<f32>(dir.x * cj - dir.y * sj, dir.x * sj + dir.y * cj);
      let n = vec2<f32>(-t.y, t.x);
      let along = dot(delta, t) / (cellPx * lenMul);
      let acrossRaw = dot(delta, n) / (cellPx * widMul);
      let across = acrossRaw - curve * along * along;
      let taper = 1.0 - 0.18 * along * along;
      let ax = abs(along);
      let ay = abs(across) / max(taper, 0.55);
      let shape = pow(pow(ax, squareness) + pow(ay, squareness), 2.0 / squareness);

      let soft = fx.uRefresh.w;
      let bPhase = across * bristleFreq + h2 * 37.0 + sin(along * 4.2 + h3 * 9.0) * 0.7;
      let bristle = sin(bPhase) * 0.5 + sin(bPhase * 2.17 + 1.4) * 0.28;
      let dryEdge = 1.0 - smoothstep(0.68 - soft * 0.34 + bristle * (0.12 + soft * 0.10), 1.02 + soft * 0.24 + bristle * 0.12, shape);
      if (dryEdge <= 0.02) {
        continue;
      }

      // Painter's-algorithm depth layering: foreground strokes naturally paint over background strokes.
      let depthPriority = 1.0 / (1.0 + seedDepth * 0.14);
      let order = depthPriority * 2.4 + h2 * 0.65 + dryEdge * 0.25;
      if (order > bestOrder) {
        bestOrder = order;
        bestCol = seedCol;
        bestAlpha = dryEdge * paintStrength;
        let r = sqrt(max(shape, 1e-4));
        let dome = max(0.0, 1.0 - shape);
        let rim = exp(-pow(r - 0.78, 2.0) * 18.0) * rimBoost;
        bestHeight = clamp(0.18 + dome * 0.44 + rim + bristle * 0.16 * (0.45 + 0.55 * dome), 0.0, 1.25);
        bestHash = h3;
      }
    }
  }

  var out: StrokeHit;
  out.color = bestCol;
  out.alpha = bestAlpha;
  out.height = bestHeight;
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
  let swirlAmt = fx.uTone.w;
  let strokeMin = fx.uPaint.y;
  let colorBreak = fx.uStyle.x;
  let frameIndex = fx.uStyle.y;
  let strokeMax = max(strokeMin + 1.0, fx.uStyle.z);
  let paintIn = fx.uStyle.w;
  let baseRate = fx.uRefresh.x;

  let prevCanvas = sampleColor2(uv);
  let cssPx = uv / texel / pixelRatio;
  let isInit = frameIndex < 0.5;
  let isPaintIn = !isInit && paintIn < 0.999;
  let mode = select(select(2.0, 1.0, isPaintIn), 0.0, isInit);
  let fSalt = vec2<f32>(fract(frameIndex * 0.1731) * 97.3, fract(frameIndex * 0.3197) * 83.1);

  var paintRgb = prevCanvas.rgb;
  var paintH = prevCanvas.a;

  if (isInit) {
    // Frame 0: fixed broad coat (strokeMax) + fixed detail coat (strokeMin) for focal foreground.
    let ground = fx.uGrade.rgb * 0.75 + vec3<f32>(0.014, 0.012, 0.010);
    paintRgb = ground;
    paintH = 0.15;
    let broad = evalSeedGrid(cssPx, texel, pixelRatio, strokeMax, vec2<f32>(11.3, 27.9), 0.0, 1.0, 1.0, swirlAmt, focus, false);
    if (broad.alpha > 0.01) {
      let c1 = applyBrokenColor(broad.color, broad.hash, colorBreak);
      paintRgb = mix(paintRgb, c1, smoothstep(0.0, 0.32, broad.alpha));
      paintH = broad.height;
    }
    let midCell = mix(strokeMin, strokeMax, 0.45);
    let mid = evalSeedGrid(cssPx, texel, pixelRatio, midCell, vec2<f32>(43.7, 61.1), 0.0, 1.0, 1.0, swirlAmt, focus, false);
    if (mid.alpha > 0.01) {
      let cM = applyBrokenColor(mid.color, mid.hash, colorBreak);
      paintRgb = mix(paintRgb, cM, mid.alpha * 0.85);
      paintH = mix(paintH, mid.height, mid.alpha * 0.85);
    }
    let detail = evalSeedGrid(cssPx, texel, pixelRatio, strokeMin, vec2<f32>(73.1, 41.7), 0.0, 1.0, 1.0, swirlAmt, focus, true);
    if (detail.alpha > 0.01) {
      let c2 = applyBrokenColor(detail.color, detail.hash, colorBreak);
      paintRgb = mix(paintRgb, c2, detail.alpha * 0.94);
      paintH = mix(paintH, detail.height, detail.alpha * 0.94);
    }
  } else {
    // Alternate/layer broad strokes and foreground detail strokes on fixed grids.
    let broadCell = select(mix(strokeMin, strokeMax, 0.75), mix(strokeMax, mix(strokeMin, strokeMax, 0.55), paintIn), isPaintIn);
    let broad = evalSeedGrid(cssPx, texel, pixelRatio, broadCell, fSalt, mode, paintIn, baseRate, swirlAmt, focus, false);
    if (broad.alpha > 0.02) {
      let c1 = applyBrokenColor(broad.color, broad.hash, colorBreak);
      paintRgb = mix(paintRgb, c1, broad.alpha);
      paintH = mix(paintH, broad.height, broad.alpha);
    }
    if (!isPaintIn || paintIn > 0.38) {
      let detail = evalSeedGrid(cssPx, texel, pixelRatio, strokeMin, fSalt + vec2<f32>(31.7, 59.3), mode, paintIn, baseRate * 0.6, swirlAmt, focus, true);
      if (detail.alpha > 0.02) {
        let c2 = applyBrokenColor(detail.color, detail.hash, colorBreak);
        paintRgb = mix(paintRgb, c2, detail.alpha);
        paintH = mix(paintH, detail.height, detail.alpha);
      }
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

vec3 linearToOklab(vec3 raw) {
  vec3 c = max(raw, vec3(0.0)) / (vec3(1.0) + max(raw, vec3(0.0)) * 0.45);
  float l = 0.41222147 * c.r + 0.53633254 * c.g + 0.05144599 * c.b;
  float m = 0.21190350 * c.r + 0.68069955 * c.g + 0.10739696 * c.b;
  float s = 0.08830246 * c.r + 0.28171884 * c.g + 0.62997870 * c.b;
  float l_ = pow(max(l, 0.0), 1.0 / 3.0);
  float m_ = pow(max(m, 0.0), 1.0 / 3.0);
  float s_ = pow(max(s, 0.0), 1.0 / 3.0);
  return vec3(
    0.21045426 * l_ + 0.79361779 * m_ - 0.00407205 * s_,
    1.97799850 * l_ - 2.42859220 * m_ + 0.45059371 * s_,
    0.02590404 * l_ + 0.78277177 * m_ - 0.80867577 * s_
  );
}

float oklabDist(vec3 a, vec3 b) {
  vec3 d = a - b;
  return length(vec3(d.x, d.y * 1.35, d.z * 1.35));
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

vec2 seedOrientation(
  vec2 seedUv,
  vec2 texel,
  float pixelRatio,
  vec3 seedLab,
  vec3 prevLab,
  float swirlAmt,
  bool isInit
) {
  vec2 dTex = depthTexel();
  vec2 dUv = clamp((floor(seedUv / dTex) + vec2(0.5)) * dTex, vec2(0.0), vec2(1.0));
  vec3 p = viewPos(dUv);
  float depth = max(0.2, -p.z);
  vec2 dt = max(texel * 1.5, dTex);
  vec3 pR = viewPos(clamp(dUv + vec2(dt.x, 0.0), vec2(0.0), vec2(1.0)));
  vec3 pU = viewPos(clamp(dUv + vec2(0.0, dt.y), vec2(0.0), vec2(1.0)));
  vec3 rawN = cross(pR - p, pU - p);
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

  vec2 stepUv = texel * pixelRatio * 2.0;
  float lR = linearToOklab(sampleColor(clamp(seedUv + vec2(stepUv.x, 0.0), vec2(0.0), vec2(1.0))).rgb).x;
  float lU = linearToOklab(sampleColor(clamp(seedUv + vec2(0.0, stepUv.y), vec2(0.0), vec2(1.0))).rgb).x;
  float gx = lR - seedLab.x;
  float gy = lU - seedLab.x;
  float gradMag = length(vec2(gx, gy));
  vec2 contourTan = vec2(1.0, 0.0);
  if (gradMag > 1e-4) {
    contourTan = vec2(-gy, gx) / gradMag;
  }

  vec2 sceneDir = conceptualFlow(seedUv, uFlowA, uFlowB);
  vec2 surfDir = blendTangent(sceneDir, normalTan, hasNormal * clamp(1.0 - swirlAmt * 0.30, 0.25, 0.85));
  float edgeStr = smoothstep(0.025, 0.16, gradMag);
  vec2 dir = blendTangent(surfDir, contourTan, edgeStr * 0.65);

  if (!isInit && gradMag > 0.015) {
    float diff = oklabDist(seedLab, prevLab);
    float it = seedLab.x - prevLab.x;
    if (abs(it) > 0.02) {
      vec2 flowVec = -vec2(gx, gy) * (it / (gradMag * gradMag + 0.002));
      float fLen = length(flowVec);
      if (fLen > 0.05) {
        float motionW = smoothstep(0.06, 0.20, diff) * smoothstep(0.05, 0.45, fLen);
        dir = blendTangent(dir, flowVec / fLen, motionW * 0.82);
      }
    }
  }
  return dir;
}

struct StrokeHit {
  vec3 color;
  float alpha;
  float height;
  float hash;
};

StrokeHit evalSeedGrid(
  vec2 cssPx,
  vec2 texel,
  float pixelRatio,
  float cellPx,
  vec2 salt,
  float mode,
  float paintIn,
  float baseRate,
  float swirlAmt,
  float focus,
  bool detailOnly
) {
  vec2 shift = (hash22(salt * 0.37) - vec2(0.5)) * cellPx;
  vec2 shifted = cssPx + shift;
  vec2 baseCell = floor(shifted / cellPx);
  bool isInit = mode < 0.5;
  bool isPaintIn = mode > 0.5 && mode < 1.5;

  vec3 bestCol = vec3(0.0);
  float bestAlpha = 0.0;
  float bestHeight = 0.0;
  float bestHash = 0.5;
  float bestOrder = -1e6;

  for (int oy = -1; oy <= 1; oy++) {
    for (int ox = -1; ox <= 1; ox++) {
      vec2 id = baseCell + vec2(float(ox), float(oy));
      vec2 rnd = hash22(id + salt);
      vec2 seedPx = (id + 0.14 + rnd * 0.72) * cellPx - shift;
      vec2 delta = cssPx - seedPx;
      float maxReach = cellPx * 2.55;
      if (dot(delta, delta) > maxReach * maxReach) {
        continue;
      }

      float h2 = hash21(id + salt * 1.73 + vec2(13.7, 29.3));
      float h3 = hash21(id + salt * 2.19 + vec2(47.1, 7.9));
      vec2 seedUv = clamp(seedPx * pixelRatio * texel, vec2(0.0), vec2(1.0));
      vec3 seedCol = sampleColor(seedUv).rgb;
      vec3 seedLab = linearToOklab(seedCol);
      float seedDepth = linearDepth(sampleDepth(seedUv));

      if (detailOnly) {
        float nearFocus = 1.0 - smoothstep(3.5, 15.0, abs(seedDepth - focus));
        float fgKeep = clamp((nearFocus * 0.92 + 0.08) * uRefresh.z, 0.0, 1.0);
        if (h2 > fgKeep) {
          continue;
        }
      }

      vec3 prevLab = linearToOklab(sampleColor2(seedUv).rgb);
      float seedDiff = oklabDist(seedLab, prevLab);
      float deltaLo = uRefresh.y;
      float paintStrength = 1.0;
      if (isPaintIn) {
        float needsPaint = smoothstep(deltaLo * 0.55, deltaLo * 1.75, seedDiff);
        if (needsPaint <= 0.01) {
          continue;
        }
        float stage = clamp(paintIn, 0.0, 1.0);
        float sweep = vnoise(seedUv * vec2(3.2, 2.2) + vec2(1.7, 4.3));
        float waveMask = smoothstep(sweep * 0.55 - 0.10, sweep * 0.55 + 0.32, stage);
        float finishBoost = smoothstep(0.75, 0.98, stage) * 0.55;
        float cov = clamp(((0.06 + stage * 0.22) * waveMask + finishBoost) * needsPaint, 0.0, 0.96);
        if (h2 > cov) {
          continue;
        }
        paintStrength = mix(0.78, 0.98, stage);
      } else if (!isInit) {
        float demand = smoothstep(deltaLo, deltaLo * 2.8, seedDiff);
        float strong = smoothstep(deltaLo * 2.2, deltaLo * 4.5, seedDiff);
        float cov = clamp(baseRate + demand * 0.74 + strong * 0.24, 0.0, 0.98);
        if (h2 > cov) {
          continue;
        }
        paintStrength = mix(0.50, 0.96, max(demand, strong));
      }

      float lenMul = 1.35;
      float widMul = 0.56;
      float curve = 0.0;
      float squareness = 2.0;
      float bristleFreq = 16.0;
      float rimBoost = 0.35;
      if (h3 < 0.28) {
        lenMul = 1.45 + rnd.x * 0.50;
        widMul = 0.74 + rnd.y * 0.26;
        squareness = 3.2;
        bristleFreq = 20.0;
        rimBoost = 0.42;
      } else if (h3 < 0.60) {
        lenMul = 1.95 + rnd.x * 0.70;
        widMul = 0.48 + rnd.y * 0.18;
        curve = (rnd.x - 0.5) * 0.68;
        squareness = 2.2;
        bristleFreq = 17.0;
        rimBoost = 0.38;
      } else if (h3 < 0.82) {
        lenMul = 0.95 + rnd.x * 0.40;
        widMul = 0.60 + rnd.y * 0.24;
        squareness = 2.8;
        bristleFreq = 11.0;
        rimBoost = 0.60;
      } else {
        lenMul = 1.28 + rnd.x * 0.45;
        widMul = 0.38 + rnd.y * 0.14;
        curve = (rnd.y - 0.5) * 0.32;
        squareness = 1.8;
        bristleFreq = 24.0;
        rimBoost = 0.26;
      }

      vec2 dir = seedOrientation(seedUv, texel, pixelRatio, seedLab, prevLab, swirlAmt, isInit);
      float jitter = (rnd.y - 0.5) * 0.26;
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

      float soft = uRefresh.w;
      float bPhase = across * bristleFreq + h2 * 37.0 + sin(along * 4.2 + h3 * 9.0) * 0.7;
      float bristle = sin(bPhase) * 0.5 + sin(bPhase * 2.17 + 1.4) * 0.28;
      float dryEdge = 1.0 - smoothstep(0.68 - soft * 0.34 + bristle * (0.12 + soft * 0.10), 1.02 + soft * 0.24 + bristle * 0.12, shape);
      if (dryEdge <= 0.02) {
        continue;
      }

      float depthPriority = 1.0 / (1.0 + seedDepth * 0.14);
      float order = depthPriority * 2.4 + h2 * 0.65 + dryEdge * 0.25;
      if (order > bestOrder) {
        bestOrder = order;
        bestCol = seedCol;
        bestAlpha = dryEdge * paintStrength;
        float r = sqrt(max(shape, 1e-4));
        float dome = max(0.0, 1.0 - shape);
        float rim = exp(-pow(r - 0.78, 2.0) * 18.0) * rimBoost;
        bestHeight = clamp(0.18 + dome * 0.44 + rim + bristle * 0.16 * (0.45 + 0.55 * dome), 0.0, 1.25);
        bestHash = h3;
      }
    }
  }

  StrokeHit res;
  res.color = bestCol;
  res.alpha = bestAlpha;
  res.height = bestHeight;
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
  float swirlAmt = uTone.w;
  float strokeMin = uPaint.y;
  float colorBreak = uStyle.x;
  float frameIndex = uStyle.y;
  float strokeMax = max(strokeMin + 1.0, uStyle.z);
  float paintIn = uStyle.w;
  float baseRate = uRefresh.x;

  vec4 prevCanvas = sampleColor2(uv);
  vec2 cssPx = uv / texel / pixelRatio;
  bool isInit = frameIndex < 0.5;
  bool isPaintIn = !isInit && paintIn < 0.999;
  float mode = isInit ? 0.0 : (isPaintIn ? 1.0 : 2.0);
  vec2 fSalt = vec2(fract(frameIndex * 0.1731) * 97.3, fract(frameIndex * 0.3197) * 83.1);

  vec3 paintRgb = prevCanvas.rgb;
  float paintH = prevCanvas.a;

  if (isInit) {
    vec3 ground = uGrade.rgb * 0.75 + vec3(0.014, 0.012, 0.010);
    paintRgb = ground;
    paintH = 0.15;
    StrokeHit broad = evalSeedGrid(cssPx, texel, pixelRatio, strokeMax, vec2(11.3, 27.9), 0.0, 1.0, 1.0, swirlAmt, focus, false);
    if (broad.alpha > 0.01) {
      vec3 c1 = applyBrokenColor(broad.color, broad.hash, colorBreak);
      paintRgb = mix(paintRgb, c1, smoothstep(0.0, 0.32, broad.alpha));
      paintH = broad.height;
    }
    float midCell = mix(strokeMin, strokeMax, 0.45);
    StrokeHit mid = evalSeedGrid(cssPx, texel, pixelRatio, midCell, vec2(43.7, 61.1), 0.0, 1.0, 1.0, swirlAmt, focus, false);
    if (mid.alpha > 0.01) {
      vec3 cM = applyBrokenColor(mid.color, mid.hash, colorBreak);
      paintRgb = mix(paintRgb, cM, mid.alpha * 0.85);
      paintH = mix(paintH, mid.height, mid.alpha * 0.85);
    }
    StrokeHit detail = evalSeedGrid(cssPx, texel, pixelRatio, strokeMin, vec2(73.1, 41.7), 0.0, 1.0, 1.0, swirlAmt, focus, true);
    if (detail.alpha > 0.01) {
      vec3 c2 = applyBrokenColor(detail.color, detail.hash, colorBreak);
      paintRgb = mix(paintRgb, c2, detail.alpha * 0.94);
      paintH = mix(paintH, detail.height, detail.alpha * 0.94);
    }
  } else {
    float broadCell = isPaintIn ? mix(strokeMax, mix(strokeMin, strokeMax, 0.55), paintIn) : mix(strokeMin, strokeMax, 0.75);
    StrokeHit broad = evalSeedGrid(cssPx, texel, pixelRatio, broadCell, fSalt, mode, paintIn, baseRate, swirlAmt, focus, false);
    if (broad.alpha > 0.02) {
      vec3 c1 = applyBrokenColor(broad.color, broad.hash, colorBreak);
      paintRgb = mix(paintRgb, c1, broad.alpha);
      paintH = mix(paintH, broad.height, broad.alpha);
    }
    if (!isPaintIn || paintIn > 0.38) {
      StrokeHit detail = evalSeedGrid(cssPx, texel, pixelRatio, strokeMin, fSalt + vec2(31.7, 59.3), mode, paintIn, baseRate * 0.6, swirlAmt, focus, true);
      if (detail.alpha > 0.02) {
        vec3 c2 = applyBrokenColor(detail.color, detail.hash, colorBreak);
        paintRgb = mix(paintRgb, c2, detail.alpha);
        paintH = mix(paintH, detail.height, detail.alpha);
      }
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
  let painted = mix(vec3<f32>(dot(tinted, luma)), tinted, saturation);

  let corner = length((uv - 0.5) * vec2<f32>(1.0, 0.8)) * 1.6;
  let dark = fx.uGrade.rgb;
  let topBand = smoothstep(0.0, 0.24, uv.y);
  let titleEllipse = length(vec2<f32>((uv.x - 0.5) * 1.9, max(0.0, uv.y - 0.14) * 3.8));
  let titleScrim = mix(0.46, 1.0, smoothstep(0.35, 1.05, titleEllipse));
  let framed = mix(dark, mix(painted, dark, smoothstep(0.54, 1.18, corner) * vignetteAmt), mix(0.24, 1.0, topBand) * titleScrim);

  // Impasto relief lighting runs last so nothing sits flat on top of the painted brushstrokes.
  let stepUv = texel * pixelRatio;
  let hR = sampleColor2(clamp(uv + vec2<f32>(stepUv.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0))).a;
  let hL = sampleColor2(clamp(uv - vec2<f32>(stepUv.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0))).a;
  let hU = sampleColor2(clamp(uv + vec2<f32>(0.0, stepUv.y), vec2<f32>(0.0), vec2<f32>(1.0))).a;
  let hD = sampleColor2(clamp(uv - vec2<f32>(0.0, stepUv.y), vec2<f32>(0.0), vec2<f32>(1.0))).a;
  let cssPx = uv / texel / pixelRatio;
  let weaveGrad = vec2<f32>(cos(cssPx.x * 2.1) * sin(cssPx.y * 2.1), sin(cssPx.x * 2.1) * cos(cssPx.y * 2.1)) * 0.06;
  let framedLuma = dot(framed, luma);
  let reliefMask = brushMix * impastoAmt * smoothstep(0.008, 0.09, framedLuma) * (1.0 - smoothstep(1.1, 2.4, framedLuma));
  let bump = (vec2<f32>(hR - hL, hU - hD) * 2.1 + weaveGrad) * reliefMask;
  let surfN = normalize(vec3<f32>(-bump.x, -bump.y, 1.0));
  let lightDir = normalize(vec3<f32>(-0.46, -0.60, 0.65));
  let halfDir = normalize(lightDir + vec3<f32>(0.0, 0.0, 1.0));
  let ndl = clamp(dot(surfN, lightDir), 0.0, 1.0);
  let diffuseRelief = mix(1.0, 0.80 + 0.34 * ndl, clamp(reliefMask * 0.78, 0.0, 0.96));
  let varnishSpec = pow(max(dot(surfN, halfDir), 0.0), 28.0) * 0.16 * clamp(reliefMask, 0.0, 1.6);
  return vec4<f32>(framed * diffuseRelief + vec3<f32>(1.0, 0.96, 0.88) * varnishSpec, 1.0);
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

  float corner = length((uv - 0.5) * vec2(1.0, 0.8)) * 1.6;
  vec3 dark = uGrade.rgb;
  float topBand = smoothstep(0.0, 0.24, uv.y);
  float titleEllipse = length(vec2((uv.x - 0.5) * 1.9, max(0.0, uv.y - 0.14) * 3.8));
  float titleScrim = mix(0.46, 1.0, smoothstep(0.35, 1.05, titleEllipse));
  vec3 framed = mix(dark, mix(painted, dark, smoothstep(0.54, 1.18, corner) * vignetteAmt), mix(0.24, 1.0, topBand) * titleScrim);

  vec2 stepUv = texel * pixelRatio;
  float hR = sampleColor2(clamp(uv + vec2(stepUv.x, 0.0), vec2(0.0), vec2(1.0))).a;
  float hL = sampleColor2(clamp(uv - vec2(stepUv.x, 0.0), vec2(0.0), vec2(1.0))).a;
  float hU = sampleColor2(clamp(uv + vec2(0.0, stepUv.y), vec2(0.0), vec2(1.0))).a;
  float hD = sampleColor2(clamp(uv - vec2(0.0, stepUv.y), vec2(0.0), vec2(1.0))).a;
  vec2 cssPx = uv / texel / pixelRatio;
  vec2 weaveGrad = vec2(cos(cssPx.x * 2.1) * sin(cssPx.y * 2.1), sin(cssPx.x * 2.1) * cos(cssPx.y * 2.1)) * 0.06;
  float framedLuma = dot(framed, luma);
  float reliefMask = brushMix * impastoAmt * smoothstep(0.008, 0.09, framedLuma) * (1.0 - smoothstep(1.1, 2.4, framedLuma));
  vec2 bump = (vec2(hR - hL, hU - hD) * 2.1 + weaveGrad) * reliefMask;
  vec3 surfN = normalize(vec3(-bump.x, -bump.y, 1.0));
  vec3 lightDir = normalize(vec3(-0.46, -0.60, 0.65));
  vec3 halfDir = normalize(lightDir + vec3(0.0, 0.0, 1.0));
  float ndl = clamp(dot(surfN, lightDir), 0.0, 1.0);
  float diffuseRelief = mix(1.0, 0.80 + 0.34 * ndl, clamp(reliefMask * 0.78, 0.0, 0.96));
  float varnishSpec = pow(max(dot(surfN, halfDir), 0.0), 28.0) * 0.16 * clamp(reliefMask, 0.0, 1.6);
  return vec4(framed * diffuseRelief + vec3(1.0, 0.96, 0.88) * varnishSpec, 1.0);
}
`,
};

/** Paints seed-invariant, depth-layered, motion- and normal-aligned brushstrokes onto a persistent canvas. */
export default class PainterlyEffect extends PostEffect {
  protected override readonly uniforms = new UniformGroup({
    uGrade: { value: new Float32Array([0, 0, 0, 1]), type: "vec4<f32>" },
    uTone: { value: new Float32Array([0.96, 8.5, 0.46, 1.6]), type: "vec4<f32>" },
    uPaint: { value: new Float32Array([1, 6, 0.44, 0.7]), type: "vec4<f32>" },
    uStyle: { value: new Float32Array([1.1, 0, 24, 1]), type: "vec4<f32>" },
    uFlowA: { value: new Float32Array([0.5, 0.45, 0.3, 0.4]), type: "vec4<f32>" },
    uFlowB: { value: new Float32Array([0.6, -0.15, 0.4, 0.5]), type: "vec4<f32>" },
    uRefresh: { value: new Float32Array([0.008, 0.08, 0.7, 0.65]), type: "vec4<f32>" },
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
    this.writeLane(this.uniforms, "uStyle", 3, 1);
  }

  /** Sets the paint-in transition progress (0..1; 1 = steady-state normal overpainting). */
  setPaintIn(progress: number) {
    this.writeLane(this.uniforms, "uStyle", 3, Math.max(0, Math.min(1, progress)));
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

  /** Sets corner vignette strength (0 disables vignette; default 0.46). */
  setVignette(vignette: number) {
    this.writeLane(this.uniforms, "uTone", 2, Math.max(0, Math.min(1, vignette)));
  }

  /** Sets conceptual flow / curl swirl strength (default 1.6). */
  setSwirl(swirl: number) {
    this.writeLane(this.uniforms, "uTone", 3, Math.max(0, swirl));
  }

  /** Sets overall painterly brushstroke blend (0 = raw 3D, 1 = pure strokes; default 1.0). */
  setBrushStrength(strength: number) {
    this.writeLane(this.uniforms, "uPaint", 0, Math.max(0, Math.min(1, strength)));
  }

  /** Sets the minimum and maximum stroke cell sizes in CSS pixels (default 6px..24px). */
  setStrokeRange(minPx: number, maxPx: number) {
    const lo = Math.max(2, minPx);
    const hi = Math.max(lo + 1, maxPx);
    this.writeLane(this.uniforms, "uPaint", 1, lo);
    this.writeLane(this.uniforms, "uStyle", 2, hi);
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

  /** Sets the midtone painterly saturation boost (default 0.44). */
  setSaturationBoost(boost: number) {
    this.writeLane(this.uniforms, "uPaint", 2, Math.max(0, boost));
  }

  /** Sets the 3D lit impasto relief and oil-varnish specular intensity (default 0.7). */
  setImpasto(impasto: number) {
    this.writeLane(this.uniforms, "uPaint", 3, Math.max(0, impasto));
  }

  /** Sets Van Gogh broken-colour per-stroke pigment/temperature variation (default 1.1). */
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
