/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { BaseMaterial3D, ShaderBit } from "@pixi/3d";
import { HAZE_BINDINGS, paintBit, UnlitMaterial } from "./celBits";

/*
 * Animated flowing water or molten lava: optional 3D multi-directional vertex
 * swells (for ocean/harbour waves), analytical multi-octave wave normals,
 * grazing Fresnel sky reflection, directional specular wave-crest glints,
 * trough depth shading, lacy crest foam, and diorama haze.
 */

const WAVE_HEADER = {
  gpu: /* wgsl */ `
fn waveHeight(p: vec2<f32>, t: f32, spd: f32) -> f32 {
  let w1 = sin(dot(p, vec2<f32>(0.42, 0.78)) - t * (1.25 + spd)) * 0.48;
  let w2 = sin(dot(p, vec2<f32>(-0.65, 0.52)) - t * (1.55 + spd * 1.1) + 1.3) * 0.30;
  let w3 = sin(dot(p, vec2<f32>(0.95, -0.38)) - t * (2.15 + spd * 1.4) + 2.7) * 0.14;
  let w4 = sin(dot(p, vec2<f32>(-0.25, 1.45)) - t * (2.75 + spd * 1.7) + 4.1) * 0.08;
  return w1 + w2 + w3 + w4;
}
fn waveNormal(p: vec2<f32>, t: f32, spd: f32, amp: f32, chop: f32) -> vec3<f32> {
  let c1 = cos(dot(p, vec2<f32>(0.42, 0.78)) - t * (1.25 + spd)) * 0.48;
  let c2 = cos(dot(p, vec2<f32>(-0.65, 0.52)) - t * (1.55 + spd * 1.1) + 1.3) * 0.30;
  let c3 = cos(dot(p, vec2<f32>(0.95, -0.38)) - t * (2.15 + spd * 1.4) + 2.7) * 0.14;
  let c4 = cos(dot(p, vec2<f32>(-0.25, 1.45)) - t * (2.75 + spd * 1.7) + 4.1) * 0.08;
  let gx = c1 * 0.42 - c2 * 0.65 + c3 * 0.95 - c4 * 0.25;
  let gz = c1 * 0.78 + c2 * 0.52 - c3 * 0.38 + c4 * 1.45;
  let n1 = paintNoise(vec3<f32>(p.x * 0.85, t * 0.38, p.y * 0.85 - t * spd * 1.05));
  let n2 = paintNoise(vec3<f32>(p.x * 1.65 + 7.3, -t * 0.28, p.y * 1.55 - t * spd * 1.55));
  let dx = gx * amp + (n1 * 0.10 + n2 * 0.05) * chop;
  let dz = gz * amp + (n2 * 0.10 - n1 * 0.06) * chop;
  return normalize(vec3<f32>(-dx, 1.0, -dz));
}
`,
  gl: /* glsl */ `
float waveHeight(vec2 p, float t, float spd) {
  float w1 = sin(dot(p, vec2(0.42, 0.78)) - t * (1.25 + spd)) * 0.48;
  float w2 = sin(dot(p, vec2(-0.65, 0.52)) - t * (1.55 + spd * 1.1) + 1.3) * 0.30;
  float w3 = sin(dot(p, vec2(0.95, -0.38)) - t * (2.15 + spd * 1.4) + 2.7) * 0.14;
  float w4 = sin(dot(p, vec2(-0.25, 1.45)) - t * (2.75 + spd * 1.7) + 4.1) * 0.08;
  return w1 + w2 + w3 + w4;
}
vec3 waveNormal(vec2 p, float t, float spd, float amp, float chop) {
  float c1 = cos(dot(p, vec2(0.42, 0.78)) - t * (1.25 + spd)) * 0.48;
  float c2 = cos(dot(p, vec2(-0.65, 0.52)) - t * (1.55 + spd * 1.1) + 1.3) * 0.30;
  float c3 = cos(dot(p, vec2(0.95, -0.38)) - t * (2.15 + spd * 1.4) + 2.7) * 0.14;
  float c4 = cos(dot(p, vec2(-0.25, 1.45)) - t * (2.75 + spd * 1.7) + 4.1) * 0.08;
  float gx = c1 * 0.42 - c2 * 0.65 + c3 * 0.95 - c4 * 0.25;
  float gz = c1 * 0.78 + c2 * 0.52 - c3 * 0.38 + c4 * 1.45;
  float n1 = paintNoise(vec3(p.x * 0.85, t * 0.38, p.y * 0.85 - t * spd * 1.05));
  float n2 = paintNoise(vec3(p.x * 1.65 + 7.3, -t * 0.28, p.y * 1.55 - t * spd * 1.55));
  float dx = gx * amp + (n1 * 0.10 + n2 * 0.05) * chop;
  float dz = gz * amp + (n2 * 0.10 - n1 * 0.06) * chop;
  return normalize(vec3(-dx, 1.0, -dz));
}
`,
};

const flowBit: ShaderBit = {
  name: "dioramaFlow",
  requires: [paintBit],
  bindings: {
    material: {
      baseColor: "vec4<f32>",
      ...HAZE_BINDINGS,
      // x: seconds, y: flow speed (+z), z: noise scale, w: shimmer strength
      flowState: "vec4<f32>",
      // rgb: highlight/glint colour, a: emissive share (0 = water, 1 = lava)
      flowGlint: "vec4<f32>",
      // x: vertex wave amplitude, y: chop/ripple normal strength, z: foam strength, w: unused
      flowWave: "vec4<f32>",
    },
  },
  gpu: {
    header: WAVE_HEADER.gpu,
    vertex: {
      input: /* wgsl */ `
  if (material.flowWave.x > 0.001) {
    let fDisp = waveHeight(position.xz, material.flowState.x, material.flowState.y) * material.flowWave.x;
    position.y += fDisp;
  }
`,
    },
    fragment: {
      material: /* wgsl */ `
  let fTime = material.flowState.x;
  let fSpeed = material.flowState.y;
  let fScale = material.flowState.z;
  let fShimmer = material.flowState.w;
  let fAmp = material.flowWave.x;
  let fChop = material.flowWave.y;
  let fFoamAmt = material.flowWave.z;
  let fPos = input.vPosition * fScale;
  let fN1 = paintNoise(vec3<f32>(fPos.x * 1.35, fPos.y * 0.5 + fTime * 0.35, fPos.z * 0.7 - fTime * fSpeed));
  let fN2 = paintNoise(vec3<f32>(fPos.x * 2.8 + 7.1, fPos.y - fTime * 0.25, fPos.z * 1.45 - fTime * fSpeed * 1.65));
  let fWave = clamp((fN1 * 0.62 + fN2 * 0.38) * 0.5 + 0.5, 0.0, 1.0);
  let fView = normalize(camera.uCameraPosition.xyz - input.vPosition);
  var fNorm = normalize(normal);
  if (fChop > 0.01) {
    fNorm = waveNormal(input.vPosition.xz, fTime, fSpeed, max(fAmp, 0.14), fChop);
  }
  let fFresnel = pow(1.0 - max(dot(fNorm, fView), 0.0), 3.6);
  let fSunDir = normalize(vec3<f32>(0.22, 0.34, -0.91));
  let fHalf = normalize(fSunDir + fView);
  let fSpec = pow(max(dot(fNorm, fHalf), 0.0), 22.0) * 1.35 + pow(max(dot(fNorm, fHalf), 0.0), 8.0) * 0.28;
  let fSwell = waveHeight(input.vPosition.xz, fTime, fSpeed);
  let fTrough = mix(0.38, 1.12, clamp(fSwell * 0.65 + 0.5, 0.0, 1.0));
  let fFoam = smoothstep(0.56, 0.94, fSwell + fN2 * 0.36) * fFoamAmt;
  let fCrest = smoothstep(0.64, 0.92, fWave);
  let fGlint = (fCrest * 0.28 + fFresnel * 0.42 + fSpec * 0.95) * fShimmer;
  let fDeep = albedo * material.baseColor.rgb * (0.68 + fWave * 0.34) * mix(1.0, fTrough, step(0.01, fChop));
  let fSkyRefl = mix(material.hazeColour.rgb * 1.15, material.flowGlint.rgb * 0.85, fFresnel * 0.55) * fFresnel * 0.78 * (1.0 - material.flowGlint.a);
  let fBody = fDeep + fSkyRefl + material.flowGlint.rgb * fGlint + vec3<f32>(0.85, 0.92, 0.98) * fFoam * 0.45;
  let fHaze = hazeShare(distance(camera.uCameraPosition.xyz, input.vPosition), material.hazeShape.x, material.hazeShape.y, material.hazeColour.a);
  albedo = mix(fBody, material.hazeColour.rgb, fHaze * mix(0.95, 0.55, material.flowGlint.a));
  alpha *= material.baseColor.a;
`,
    },
  },
  gl: {
    header: WAVE_HEADER.gl,
    vertex: {
      input: /* glsl */ `
  if (material.flowWave.x > 0.001) {
    float fDisp = waveHeight(position.xz, material.flowState.x, material.flowState.y) * material.flowWave.x;
    position.y += fDisp;
  }
`,
    },
    fragment: {
      material: /* glsl */ `
  float fTime = material.flowState.x;
  float fSpeed = material.flowState.y;
  float fScale = material.flowState.z;
  float fShimmer = material.flowState.w;
  float fAmp = material.flowWave.x;
  float fChop = material.flowWave.y;
  float fFoamAmt = material.flowWave.z;
  vec3 fPos = vPosition * fScale;
  float fN1 = paintNoise(vec3(fPos.x * 1.35, fPos.y * 0.5 + fTime * 0.35, fPos.z * 0.7 - fTime * fSpeed));
  float fN2 = paintNoise(vec3(fPos.x * 2.8 + 7.1, fPos.y - fTime * 0.25, fPos.z * 1.45 - fTime * fSpeed * 1.65));
  float fWave = clamp((fN1 * 0.62 + fN2 * 0.38) * 0.5 + 0.5, 0.0, 1.0);
  vec3 fView = normalize(uCameraPosition.xyz - vPosition);
  vec3 fNorm = normalize(normal);
  if (fChop > 0.01) {
    fNorm = waveNormal(vPosition.xz, fTime, fSpeed, max(fAmp, 0.14), fChop);
  }
  float fFresnel = pow(1.0 - max(dot(fNorm, fView), 0.0), 3.6);
  vec3 fSunDir = normalize(vec3(0.22, 0.34, -0.91));
  vec3 fHalf = normalize(fSunDir + fView);
  float fSpec = pow(max(dot(fNorm, fHalf), 0.0), 22.0) * 1.35 + pow(max(dot(fNorm, fHalf), 0.0), 8.0) * 0.28;
  float fSwell = waveHeight(vPosition.xz, fTime, fSpeed);
  float fTrough = mix(0.38, 1.12, clamp(fSwell * 0.65 + 0.5, 0.0, 1.0));
  float fFoam = smoothstep(0.56, 0.94, fSwell + fN2 * 0.36) * fFoamAmt;
  float fCrest = smoothstep(0.64, 0.92, fWave);
  float fGlint = (fCrest * 0.28 + fFresnel * 0.42 + fSpec * 0.95) * fShimmer;
  vec3 fDeep = albedo * material.baseColor.rgb * (0.68 + fWave * 0.34) * mix(1.0, fTrough, step(0.01, fChop));
  vec3 fSkyRefl = mix(material.hazeColour.rgb * 1.15, material.flowGlint.rgb * 0.85, fFresnel * 0.55) * fFresnel * 0.78 * (1.0 - material.flowGlint.a);
  vec3 fBody = fDeep + fSkyRefl + material.flowGlint.rgb * fGlint + vec3(0.85, 0.92, 0.98) * fFoam * 0.45;
  float fHaze = hazeShare(distance(uCameraPosition.xyz, vPosition), material.hazeShape.x, material.hazeShape.y, material.hazeColour.a);
  albedo = mix(fBody, material.hazeColour.rgb, fHaze * mix(0.95, 0.55, material.flowGlint.a));
  alpha *= material.baseColor.a;
`,
    },
  },
};

export interface FlowOptions {
  /** Speed of ripples along +z (metres/sec in noise space). */
  speed?: number;
  /** Spatial frequency of the ripples. */
  scale?: number;
  /** Strength of crest/Fresnel glint. */
  shimmer?: number;
  /** Linear RGB colour of highlights/glints. */
  glint?: readonly [number, number, number];
  /** 1 for emissive fluids like lava (cuts through haze), 0 for dark water. */
  emissive?: number;
  /** Vertical 3D wave swell amplitude in metres (0 for calm pools or lava). */
  waveAmp?: number;
  /** Surface normal chop/ripple intensity (0 for flat, 1+ for ocean waves). */
  chop?: number;
  /** Whitecap / crest foam intensity (0..1). */
  foam?: number;
}

const states = new WeakMap<BaseMaterial3D, [number, number, number, number]>();

/** An animated flowing water or lava material. */
export function flowMaterial({
  speed = 0.85,
  scale = 0.8,
  shimmer = 0.55,
  glint = [0.7, 0.85, 1],
  emissive = 0,
  waveAmp = 0,
  chop = 0,
  foam = 0,
}: FlowOptions = {}) {
  const material = new UnlitMaterial({
    label: "flow",
    vertexColors: true,
    fog: false,
    alphaMode: "opaque",
    descriptor: { bitsGpu: [flowBit], bitsGl: [flowBit] },
  });
  const state: [number, number, number, number] = [0, speed, scale, shimmer];
  material.data["flowState"] = state;
  material.data["flowGlint"] = [...glint, emissive];
  material.data["flowWave"] = [waveAmp, chop, foam, 0];
  states.set(material, state);
  return material;
}

/** Updates a flowing surface's clock. */
export function setFlowTime(material: BaseMaterial3D, seconds: number) {
  const state = states.get(material);
  if (state) state[0] = seconds;
}
