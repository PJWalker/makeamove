/* eslint-disable @typescript-eslint/no-magic-numbers, import/avoid-importing-barrel-files, max-lines */
import { FullscreenPass, PostEffect, passthroughFragment } from "@pixi/3d";
import type { EffectFragment, EffectIO, RenderGraph, RenderSession } from "@pixi/3d";
import { RenderTexture, UniformGroup } from "pixi.js";
import HistoryLoadPass from "./backdropHistoryPass";
import type { SceneFlow } from "./backdropParams";
import type { Vec3 } from "./diorama/kit";

/*
 * Animated oil-brushstroke overpainting renderer (last pass of backdropGrade.ts):
 *   1. `painterly:overpaint` maintains a persistent canvas (RGB = linear oil
 *      paint, A = stacked impasto height) via HistoryLoadPass + passthrough save.
 *        - Multi-frame animated strokes: each grid cell runs on a time-staggered
 *          6-frame epoch `(id, epoch)` so each stroke keeps a fixed seed, width,
 *          pigment, and curved path while its brush head sweeps from tail to tip
 *          across 6 frames instead of popping in all at once.
 *        - Detail-adaptive stroke width (seed-invariant): probes Oklab colour
 *          and depth variance around `seedUv` so strokes are wide (`strokeMax`)
 *          in low-detail skies/water/walls and narrow (`strokeMin`) on detailed
 *          characters and silhouettes, with zero 1px edge slicing.
 *        - Follows colour flow + conceptual swirl + 3D normals + motion, curving
 *          the stroke spine smoothly along the flow field.
 *        - Continues along its spine until the underlying scene colour becomes
 *          clearly inappropriate (Oklab ΔE) or the brush runs out of paint
 *          (natural dry-brush bristle taper).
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
 * `uRefresh` is (baseRefresh, repaintDelta, detailMix, edgeSoftness).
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

// Returns (dir.x, dir.y, localDetail [0..1]) evaluated strictly at seedUv.
fn seedFlowAndDetail(
  seedUv: vec2<f32>,
  texel: vec2<f32>,
  pixelRatio: f32,
  seedLab: vec3<f32>,
  prevLab: vec3<f32>,
  swirlAmt: f32,
  isInit: bool
) -> vec3<f32> {
  // Colour-contour tangent & local detail from Oklab differences around seedUv.
  let stepUv = texel * pixelRatio * 3.0;
  let labR = linearToOklab(sampleColor(clamp(seedUv + vec2<f32>(stepUv.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0))).rgb);
  let labL = linearToOklab(sampleColor(clamp(seedUv - vec2<f32>(stepUv.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0))).rgb);
  let labU = linearToOklab(sampleColor(clamp(seedUv + vec2<f32>(0.0, stepUv.y), vec2<f32>(0.0), vec2<f32>(1.0))).rgb);
  let labD = linearToOklab(sampleColor(clamp(seedUv - vec2<f32>(0.0, stepUv.y), vec2<f32>(0.0), vec2<f32>(1.0))).rgb);

  let dR = oklabDist(labR, seedLab);
  let dL = oklabDist(labL, seedLab);
  let dU = oklabDist(labU, seedLab);
  let dD = oklabDist(labD, seedLab);
  let localDetail = smoothstep(0.03, 0.22, (dR + dL + dU + dD) * 0.25);

  let gx = labR.x - labL.x;
  let gy = labU.x - labD.x;
  let gradMag = length(vec2<f32>(gx, gy));
  var colourTan = vec2<f32>(1.0, 0.0);
  if (gradMag > 1e-4) {
    colourTan = vec2<f32>(-gy, gx) / gradMag;
  }

  let sceneDir = conceptualFlow(seedUv, fx.uFlowA, fx.uFlowB);
  let swirlBias = clamp(swirlAmt * 0.42, 0.0, 0.85);
  let colourWeight = clamp(smoothstep(0.02, 0.16, gradMag) * (1.0 - swirlBias * 0.55), 0.0, 0.88);
  var dir = blendTangent(sceneDir, colourTan, colourWeight);

  // Align toward motion where the scene is actively moving.
  if (!isInit && gradMag > 0.018) {
    let diff = oklabDist(seedLab, prevLab);
    let it = seedLab.x - prevLab.x;
    if (abs(it) > 0.022) {
      let flowVec = -vec2<f32>(gx, gy) * (it / (gradMag * gradMag + 0.003));
      let fLen = length(flowVec);
      if (fLen > 0.05) {
        let motionW = smoothstep(0.06, 0.20, diff) * smoothstep(0.05, 0.45, fLen);
        dir = blendTangent(dir, flowVec / fLen, motionW * 0.78);
      }
    }
  }
  return vec3<f32>(dir.x, dir.y, localDetail);
}

struct StrokeHit {
  color: vec3<f32>,
  alpha: f32,
  height: f32,
  hash: f32,
}

// Evaluates time-staggered multi-frame brushstrokes on a fixed uniform grid.
// Each stroke lives for STROKE_LIFE frames, sweeping smoothly from start (u=0) to tip (u=1),
// widening in low-detail regions and narrowing in high-detail ones, bending along colour+swirl
// flow, and lifting off where the underlying scene colour becomes clearly inappropriate or paint runs out.
fn evalAnimatedGrid(
  cssPx: vec2<f32>,
  texel: vec2<f32>,
  pixelRatio: f32,
  cellPx: f32,
  frameIndex: f32,
  layerSalt: vec2<f32>,
  mode: f32,
  paintIn: f32,
  swirlAmt: f32,
  focus: f32,
  strokeMin: f32,
  strokeMax: f32,
  detailOnly: bool
) -> StrokeHit {
  let STROKE_LIFE = 6.0;
  let isInit = mode < 0.5;
  let isPaintIn = mode > 0.5 && mode < 1.5;
  let baseRate = fx.uRefresh.x;
  let deltaLo = fx.uRefresh.y;
  let detailMix = fx.uRefresh.z;
  let soft = fx.uRefresh.w;

  let baseCell = floor(cssPx / cellPx);
  var bestCol = vec3<f32>(0.0);
  var bestAlpha = 0.0;
  var bestHeight = 0.0;
  var bestHash = 0.5;
  var bestOrder = -1e6;

  for (var oy = -1; oy <= 1; oy++) {
    for (var ox = -1; ox <= 1; ox++) {
      let id = baseCell + vec2<f32>(f32(ox), f32(oy));
      // Stagger each cell's 6-frame stroke epoch so strokes animate smoothly rather than in lockstep.
      let phase0 = floor(hash21(id + layerSalt * 0.61) * STROKE_LIFE);
      let epoch = select(floor((frameIndex + phase0) / STROKE_LIFE), 0.0, isInit);
      let age = select((frameIndex + phase0) - epoch * STROKE_LIFE, 0.0, isInit);
      let epochSalt = layerSalt + vec2<f32>(fract(epoch * 0.1731) * 97.3, fract(epoch * 0.3197) * 83.1);

      let rnd = hash22(id + epochSalt);
      let seedPx = (id + 0.12 + rnd * 0.76) * cellPx;
      let delta = cssPx - seedPx;
      let maxReach = max(cellPx, strokeMax) * 2.2;
      if (dot(delta, delta) > maxReach * maxReach) {
        continue;
      }

      let h2 = hash21(id + epochSalt * 1.73 + vec2<f32>(13.7, 29.3));
      let h3 = hash21(id + epochSalt * 2.19 + vec2<f32>(47.1, 7.9));
      let seedUv = clamp(seedPx * pixelRatio * texel, vec2<f32>(0.0), vec2<f32>(1.0));
      let seedCol = sampleColor(seedUv).rgb;
      let seedLab = linearToOklab(seedCol);
      let seedDepth = linearDepth(sampleDepth(seedUv));

      if (detailOnly) {
        let nearFocus = 1.0 - smoothstep(3.5, 15.0, abs(seedDepth - focus));
        let fgKeep = clamp((nearFocus * 0.90 + 0.10) * detailMix, 0.0, 1.0);
        if (h2 > fgKeep) {
          continue;
        }
      }

      let prevLab = linearToOklab(sampleColor2(seedUv).rgb);
      let flowInfo = seedFlowAndDetail(seedUv, texel, pixelRatio, seedLab, prevLab, swirlAmt, isInit);
      let dir0 = flowInfo.xy;
      let detail = flowInfo.z;

      // 1. Wider in low-detail regions, narrower in high-detail ones (strictly seed-determined).
      let distFactor = smoothstep(2.0, 22.0, abs(seedDepth - focus));
      let lowDetail = (1.0 - detail) * mix(0.55, 1.0, distFactor);
      let baseWidthPx = mix(strokeMin * 0.42, strokeMax * 0.56, lowDetail);
      let baseLenPx = mix(strokeMin * 1.6, strokeMax * 1.9, lowDetail);

      // 4 brush archetypes modulating length, width, curvature, and bristle profile.
      var lenMul = 1.0;
      var widMul = 1.0;
      var curveBias = 0.0;
      var squareness = 2.2;
      var bristleFreq = 16.0;
      var rimBoost = 0.35;
      if (h3 < 0.28) {
        lenMul = 1.05 + rnd.x * 0.40;
        widMul = 1.15 + rnd.y * 0.35;
        squareness = 3.2;
        bristleFreq = 20.0;
        rimBoost = 0.42;
      } else if (h3 < 0.62) {
        lenMul = 1.45 + rnd.x * 0.55;
        widMul = 0.78 + rnd.y * 0.25;
        curveBias = (rnd.x - 0.5) * 0.55;
        squareness = 2.2;
        bristleFreq = 17.0;
        rimBoost = 0.38;
      } else if (h3 < 0.84) {
        lenMul = 0.72 + rnd.x * 0.30;
        widMul = 0.95 + rnd.y * 0.30;
        squareness = 2.8;
        bristleFreq = 11.0;
        rimBoost = 0.58;
      } else {
        lenMul = 0.95 + rnd.x * 0.35;
        widMul = 0.62 + rnd.y * 0.20;
        curveBias = (rnd.y - 0.5) * 0.30;
        squareness = 1.8;
        bristleFreq = 24.0;
        rimBoost = 0.26;
      }

      let halfLen = baseLenPx * lenMul * 0.5;
      let halfWid = baseWidthPx * widMul * 0.5;

      // Check Oklab difference at BOTH seed and stroke tip so an animated stroke finishes its full 6-frame sweep.
      let tipPx = seedPx + dir0 * halfLen * 0.85;
      let tipUv = clamp(tipPx * pixelRatio * texel, vec2<f32>(0.0), vec2<f32>(1.0));
      let tipDiff = oklabDist(linearToOklab(sampleColor(tipUv).rgb), linearToOklab(sampleColor2(tipUv).rgb));
      let seedDiff = max(oklabDist(seedLab, prevLab), tipDiff * 0.85);

      var paintStrength = 1.0;
      if (isPaintIn) {
        let needsPaint = smoothstep(deltaLo * 0.55, deltaLo * 1.65, seedDiff);
        if (needsPaint <= 0.01) {
          continue;
        }
        let stage = clamp(paintIn, 0.0, 1.0);
        let sweep = vnoise(seedUv * vec2<f32>(3.0, 2.0) + vec2<f32>(1.7, 4.3));
        let waveMask = smoothstep(sweep * 0.55 - 0.12, sweep * 0.55 + 0.30, stage);
        let finishBoost = smoothstep(0.76, 0.98, stage) * 0.55;
        let cov = clamp(((0.18 + stage * 0.36) * waveMask + finishBoost) * needsPaint, 0.0, 0.96);
        if (h2 > cov) {
          continue;
        }
        paintStrength = mix(0.75, 0.96, stage);
      } else if (!isInit) {
        let demand = smoothstep(deltaLo, deltaLo * 2.6, seedDiff);
        let strong = smoothstep(deltaLo * 2.0, deltaLo * 4.2, seedDiff);
        // Scale baseRate by STROKE_LIFE so per-second refresh stays gentle and flicker-free.
        let cov = clamp(baseRate * 1.5 + demand * 0.72 + strong * 0.25, 0.0, 0.98);
        if (h2 > cov) {
          continue;
        }
        paintStrength = mix(0.55, 0.96, max(demand, strong));
      }

      // 2. Curve the stroke spine by sampling conceptual/colour flow ahead of seedUv.
      let aheadUv = clamp((seedPx + dir0 * halfLen * 0.7) * pixelRatio * texel, vec2<f32>(0.0), vec2<f32>(1.0));
      let dirAhead = conceptualFlow(aheadUv, fx.uFlowA, fx.uFlowB);
      let bend = clamp(dir0.x * dirAhead.y - dir0.y * dirAhead.x, -0.55, 0.55) * 0.85 + curveBias;

      let jitter = (rnd.y - 0.5) * 0.20;
      let cj = cos(jitter);
      let sj = sin(jitter);
      let t = vec2<f32>(dir0.x * cj - dir0.y * sj, dir0.x * sj + dir0.y * cj);
      let n = vec2<f32>(-t.y, t.x);
      let along = dot(delta, t) / max(halfLen, 1.5);
      let acrossRaw = dot(delta, n) / max(halfWid, 1.0);
      let across = acrossRaw - bend * along * along;
      let u = along * 0.5 + 0.5; // 0 = brush start, 1 = brush tip

      // 4. Animate the stroke on over STROKE_LIFE frames: paint only the newly-swept segment this frame!
      var segMask = 1.0;
      if (!isInit) {
        let u0 = age / STROKE_LIFE;
        let u1 = (age + 1.0) / STROKE_LIFE;
        // Soft overlap at segment boundaries so consecutive frames weld into one continuous stroke.
        segMask = smoothstep(u0 - 0.09, u0 + 0.04, u) * (1.0 - smoothstep(u1 - 0.03, u1 + 0.09, u));
        if (segMask <= 0.02) {
          continue;
        }
      }

      let taper = 1.0 - 0.20 * along * along;
      let ax = abs(along);
      let ay = abs(across) / max(taper, 0.55);
      let shape = pow(pow(ax, squareness) + pow(ay, squareness), 2.0 / squareness);

      // 3a. Running out of paint: paint load thins out toward u=1, producing dry-brush bristle trails.
      let paintLoad = 1.0 - smoothstep(0.52, 1.04, u) * 0.55;
      let bPhase = across * bristleFreq + h2 * 37.0 + sin(along * 4.2 + h3 * 9.0) * 0.7;
      let bristle = sin(bPhase) * 0.5 + sin(bPhase * 2.17 + 1.4) * 0.28;
      let dryThresh = (0.64 - soft * 0.30) * paintLoad + bristle * (0.14 + (1.0 - paintLoad) * 0.26 + soft * 0.08);
      let dryEdge = 1.0 - smoothstep(dryThresh, 1.02 + soft * 0.22 + bristle * 0.12, shape);
      if (dryEdge <= 0.02) {
        continue;
      }

      // 3b. Continue until colour is clearly inappropriate OR a broad stroke hits a closer foreground object.
      let spinePx = seedPx + t * (along * halfLen) + n * (bend * along * along * halfWid);
      let spineUv = clamp(spinePx * pixelRatio * texel, vec2<f32>(0.0), vec2<f32>(1.0));
      let spineMismatch = oklabDist(linearToOklab(sampleColor(spineUv).rgb), seedLab);
      let colourOK = 1.0 - smoothstep(0.16, 0.36, spineMismatch);
      // Prevent background/broad strokes from crashing forward onto closer high-detail characters.
      let spineDepth = linearDepth(sampleDepth(spineUv));
      let flankOffset = n * halfWid * 0.55 * pixelRatio * texel;
      let minNearbyDepth = min(
        spineDepth,
        min(
          linearDepth(sampleDepth(clamp(spineUv + flankOffset, vec2<f32>(0.0), vec2<f32>(1.0)))),
          linearDepth(sampleDepth(clamp(spineUv - flankOffset, vec2<f32>(0.0), vec2<f32>(1.0))))
        )
      );
      let fgGap = seedDepth - minNearbyDepth;
      let fgGuard = 1.0 - smoothstep(0.8 + minNearbyDepth * 0.08, 2.2 + minNearbyDepth * 0.18, fgGap);
      let pathOK = colourOK * fgGuard;
      if (pathOK <= 0.03) {
        continue;
      }

      let alpha = dryEdge * segMask * pathOK * paintStrength * (0.45 + 0.55 * paintLoad);
      let depthPriority = 1.0 / (1.0 + seedDepth * 0.14);
      let order = depthPriority * 2.4 + h2 * 0.65 + alpha * 0.25;
      if (order > bestOrder) {
        bestOrder = order;
        bestCol = seedCol;
        bestAlpha = alpha;
        let r = sqrt(max(shape, 1e-4));
        let dome = max(0.0, 1.0 - shape);
        let rim = exp(-pow(r - 0.78, 2.0) * 18.0) * rimBoost;
        bestHeight = clamp((0.18 + dome * 0.44 + rim + bristle * 0.16 * (0.45 + 0.55 * dome)) * paintLoad, 0.0, 1.25);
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

  let prevCanvas = sampleColor2(uv);
  let cssPx = uv / texel / pixelRatio;
  let isInit = frameIndex < 0.5;
  let isPaintIn = !isInit && paintIn < 0.999;
  let mode = select(select(2.0, 1.0, isPaintIn), 0.0, isInit);

  var paintRgb = prevCanvas.rgb;
  var paintH = prevCanvas.a;
  let broadGrid = mix(strokeMin, strokeMax, 0.65);

  if (isInit) {
    let ground = fx.uGrade.rgb * 0.75 + vec3<f32>(0.014, 0.012, 0.010);
    paintRgb = ground;
    paintH = 0.15;
    let broad = evalAnimatedGrid(cssPx, texel, pixelRatio, broadGrid, 0.0, vec2<f32>(11.3, 27.9), 0.0, 1.0, swirlAmt, focus, strokeMin, strokeMax, false);
    if (broad.alpha > 0.01) {
      let c1 = applyBrokenColor(broad.color, broad.hash, colorBreak);
      paintRgb = mix(paintRgb, c1, smoothstep(0.0, 0.30, broad.alpha));
      paintH = broad.height;
    }
    let detail = evalAnimatedGrid(cssPx, texel, pixelRatio, strokeMin * 1.15, 0.0, vec2<f32>(73.1, 41.7), 0.0, 1.0, swirlAmt, focus, strokeMin, strokeMax, true);
    if (detail.alpha > 0.01) {
      let c2 = applyBrokenColor(detail.color, detail.hash, colorBreak);
      paintRgb = mix(paintRgb, c2, detail.alpha * 0.92);
      paintH = mix(paintH, detail.height, detail.alpha * 0.92);
    }
  } else {
    let broad = evalAnimatedGrid(cssPx, texel, pixelRatio, broadGrid, frameIndex, vec2<f32>(11.3, 27.9), mode, paintIn, swirlAmt, focus, strokeMin, strokeMax, false);
    if (broad.alpha > 0.02) {
      let c1 = applyBrokenColor(broad.color, broad.hash, colorBreak);
      paintRgb = mix(paintRgb, c1, broad.alpha);
      paintH = mix(paintH, broad.height, broad.alpha);
    }
    if (!isPaintIn || paintIn > 0.35) {
      let detail = evalAnimatedGrid(cssPx, texel, pixelRatio, strokeMin * 1.15, frameIndex, vec2<f32>(73.1, 41.7), mode, paintIn, swirlAmt, focus, strokeMin, strokeMax, true);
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

vec3 seedFlowAndDetail(
  vec2 seedUv,
  vec2 texel,
  float pixelRatio,
  vec3 seedLab,
  vec3 prevLab,
  float swirlAmt,
  bool isInit
) {
  vec2 stepUv = texel * pixelRatio * 3.0;
  vec3 labR = linearToOklab(sampleColor(clamp(seedUv + vec2(stepUv.x, 0.0), vec2(0.0), vec2(1.0))).rgb);
  vec3 labL = linearToOklab(sampleColor(clamp(seedUv - vec2(stepUv.x, 0.0), vec2(0.0), vec2(1.0))).rgb);
  vec3 labU = linearToOklab(sampleColor(clamp(seedUv + vec2(0.0, stepUv.y), vec2(0.0), vec2(1.0))).rgb);
  vec3 labD = linearToOklab(sampleColor(clamp(seedUv - vec2(0.0, stepUv.y), vec2(0.0), vec2(1.0))).rgb);

  float dR = oklabDist(labR, seedLab);
  float dL = oklabDist(labL, seedLab);
  float dU = oklabDist(labU, seedLab);
  float dD = oklabDist(labD, seedLab);
  float localDetail = smoothstep(0.03, 0.22, (dR + dL + dU + dD) * 0.25);

  float gx = labR.x - labL.x;
  float gy = labU.x - labD.x;
  float gradMag = length(vec2(gx, gy));
  vec2 colourTan = vec2(1.0, 0.0);
  if (gradMag > 1e-4) {
    colourTan = vec2(-gy, gx) / gradMag;
  }

  vec2 sceneDir = conceptualFlow(seedUv, uFlowA, uFlowB);
  float swirlBias = clamp(swirlAmt * 0.42, 0.0, 0.85);
  float colourWeight = clamp(smoothstep(0.02, 0.16, gradMag) * (1.0 - swirlBias * 0.55), 0.0, 0.88);
  vec2 dir = blendTangent(sceneDir, colourTan, colourWeight);

  if (!isInit && gradMag > 0.018) {
    float diff = oklabDist(seedLab, prevLab);
    float it = seedLab.x - prevLab.x;
    if (abs(it) > 0.022) {
      vec2 flowVec = -vec2(gx, gy) * (it / (gradMag * gradMag + 0.003));
      float fLen = length(flowVec);
      if (fLen > 0.05) {
        float motionW = smoothstep(0.06, 0.20, diff) * smoothstep(0.05, 0.45, fLen);
        dir = blendTangent(dir, flowVec / fLen, motionW * 0.78);
      }
    }
  }
  return vec3(dir.x, dir.y, localDetail);
}

struct StrokeHit {
  vec3 color;
  float alpha;
  float height;
  float hash;
};

StrokeHit evalAnimatedGrid(
  vec2 cssPx,
  vec2 texel,
  float pixelRatio,
  float cellPx,
  float frameIndex,
  vec2 layerSalt,
  float mode,
  float paintIn,
  float swirlAmt,
  float focus,
  float strokeMin,
  float strokeMax,
  bool detailOnly
) {
  float STROKE_LIFE = 6.0;
  bool isInit = mode < 0.5;
  bool isPaintIn = mode > 0.5 && mode < 1.5;
  float baseRate = uRefresh.x;
  float deltaLo = uRefresh.y;
  float detailMix = uRefresh.z;
  float soft = uRefresh.w;

  vec2 baseCell = floor(cssPx / cellPx);
  vec3 bestCol = vec3(0.0);
  float bestAlpha = 0.0;
  float bestHeight = 0.0;
  float bestHash = 0.5;
  float bestOrder = -1e6;

  for (int oy = -1; oy <= 1; oy++) {
    for (int ox = -1; ox <= 1; ox++) {
      vec2 id = baseCell + vec2(float(ox), float(oy));
      float phase0 = floor(hash21(id + layerSalt * 0.61) * STROKE_LIFE);
      float epoch = isInit ? 0.0 : floor((frameIndex + phase0) / STROKE_LIFE);
      float age = isInit ? 0.0 : ((frameIndex + phase0) - epoch * STROKE_LIFE);
      vec2 epochSalt = layerSalt + vec2(fract(epoch * 0.1731) * 97.3, fract(epoch * 0.3197) * 83.1);

      vec2 rnd = hash22(id + epochSalt);
      vec2 seedPx = (id + 0.12 + rnd * 0.76) * cellPx;
      vec2 delta = cssPx - seedPx;
      float maxReach = max(cellPx, strokeMax) * 2.2;
      if (dot(delta, delta) > maxReach * maxReach) {
        continue;
      }

      float h2 = hash21(id + epochSalt * 1.73 + vec2(13.7, 29.3));
      float h3 = hash21(id + epochSalt * 2.19 + vec2(47.1, 7.9));
      vec2 seedUv = clamp(seedPx * pixelRatio * texel, vec2(0.0), vec2(1.0));
      vec3 seedCol = sampleColor(seedUv).rgb;
      vec3 seedLab = linearToOklab(seedCol);
      float seedDepth = linearDepth(sampleDepth(seedUv));

      if (detailOnly) {
        float nearFocus = 1.0 - smoothstep(3.5, 15.0, abs(seedDepth - focus));
        float fgKeep = clamp((nearFocus * 0.90 + 0.10) * detailMix, 0.0, 1.0);
        if (h2 > fgKeep) {
          continue;
        }
      }

      vec3 prevLab = linearToOklab(sampleColor2(seedUv).rgb);
      vec3 flowInfo = seedFlowAndDetail(seedUv, texel, pixelRatio, seedLab, prevLab, swirlAmt, isInit);
      vec2 dir0 = flowInfo.xy;
      float detail = flowInfo.z;

      float distFactor = smoothstep(2.0, 22.0, abs(seedDepth - focus));
      float lowDetail = (1.0 - detail) * mix(0.55, 1.0, distFactor);
      float baseWidthPx = mix(strokeMin * 0.42, strokeMax * 0.56, lowDetail);
      float baseLenPx = mix(strokeMin * 1.6, strokeMax * 1.9, lowDetail);

      float lenMul = 1.0;
      float widMul = 1.0;
      float curveBias = 0.0;
      float squareness = 2.2;
      float bristleFreq = 16.0;
      float rimBoost = 0.35;
      if (h3 < 0.28) {
        lenMul = 1.05 + rnd.x * 0.40;
        widMul = 1.15 + rnd.y * 0.35;
        squareness = 3.2;
        bristleFreq = 20.0;
        rimBoost = 0.42;
      } else if (h3 < 0.62) {
        lenMul = 1.45 + rnd.x * 0.55;
        widMul = 0.78 + rnd.y * 0.25;
        curveBias = (rnd.x - 0.5) * 0.55;
        squareness = 2.2;
        bristleFreq = 17.0;
        rimBoost = 0.38;
      } else if (h3 < 0.84) {
        lenMul = 0.72 + rnd.x * 0.30;
        widMul = 0.95 + rnd.y * 0.30;
        squareness = 2.8;
        bristleFreq = 11.0;
        rimBoost = 0.58;
      } else {
        lenMul = 0.95 + rnd.x * 0.35;
        widMul = 0.62 + rnd.y * 0.20;
        curveBias = (rnd.y - 0.5) * 0.30;
        squareness = 1.8;
        bristleFreq = 24.0;
        rimBoost = 0.26;
      }

      float halfLen = baseLenPx * lenMul * 0.5;
      float halfWid = baseWidthPx * widMul * 0.5;

      vec2 tipPx = seedPx + dir0 * halfLen * 0.85;
      vec2 tipUv = clamp(tipPx * pixelRatio * texel, vec2(0.0), vec2(1.0));
      float tipDiff = oklabDist(linearToOklab(sampleColor(tipUv).rgb), linearToOklab(sampleColor2(tipUv).rgb));
      float seedDiff = max(oklabDist(seedLab, prevLab), tipDiff * 0.85);

      float paintStrength = 1.0;
      if (isPaintIn) {
        float needsPaint = smoothstep(deltaLo * 0.55, deltaLo * 1.65, seedDiff);
        if (needsPaint <= 0.01) {
          continue;
        }
        float stage = clamp(paintIn, 0.0, 1.0);
        float sweep = vnoise(seedUv * vec2(3.0, 2.0) + vec2(1.7, 4.3));
        float waveMask = smoothstep(sweep * 0.55 - 0.12, sweep * 0.55 + 0.30, stage);
        float finishBoost = smoothstep(0.76, 0.98, stage) * 0.55;
        float cov = clamp(((0.18 + stage * 0.36) * waveMask + finishBoost) * needsPaint, 0.0, 0.96);
        if (h2 > cov) {
          continue;
        }
        paintStrength = mix(0.75, 0.96, stage);
      } else if (!isInit) {
        float demand = smoothstep(deltaLo, deltaLo * 2.6, seedDiff);
        float strong = smoothstep(deltaLo * 2.0, deltaLo * 4.2, seedDiff);
        float cov = clamp(baseRate * 1.5 + demand * 0.72 + strong * 0.25, 0.0, 0.98);
        if (h2 > cov) {
          continue;
        }
        paintStrength = mix(0.55, 0.96, max(demand, strong));
      }

      vec2 aheadUv = clamp((seedPx + dir0 * halfLen * 0.7) * pixelRatio * texel, vec2(0.0), vec2(1.0));
      vec2 dirAhead = conceptualFlow(aheadUv, uFlowA, uFlowB);
      float bend = clamp(dir0.x * dirAhead.y - dir0.y * dirAhead.x, -0.55, 0.55) * 0.85 + curveBias;

      float jitter = (rnd.y - 0.5) * 0.20;
      float cj = cos(jitter);
      float sj = sin(jitter);
      vec2 t = vec2(dir0.x * cj - dir0.y * sj, dir0.x * sj + dir0.y * cj);
      vec2 n = vec2(-t.y, t.x);
      float along = dot(delta, t) / max(halfLen, 1.5);
      float acrossRaw = dot(delta, n) / max(halfWid, 1.0);
      float across = acrossRaw - bend * along * along;
      float u = along * 0.5 + 0.5;

      float segMask = 1.0;
      if (!isInit) {
        float u0 = age / STROKE_LIFE;
        float u1 = (age + 1.0) / STROKE_LIFE;
        segMask = smoothstep(u0 - 0.09, u0 + 0.04, u) * (1.0 - smoothstep(u1 - 0.03, u1 + 0.09, u));
        if (segMask <= 0.02) {
          continue;
        }
      }

      float taper = 1.0 - 0.20 * along * along;
      float ax = abs(along);
      float ay = abs(across) / max(taper, 0.55);
      float shape = pow(pow(ax, squareness) + pow(ay, squareness), 2.0 / squareness);

      float paintLoad = 1.0 - smoothstep(0.52, 1.04, u) * 0.55;
      float bPhase = across * bristleFreq + h2 * 37.0 + sin(along * 4.2 + h3 * 9.0) * 0.7;
      float bristle = sin(bPhase) * 0.5 + sin(bPhase * 2.17 + 1.4) * 0.28;
      float dryThresh = (0.64 - soft * 0.30) * paintLoad + bristle * (0.14 + (1.0 - paintLoad) * 0.26 + soft * 0.08);
      float dryEdge = 1.0 - smoothstep(dryThresh, 1.02 + soft * 0.22 + bristle * 0.12, shape);
      if (dryEdge <= 0.02) {
        continue;
      }

      vec2 spinePx = seedPx + t * (along * halfLen) + n * (bend * along * along * halfWid);
      vec2 spineUv = clamp(spinePx * pixelRatio * texel, vec2(0.0), vec2(1.0));
      float spineMismatch = oklabDist(linearToOklab(sampleColor(spineUv).rgb), seedLab);
      float colourOK = 1.0 - smoothstep(0.16, 0.36, spineMismatch);
      float spineDepth = linearDepth(sampleDepth(spineUv));
      vec2 flankOffset = n * halfWid * 0.55 * pixelRatio * texel;
      float minNearbyDepth = min(
        spineDepth,
        min(
          linearDepth(sampleDepth(clamp(spineUv + flankOffset, vec2(0.0), vec2(1.0)))),
          linearDepth(sampleDepth(clamp(spineUv - flankOffset, vec2(0.0), vec2(1.0))))
        )
      );
      float fgGap = seedDepth - minNearbyDepth;
      float fgGuard = 1.0 - smoothstep(0.8 + minNearbyDepth * 0.08, 2.2 + minNearbyDepth * 0.18, fgGap);
      float pathOK = colourOK * fgGuard;
      if (pathOK <= 0.03) {
        continue;
      }

      float alpha = dryEdge * segMask * pathOK * paintStrength * (0.45 + 0.55 * paintLoad);
      float depthPriority = 1.0 / (1.0 + seedDepth * 0.14);
      float order = depthPriority * 2.4 + h2 * 0.65 + alpha * 0.25;
      if (order > bestOrder) {
        bestOrder = order;
        bestCol = seedCol;
        bestAlpha = alpha;
        float r = sqrt(max(shape, 1e-4));
        float dome = max(0.0, 1.0 - shape);
        float rim = exp(-pow(r - 0.78, 2.0) * 18.0) * rimBoost;
        bestHeight = clamp((0.18 + dome * 0.44 + rim + bristle * 0.16 * (0.45 + 0.55 * dome)) * paintLoad, 0.0, 1.25);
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

  vec4 prevCanvas = sampleColor2(uv);
  vec2 cssPx = uv / texel / pixelRatio;
  bool isInit = frameIndex < 0.5;
  bool isPaintIn = !isInit && paintIn < 0.999;
  float mode = isInit ? 0.0 : (isPaintIn ? 1.0 : 2.0);

  vec3 paintRgb = prevCanvas.rgb;
  float paintH = prevCanvas.a;
  float broadGrid = mix(strokeMin, strokeMax, 0.65);

  if (isInit) {
    vec3 ground = uGrade.rgb * 0.75 + vec3(0.014, 0.012, 0.010);
    paintRgb = ground;
    paintH = 0.15;
    StrokeHit broad = evalAnimatedGrid(cssPx, texel, pixelRatio, broadGrid, 0.0, vec2(11.3, 27.9), 0.0, 1.0, swirlAmt, focus, strokeMin, strokeMax, false);
    if (broad.alpha > 0.01) {
      vec3 c1 = applyBrokenColor(broad.color, broad.hash, colorBreak);
      paintRgb = mix(paintRgb, c1, smoothstep(0.0, 0.30, broad.alpha));
      paintH = broad.height;
    }
    StrokeHit detail = evalAnimatedGrid(cssPx, texel, pixelRatio, strokeMin * 1.15, 0.0, vec2(73.1, 41.7), 0.0, 1.0, swirlAmt, focus, strokeMin, strokeMax, true);
    if (detail.alpha > 0.01) {
      vec3 c2 = applyBrokenColor(detail.color, detail.hash, colorBreak);
      paintRgb = mix(paintRgb, c2, detail.alpha * 0.92);
      paintH = mix(paintH, detail.height, detail.alpha * 0.92);
    }
  } else {
    StrokeHit broad = evalAnimatedGrid(cssPx, texel, pixelRatio, broadGrid, frameIndex, vec2(11.3, 27.9), mode, paintIn, swirlAmt, focus, strokeMin, strokeMax, false);
    if (broad.alpha > 0.02) {
      vec3 c1 = applyBrokenColor(broad.color, broad.hash, colorBreak);
      paintRgb = mix(paintRgb, c1, broad.alpha);
      paintH = mix(paintH, broad.height, broad.alpha);
    }
    if (!isPaintIn || paintIn > 0.35) {
      StrokeHit detail = evalAnimatedGrid(cssPx, texel, pixelRatio, strokeMin * 1.15, frameIndex, vec2(73.1, 41.7), mode, paintIn, swirlAmt, focus, strokeMin, strokeMax, true);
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

/** Paints multi-frame animated, detail-adaptive brushstrokes onto a persistent canvas. */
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

  /** Advances the stroke animation frame counter after a frame renders. */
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
