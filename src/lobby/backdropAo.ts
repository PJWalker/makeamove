/* eslint-disable import/avoid-importing-barrel-files */
import { FullscreenPass, PostEffect } from "@pixi/3d";
import type { EffectFragment, EffectIO, RenderGraph } from "@pixi/3d";
import { UniformGroup } from "pixi.js";

/*
 * Half-resolution view-space hemisphere SSAO for the lobby dioramas: deepens
 * contact shadows under boots, staircase treads, rocks, hull planks,
 * architectural corners, and dragon scales in linear HDR before exposure and
 * bloom, without self-occluding flat floors or receding walls.
 *
 *   1. Reconstruct view-space position and silhouette-safe face normal from
 *      depth, then evaluate an 8-tap IGN-rotated Vogel disk in world-space
 *      metric units (DPR- and aspect-independent), packing (ao, linearDepth).
 *   2. 3x3 depth-aware bilateral blur at half resolution to remove speckle
 *      without bleeding dark halos across silhouettes.
 *   3. Full-resolution composite applying painterly cool-ultramarine crevice
 *      tinting so shadows stay luminous rather than muddy.
 */

const AO_SAMPLE: EffectFragment = {
  gpu: /* wgsl */ `
const AO_TAPS = array<vec2<f32>, 8>(
  vec2<f32>(0.2500, 0.0000),
  vec2<f32>(-0.3195, 0.2924),
  vec2<f32>(0.0489, -0.5569),
  vec2<f32>(0.4283, 0.5042),
  vec2<f32>(-0.7455, -0.0823),
  vec2<f32>(0.6507, -0.5135),
  vec2<f32>(-0.1780, 0.8836),
  vec2<f32>(-0.5172, -0.8185)
);

fn aoIgn(px: vec2<f32>) -> f32 {
  return fract(52.9829189 * fract(dot(px, vec2<f32>(0.06711056, 0.00583715))));
}

fn effect(uv: vec2<f32>) -> vec4<f32> {
  let raw = fx.uAo.x;
  if (raw <= 0.001) {
    return vec4<f32>(1.0, 0.0, 0.0, 1.0);
  }
  let dTex = depthTexel();
  let dUv = clamp((floor(uv / dTex) + vec2<f32>(0.5)) * dTex, vec2<f32>(0.0), vec2<f32>(1.0));
  let p = viewPos(dUv);
  let d = -p.z;
  if (d > 48.0 || d < 0.2) {
    return vec4<f32>(1.0, d, 0.0, 1.0);
  }
  let dt = max(texel(), dTex);
  let pR = viewPos(clamp(dUv + vec2<f32>(dt.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0)));
  let pL = viewPos(clamp(dUv - vec2<f32>(dt.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0)));
  let pU = viewPos(clamp(dUv + vec2<f32>(0.0, dt.y), vec2<f32>(0.0), vec2<f32>(1.0)));
  let pD = viewPos(clamp(dUv - vec2<f32>(0.0, dt.y), vec2<f32>(0.0), vec2<f32>(1.0)));
  let dx = select(p - pL, pR - p, abs(pR.z - p.z) < abs(p.z - pL.z));
  let dy = select(p - pD, pU - p, abs(pU.z - p.z) < abs(p.z - pD.z));
  let rawN = cross(dx, dy);
  let nLen = length(rawN);
  if (nLen < 1e-6) {
    return vec4<f32>(1.0, d, 0.0, 1.0);
  }
  var n = rawN / nLen;
  if (dot(n, normalize(-p)) < 0.0) {
    n = -n;
  }

  let radiusWorld = clamp(0.42 + d * 0.045, 0.48, 1.75) * fx.uAo.y;
  let uvRadius = min(
    vec2<f32>(radiusWorld * abs(fxh.uFxClip.z) / (2.0 * d), radiusWorld * abs(fxh.uFxClip.w) / (2.0 * d)),
    vec2<f32>(0.042, 0.042)
  );
  let rot = aoIgn(uv / texel()) * 6.2831853;
  let ca = cos(rot);
  let sa = sin(rot);

  var occ = 0.0;
  for (var i = 0; i < 8; i++) {
    let t = AO_TAPS[i];
    let rt = vec2<f32>(t.x * ca - t.y * sa, t.x * sa + t.y * ca);
    let tapUv = clamp(uv + rt * uvRadius, vec2<f32>(0.0), vec2<f32>(1.0));
    let v = viewPos(tapUv) - p;
    let dist = length(v);
    let sinH = dot(n, v / max(dist, 0.0001));
    let rangeFade = 1.0 - smoothstep(radiusWorld * 0.45, radiusWorld, dist);
    occ += smoothstep(0.22, 0.78, sinH) * rangeFade;
  }
  let distFade = 1.0 - smoothstep(26.0, 46.0, d);
  let aoMax = clamp(0.62 * (fx.uAo.x / 1.45), 0.0, 0.85);
  let ao = 1.0 - clamp((occ * 0.125) * fx.uAo.x * distFade, 0.0, aoMax);
  return vec4<f32>(ao, d, 0.0, 1.0);
}
`,
  gl: /* glsl */ `
const vec2 AO_TAPS[8] = vec2[8](
  vec2(0.2500, 0.0000),
  vec2(-0.3195, 0.2924),
  vec2(0.0489, -0.5569),
  vec2(0.4283, 0.5042),
  vec2(-0.7455, -0.0823),
  vec2(0.6507, -0.5135),
  vec2(-0.1780, 0.8836),
  vec2(-0.5172, -0.8185)
);

float aoIgn(vec2 px) {
  return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715))));
}

vec4 effect(vec2 uv) {
  if (uAo.x <= 0.001) {
    return vec4(1.0, 0.0, 0.0, 1.0);
  }
  vec2 dTex = depthTexel();
  vec2 dUv = clamp((floor(uv / dTex) + vec2(0.5)) * dTex, vec2(0.0), vec2(1.0));
  vec3 p = viewPos(dUv);
  float d = -p.z;
  if (d > 48.0 || d < 0.2) {
    return vec4(1.0, d, 0.0, 1.0);
  }
  vec2 dt = max(texel(), dTex);
  vec3 pR = viewPos(clamp(dUv + vec2(dt.x, 0.0), vec2(0.0), vec2(1.0)));
  vec3 pL = viewPos(clamp(dUv - vec2(dt.x, 0.0), vec2(0.0), vec2(1.0)));
  vec3 pU = viewPos(clamp(dUv + vec2(0.0, dt.y), vec2(0.0), vec2(1.0)));
  vec3 pD = viewPos(clamp(dUv - vec2(0.0, dt.y), vec2(0.0), vec2(1.0)));
  vec3 dx = abs(pR.z - p.z) < abs(p.z - pL.z) ? (pR - p) : (p - pL);
  vec3 dy = abs(pU.z - p.z) < abs(p.z - pD.z) ? (pU - p) : (p - pD);
  vec3 rawN = cross(dx, dy);
  float nLen = length(rawN);
  if (nLen < 1e-6) {
    return vec4(1.0, d, 0.0, 1.0);
  }
  vec3 n = rawN / nLen;
  if (dot(n, normalize(-p)) < 0.0) {
    n = -n;
  }

  float radiusWorld = clamp(0.42 + d * 0.045, 0.48, 1.75) * uAo.y;
  vec2 uvRadius = min(
    vec2(radiusWorld * abs(uFxClip.z) / (2.0 * d), radiusWorld * abs(uFxClip.w) / (2.0 * d)),
    vec2(0.042, 0.042)
  );
  float rot = aoIgn(uv / texel()) * 6.2831853;
  float ca = cos(rot);
  float sa = sin(rot);

  float occ = 0.0;
  for (int i = 0; i < 8; i++) {
    vec2 t = AO_TAPS[i];
    vec2 rt = vec2(t.x * ca - t.y * sa, t.x * sa + t.y * ca);
    vec2 tapUv = clamp(uv + rt * uvRadius, vec2(0.0), vec2(1.0));
    vec3 v = viewPos(tapUv) - p;
    float dist = length(v);
    float sinH = dot(n, v / max(dist, 0.0001));
    float rangeFade = 1.0 - smoothstep(radiusWorld * 0.45, radiusWorld, dist);
    occ += smoothstep(0.22, 0.78, sinH) * rangeFade;
  }
  float distFade = 1.0 - smoothstep(26.0, 46.0, d);
  float aoMax = clamp(0.62 * (uAo.x / 1.45), 0.0, 0.85);
  float ao = 1.0 - clamp((occ * 0.125) * uAo.x * distFade, 0.0, aoMax);
  return vec4(ao, d, 0.0, 1.0);
}
`,
};

const AO_BLUR: EffectFragment = {
  gpu: /* wgsl */ `
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let center = sampleColor(uv);
  let d = center.g;
  if (d > 48.0 || d < 0.2) {
    return center;
  }
  let step = texel() * 1.35;
  let sigma = 0.22 + d * 0.035;
  var acc = center.r * 1.6;
  var wSum = 1.6;
  for (var oy = -1; oy <= 1; oy++) {
    for (var ox = -1; ox <= 1; ox++) {
      if (ox == 0 && oy == 0) {
        continue;
      }
      let tap = sampleColor(clamp(uv + vec2<f32>(f32(ox), f32(oy)) * step, vec2<f32>(0.0), vec2<f32>(1.0)));
      let spatial = select(0.7, 1.0, ox == 0 || oy == 0);
      let w = spatial * exp(-abs(d - tap.g) / sigma);
      acc += tap.r * w;
      wSum += w;
    }
  }
  return vec4<f32>(acc / wSum, d, 0.0, 1.0);
}
`,
  gl: /* glsl */ `
vec4 effect(vec2 uv) {
  vec4 center = sampleColor(uv);
  float d = center.g;
  if (d > 48.0 || d < 0.2) {
    return center;
  }
  vec2 step = texel() * 1.35;
  float sigma = 0.22 + d * 0.035;
  float acc = center.r * 1.6;
  float wSum = 1.6;
  for (int oy = -1; oy <= 1; oy++) {
    for (int ox = -1; ox <= 1; ox++) {
      if (ox == 0 && oy == 0) {
        continue;
      }
      vec4 tap = sampleColor(clamp(uv + vec2(float(ox), float(oy)) * step, vec2(0.0), vec2(1.0)));
      float spatial = (ox == 0 || oy == 0) ? 1.0 : 0.7;
      float w = spatial * exp(-abs(d - tap.g) / sigma);
      acc += tap.r * w;
      wSum += w;
    }
  }
  return vec4(acc / wSum, d, 0.0, 1.0);
}
`,
};

const AO_COMPOSITE: EffectFragment = {
  gpu: /* wgsl */ `
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let col = sampleColor(uv);
  let aoSample = sampleColor2(uv);
  let d = linearDepth(sampleDepth(uv));
  if (d > 48.0 || d < 0.2) {
    return col;
  }
  // Guard foreground silhouettes from picking up background half-res AO across depth jumps.
  let depthMatch = 1.0 - smoothstep(0.35 + d * 0.05, 1.4 + d * 0.14, abs(d - aoSample.g));
  let ao = mix(1.0, aoSample.r, depthMatch);
  // Subtle cool-ultramarine tint in occluded crevices so darks stay painterly rather than muddy.
  let shadowTint = mix(vec3<f32>(0.82, 0.87, 1.0), vec3<f32>(1.0), ao);
  return vec4<f32>(col.rgb * ao * shadowTint, col.a);
}
`,
  gl: /* glsl */ `
vec4 effect(vec2 uv) {
  vec4 col = sampleColor(uv);
  vec4 aoSample = sampleColor2(uv);
  float d = linearDepth(sampleDepth(uv));
  if (d > 48.0 || d < 0.2) {
    return col;
  }
  float depthMatch = 1.0 - smoothstep(0.35 + d * 0.05, 1.4 + d * 0.14, abs(d - aoSample.g));
  float ao = mix(1.0, aoSample.r, depthMatch);
  vec3 shadowTint = mix(vec3(0.82, 0.87, 1.0), vec3(1.0), ao);
  return vec4(col.rgb * ao * shadowTint, col.a);
}
`,
};

const DEFAULT_STRENGTH = 4;
const DEFAULT_RADIUS = 2;
const MIN_RADIUS_SCALE = 0.2;

/** Half-resolution bilateral screen-space ambient occlusion pass for smooth contact shadows. */
export default class AmbientOcclusionEffect extends PostEffect {
  protected override readonly uniforms = new UniformGroup({
    uAo: { value: new Float32Array([DEFAULT_STRENGTH, DEFAULT_RADIUS, 0, 0]), type: "vec4<f32>" },
  });

  /** Sets the occlusion strength (0 disables darkening; default 1.45). */
  setStrength(strength: number) {
    this.writeLane(this.uniforms, "uAo", 0, Math.max(0, strength));
  }

  /** Scales the world-space sampling radius (default 1.0). */
  setRadius(radius: number) {
    this.writeLane(this.uniforms, "uAo", 1, Math.max(MIN_RADIUS_SCALE, radius));
  }

  public override build(graph: RenderGraph, io: EffectIO): void {
    const raw = graph.createColor({
      resolution: 0.5,
      format: "rgba16float",
      label: "ao:raw",
    });
    const blurred = graph.createColor({
      resolution: 0.5,
      format: "rgba16float",
      label: "ao:blur",
    });
    graph.addPass(
      new FullscreenPass({
        renderer: io.renderer,
        label: "ao:sample",
        fragment: AO_SAMPLE,
        uniforms: this.uniforms,
        reads: { depth: graph.sceneDepth },
        writes: raw,
      }),
    );
    graph.addPass(
      new FullscreenPass({
        renderer: io.renderer,
        label: "ao:blur",
        fragment: AO_BLUR,
        reads: { color: raw },
        writes: blurred,
      }),
    );
    graph.addPass(
      new FullscreenPass({
        renderer: io.renderer,
        label: "ao:composite",
        fragment: AO_COMPOSITE,
        reads: { color: io.input, color2: blurred, depth: graph.sceneDepth },
        writes: io.output,
      }),
    );
  }
}
