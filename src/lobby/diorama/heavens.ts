import type { ShaderBit } from "@pixi/3d";
import { UnlitMaterial } from "./celBits";
import vapourTexture from "./vapourTexture";

/*
 * The sky, painted by the GPU over a backing coloured from zenith to horizon:
 * stars and the milky way, an aurora, the sun or moon in the air's glow, and
 * two kinds of cloud. High cloud streams towards the horizon, as it does
 * overhead; heaped cloud stands along the horizon. Both are lit from wherever
 * the sun or moon is, with bright linings where it's behind them.
 *
 * `skyOrbA/B`      are (across, up, radius, kind), a kind from ORB_KINDS.
 * `skyOrbToneA/B`  are the disc's colour (rgb).
 * `skyOrbGlowA/B`  are the colour of its glow (rgb).
 * `skyCloudLit`    is (rgb, how much of the sky is covered).
 * `skyCloudShade`  is (rgb, how high the horizon is).
 * `skyState`       is (seconds, stars, aurora, how high the heaped cloud stands).
 */

/** How far back the sky is painted. */
export const SKY_BACK = -76;

export const ORB_KINDS = { none: 0, sun: 1, moon: 2, eclipse: 3 } as const;

const HEADER = {
  gpu: /* wgsl */ `
fn skyHash(p: vec2<f32>) -> vec3<f32> {
  var p3 = fract(vec3<f32>(p.x, p.y, p.x) * vec3<f32>(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + vec3<f32>(33.33));
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}
fn skyGlow(r: f32, kind: f32) -> f32 {
  let out = max(r - 1.0, 0.0);
  let glow = 0.8 * exp(-out * 0.95) + 0.34 * exp(-out * 0.24) + 0.13 * exp(-out * 0.07);
  return glow * step(0.5, kind) * mix(1.0, 0.62, step(1.5, kind) * step(kind, 2.5));
}
// The disc itself: its light, and how much it covers.
fn skyDisc(apart: vec2<f32>, kind: f32, tone: vec3<f32>, glow: vec3<f32>, marks: vec2<f32>) -> vec4<f32> {
  let r = length(apart);
  let inside = smoothstep(1.03, 0.97, r) * step(0.5, kind);
  let limb = sqrt(max(1.0 - r * r, 0.0));
  let seas = smoothstep(0.42, 0.68, marks.x) * 0.62 + (marks.y - 0.5) * 0.4;
  let moon = tone * (0.55 + 0.55 * limb) * (1.0 - seas) * 0.8;
  let sun = tone * (3.2 + 2.6 * limb);
  let dark = tone * 0.02;
  let face = mix(mix(sun, moon, step(1.5, kind)), dark, step(2.5, kind));
  return vec4<f32>(face, inside);
}
// An eclipse's corona, streaming out in rays.
fn skyCorona(apart: vec2<f32>, kind: f32, streams: f32) -> f32 {
  let r = length(apart);
  let ring = exp(-abs(r - 1.02) * 16.0) * 2.6;
  let rays = pow(max(streams, 0.0), 2.2) * 2.8 * exp(-max(r - 1.0, 0.0) * 0.95);
  return (ring + rays) * step(0.94, r) * step(2.5, kind);
}
`,
  gl: /* glsl */ `
vec3 skyHash(vec2 p) {
  vec3 p3 = fract(vec3(p.x, p.y, p.x) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + vec3(33.33));
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}
float skyGlow(float r, float kind) {
  float outside = max(r - 1.0, 0.0);
  float glow = 0.8 * exp(-outside * 0.95) + 0.34 * exp(-outside * 0.24) + 0.13 * exp(-outside * 0.07);
  return glow * step(0.5, kind) * mix(1.0, 0.62, step(1.5, kind) * step(kind, 2.5));
}
vec4 skyDisc(vec2 apart, float kind, vec3 tone, vec3 glow, vec2 marks) {
  float r = length(apart);
  float inside = smoothstep(1.03, 0.97, r) * step(0.5, kind);
  float limb = sqrt(max(1.0 - r * r, 0.0));
  float seas = smoothstep(0.42, 0.68, marks.x) * 0.62 + (marks.y - 0.5) * 0.4;
  vec3 moon = tone * (0.55 + 0.55 * limb) * (1.0 - seas) * 0.8;
  vec3 sun = tone * (3.2 + 2.6 * limb);
  vec3 dark = tone * 0.02;
  vec3 face = mix(mix(sun, moon, step(1.5, kind)), dark, step(2.5, kind));
  return vec4(face, inside);
}
float skyCorona(vec2 apart, float kind, float streams) {
  float r = length(apart);
  float ring = exp(-abs(r - 1.02) * 16.0) * 2.6;
  float rays = pow(max(streams, 0.0), 2.2) * 2.8 * exp(-max(r - 1.0, 0.0) * 0.95);
  return (ring + rays) * step(0.94, r) * step(2.5, kind);
}
`,
};

const heavensBit: ShaderBit = {
  name: "dioramaHeavens",
  textures: ["vapour"],
  bindings: {
    material: {
      baseColor: "vec4<f32>",
      skyOrbA: "vec4<f32>",
      skyOrbToneA: "vec4<f32>",
      skyOrbGlowA: "vec4<f32>",
      skyOrbB: "vec4<f32>",
      skyOrbToneB: "vec4<f32>",
      skyOrbGlowB: "vec4<f32>",
      skyCloudLit: "vec4<f32>",
      skyCloudShade: "vec4<f32>",
      skyState: "vec4<f32>",
    },
  },
  gpu: {
    header: HEADER.gpu,
    fragment: {
      material: /* wgsl */ `
  let skyAt = input.vPosition.xy;
  let skyTime = material.skyState.x;
  let skyHorizon = material.skyCloudShade.w;
  let skyUp = max((skyAt.y - skyHorizon) / 76.0, 0.0);
  var skyLight = albedo * material.baseColor.rgb;

  // The milky way: a tilted band of dust and light, dark lanes through its middle.
  let skyBandAt = dot(skyAt - vec2<f32>(-8.0, 34.0), vec2<f32>(-0.42, 0.907));
  let skyDust = sampleVapour(skyAt * 0.011 + vec2<f32>(0.31, 0.17));
  let skyFine = sampleVapour(skyAt * 0.031);
  let skyBand = exp(-pow((skyBandAt + (skyDust.g - 0.5) * 14.0) / 11.0, 2.0));
  let skyLane = smoothstep(0.35, 0.72, skyDust.r) * exp(-pow(skyBandAt / 4.5, 2.0));
  let skyMilk = mix(vec3<f32>(0.16, 0.20, 0.46), vec3<f32>(0.46, 0.30, 0.42), skyFine.r) * skyBand * (0.35 + skyFine.g * 0.9) * (1.0 - skyLane * 0.75);
  skyLight += skyMilk * material.skyState.y * 0.3 * smoothstep(0.02, 0.3, skyUp);

  // Stars in two sizes, denser in the band, each twinkling at its own pace.
  var skyStars = vec3<f32>(0.0);
  if (material.skyState.y > 0.0) {
    for (var layer = 0; layer < 2; layer++) {
      let grid = select(0.62, 0.2, layer == 1);
      let cell = floor(skyAt * grid);
      let roll = skyHash(cell + f32(layer) * 71.0);
      let more = skyHash(cell + 19.7 + f32(layer) * 31.0);
      let centre = (cell + 0.2 + roll.xy * 0.6) / grid;
      let apart = length(skyAt - centre);
      let bright = pow(more.x, 3.0) * select(1.3, 3.4, layer == 1);
      let shown = step(select(0.46 - skyBand * 0.36, 0.5, layer == 1), more.y);
      let twinkle = 0.72 + 0.28 * sin(skyTime * (1.2 + more.z * 2.6) + roll.z * 6.28);
      let size = select(0.1, 0.17, layer == 1);
      let spark = exp(-pow(apart / size, 2.0)) + select(0.0, 0.07, layer == 1) * exp(-apart * 2.6);
      skyStars += mix(vec3<f32>(0.68, 0.80, 1.25), vec3<f32>(1.25, 0.95, 0.68), roll.z) * spark * bright * shown * twinkle;
    }
  }
  let skyNearA = length(skyAt - material.skyOrbA.xy) / max(material.skyOrbA.z, 0.1);
  let skyNearB = length(skyAt - material.skyOrbB.xy) / max(material.skyOrbB.z, 0.1);
  let skyOrbitA = skyGlow(skyNearA, material.skyOrbA.w);
  let skyOrbitB = skyGlow(skyNearB, material.skyOrbB.w);
  skyLight += skyStars * material.skyState.y * smoothstep(0.0, 0.16, skyUp) * (1.0 - clamp(skyOrbitA * 1.6, 0.0, 0.9));

  // The aurora: three curtains folding slowly, rays running up them, green below and violet above.
  var skyAurora = vec3<f32>(0.0);
  if (material.skyState.z > 0.0) {
    for (var fold = 0; fold < 3; fold++) {
      let f = f32(fold);
      let along = skyAt.x * 0.013 + f * 2.3;
      let sway = sampleVapour(vec2<f32>(along * 0.21 + skyTime * 0.0045, 0.13 + f * 0.29)).rg - 0.5;
      let hem = skyHorizon + 26.0 + f * 9.5 + sin(along * 2.6 + skyTime * 0.07 + f) * 6.0 + sway.x * 26.0;
      let above = skyAt.y - hem;
      let ray = sampleVapour(vec2<f32>(skyAt.x * 0.022 + sway.y * 0.55 + f * 0.37, skyTime * 0.011 + f * 0.41)).g;
      let reach = 7.0 + ray * 24.0;
      let veil = smoothstep(-1.2, 1.4, above) * exp(-max(above, 0.0) / reach);
      let hue = mix(vec3<f32>(0.10, 1.0, 0.52), vec3<f32>(0.46, 0.20, 1.0), smoothstep(2.0, 26.0, above));
      skyAurora += hue * veil * (0.22 + pow(ray, 2.0) * 1.5) * (0.85 - f * 0.2);
    }
  }
  skyLight += skyAurora * material.skyState.z;

  // The sun or moon, and the air glowing about it.
  let skyFromA = (skyAt - material.skyOrbA.xy) / max(material.skyOrbA.z, 0.1);
  let skyFromB = (skyAt - material.skyOrbB.xy) / max(material.skyOrbB.z, 0.1);
  let skyMarksA = sampleVapour(skyFromA * 0.16 + vec2<f32>(0.4, 0.2)).rb;
  let skyTurn = atan2(skyFromA.y, skyFromA.x) * 0.1592;
  let skyStreams = sampleVapourDirect(vec2<f32>(skyTurn, 0.3 + skyTime * 0.002)).a;
  let skyDiscA = skyDisc(skyFromA, material.skyOrbA.w, material.skyOrbToneA.rgb, material.skyOrbGlowA.rgb, skyMarksA);
  let skyDiscB = skyDisc(skyFromB, material.skyOrbB.w, material.skyOrbToneB.rgb, material.skyOrbGlowB.rgb, vec2<f32>(0.5));
  let skyAura = material.skyOrbGlowA.rgb * skyOrbitA + material.skyOrbGlowB.rgb * skyOrbitB;
  skyLight = mix(skyLight + skyAura, skyDiscA.rgb, skyDiscA.a);
  skyLight = mix(skyLight, skyDiscB.rgb, skyDiscB.a);
  skyLight += (material.skyOrbGlowA.rgb + 0.6) * skyCorona(skyFromA, material.skyOrbA.w, skyStreams);

  // High cloud, streaming away to the horizon; read again a step nearer the light to shade it.
  let skyLitness = clamp(skyOrbitA + skyOrbitB, 0.0, 1.0);
  let skyCover = material.skyCloudLit.w;
  if (skyCover > -1.0) {
    let skyDeck = vec2<f32>(skyAt.x / 76.0, 0.62) / (skyUp + 0.17);
    let skyDrift = vec2<f32>(skyTime * 0.0021, skyTime * 0.0006);
    let skyWarp = sampleVapour(skyDeck * 0.045 - skyDrift).rg - 0.5;
    let skyHighAt = skyDeck * vec2<f32>(0.085, 0.13) + skyWarp * 0.13 + skyDrift;
    let skyToLight = normalize(material.skyOrbA.xy - skyAt + vec2<f32>(0.001)) * vec2<f32>(1.0, -1.0) * 0.022;
    let skyHigh = sampleVapour(skyHighAt).r * 0.68 + sampleVapour(skyHighAt * 3.1 + 0.37).a * 0.32;
    let skyHighLit = sampleVapour(skyHighAt + skyToLight).r * 0.68 + sampleVapour((skyHighAt + skyToLight) * 3.1 + 0.37).a * 0.32;
    let skyThick = smoothstep(0.78 - skyCover * 0.42, 1.02 - skyCover * 0.30, skyHigh) * smoothstep(0.0, 0.10, skyUp);
    let skyRelief = clamp(0.5 + (skyHigh - skyHighLit) * 4.2, 0.0, 1.0);
    let skyLining = skyLitness * (1.0 - skyThick) * 2.2;
    let skyHighTone = mix(material.skyCloudShade.rgb, material.skyCloudLit.rgb, skyRelief) + (material.skyOrbGlowA.rgb * skyLitness + material.skyCloudLit.rgb * skyLitness) * (0.35 + skyLining);
    skyLight = mix(skyLight, skyHighTone, skyThick * 0.86);
  }

  // Heaped cloud standing along the horizon, two banks deep, bright along its tops.
  if (material.skyState.w > 0.5) {
    for (var bank = 1; bank >= 0; bank--) {
      let b = f32(bank);
      let across = skyAt.x * (0.0052 + b * 0.0016) + b * 0.43 + skyTime * (0.0007 + b * 0.0003);
      let heap = sampleVapour(vec2<f32>(across, 0.21 + b * 0.33)).r;
      let puff = sampleVapour(skyAt * (0.026 - b * 0.006) + vec2<f32>(skyTime * 0.0012, b * 0.5)).b;
      let crisp = sampleVapour(skyAt * 0.085 + vec2<f32>(b * 0.3, skyTime * 0.0016)).a;
      let top = skyHorizon + (heap - 0.24 + b * 0.10) * material.skyState.w * 1.9;
      let under = top - skyAt.y + (puff - 0.5) * 13.0 + (crisp - 0.5) * 4.6;
      let body = smoothstep(0.0, 2.6, under);
      let crest = exp(-max(under, 0.0) * 0.24);
      let lump = clamp(0.32 + (puff - 0.42) * 1.5 + (crisp - 0.5) * 0.5, 0.0, 1.0);
      let glow = clamp(skyOrbitA * 1.3 + skyOrbitB, 0.0, 1.0);
      let lit = clamp(lump * 0.62 + crest * 0.7, 0.0, 1.0);
      let base = mix(material.skyCloudShade.rgb, material.skyCloudLit.rgb, lit) + material.skyOrbGlowA.rgb * glow * (crest * 1.7 + 0.22);
      let sunk = smoothstep(0.0, 15.0, skyAt.y - skyHorizon + 3.0);
      let tone = mix(albedo * material.baseColor.rgb + material.skyOrbGlowA.rgb * glow * 0.35, base, sunk * (0.92 - b * 0.34));
      skyLight = mix(skyLight, tone, body * (0.94 - b * 0.16));
    }
  }
  albedo = skyLight;
`,
    },
  },
  gl: {
    header: HEADER.gl,
    fragment: {
      material: /* glsl */ `
  vec2 skyAt = vPosition.xy;
  float skyTime = material.skyState.x;
  float skyHorizon = material.skyCloudShade.w;
  float skyUp = max((skyAt.y - skyHorizon) / 76.0, 0.0);
  vec3 skyLight = albedo * material.baseColor.rgb;

  float skyBandAt = dot(skyAt - vec2(-8.0, 34.0), vec2(-0.42, 0.907));
  vec4 skyDust = sampleVapour(skyAt * 0.011 + vec2(0.31, 0.17));
  vec4 skyFine = sampleVapour(skyAt * 0.031);
  float skyBandIn = (skyBandAt + (skyDust.g - 0.5) * 14.0) / 11.0;
  float skyBand = exp(-skyBandIn * skyBandIn);
  float skyLane = smoothstep(0.35, 0.72, skyDust.r) * exp(-(skyBandAt / 4.5) * (skyBandAt / 4.5));
  vec3 skyMilk = mix(vec3(0.16, 0.20, 0.46), vec3(0.46, 0.30, 0.42), skyFine.r) * skyBand * (0.35 + skyFine.g * 0.9) * (1.0 - skyLane * 0.75);
  skyLight += skyMilk * material.skyState.y * 0.3 * smoothstep(0.02, 0.3, skyUp);

  vec3 skyStars = vec3(0.0);
  if (material.skyState.y > 0.0) {
    for (int layer = 0; layer < 2; layer++) {
      bool big = layer == 1;
      float grid = big ? 0.2 : 0.62;
      vec2 cell = floor(skyAt * grid);
      vec3 roll = skyHash(cell + float(layer) * 71.0);
      vec3 more = skyHash(cell + 19.7 + float(layer) * 31.0);
      vec2 centre = (cell + 0.2 + roll.xy * 0.6) / grid;
      float apart = length(skyAt - centre);
      float bright = more.x * more.x * more.x * (big ? 3.4 : 1.3);
      float shown = step(big ? 0.5 : 0.46 - skyBand * 0.36, more.y);
      float twinkle = 0.72 + 0.28 * sin(skyTime * (1.2 + more.z * 2.6) + roll.z * 6.28);
      float size = big ? 0.17 : 0.1;
      float spark = exp(-(apart / size) * (apart / size)) + (big ? 0.07 : 0.0) * exp(-apart * 2.6);
      skyStars += mix(vec3(0.68, 0.80, 1.25), vec3(1.25, 0.95, 0.68), roll.z) * spark * bright * shown * twinkle;
    }
  }
  float skyNearA = length(skyAt - material.skyOrbA.xy) / max(material.skyOrbA.z, 0.1);
  float skyNearB = length(skyAt - material.skyOrbB.xy) / max(material.skyOrbB.z, 0.1);
  float skyOrbitA = skyGlow(skyNearA, material.skyOrbA.w);
  float skyOrbitB = skyGlow(skyNearB, material.skyOrbB.w);
  skyLight += skyStars * material.skyState.y * smoothstep(0.0, 0.16, skyUp) * (1.0 - clamp(skyOrbitA * 1.6, 0.0, 0.9));

  vec3 skyAurora = vec3(0.0);
  if (material.skyState.z > 0.0) {
    for (int fold = 0; fold < 3; fold++) {
      float f = float(fold);
      float along = skyAt.x * 0.013 + f * 2.3;
      vec2 sway = sampleVapour(vec2(along * 0.21 + skyTime * 0.0045, 0.13 + f * 0.29)).rg - 0.5;
      float hem = skyHorizon + 26.0 + f * 9.5 + sin(along * 2.6 + skyTime * 0.07 + f) * 6.0 + sway.x * 26.0;
      float above = skyAt.y - hem;
      float ray = sampleVapour(vec2(skyAt.x * 0.022 + sway.y * 0.55 + f * 0.37, skyTime * 0.011 + f * 0.41)).g;
      float reach = 7.0 + ray * 24.0;
      float veil = smoothstep(-1.2, 1.4, above) * exp(-max(above, 0.0) / reach);
      vec3 hue = mix(vec3(0.10, 1.0, 0.52), vec3(0.46, 0.20, 1.0), smoothstep(2.0, 26.0, above));
      skyAurora += hue * veil * (0.22 + ray * ray * 1.5) * (0.85 - f * 0.2);
    }
  }
  skyLight += skyAurora * material.skyState.z;

  vec2 skyFromA = (skyAt - material.skyOrbA.xy) / max(material.skyOrbA.z, 0.1);
  vec2 skyFromB = (skyAt - material.skyOrbB.xy) / max(material.skyOrbB.z, 0.1);
  vec2 skyMarksA = sampleVapour(skyFromA * 0.16 + vec2(0.4, 0.2)).rb;
  float skyTurn = atan(skyFromA.y, skyFromA.x) * 0.1592;
  float skyStreams = sampleVapourDirect(vec2(skyTurn, 0.3 + skyTime * 0.002)).a;
  vec4 skyDiscA = skyDisc(skyFromA, material.skyOrbA.w, material.skyOrbToneA.rgb, material.skyOrbGlowA.rgb, skyMarksA);
  vec4 skyDiscB = skyDisc(skyFromB, material.skyOrbB.w, material.skyOrbToneB.rgb, material.skyOrbGlowB.rgb, vec2(0.5));
  vec3 skyAura = material.skyOrbGlowA.rgb * skyOrbitA + material.skyOrbGlowB.rgb * skyOrbitB;
  skyLight = mix(skyLight + skyAura, skyDiscA.rgb, skyDiscA.a);
  skyLight = mix(skyLight, skyDiscB.rgb, skyDiscB.a);
  skyLight += (material.skyOrbGlowA.rgb + 0.6) * skyCorona(skyFromA, material.skyOrbA.w, skyStreams);

  float skyLitness = clamp(skyOrbitA + skyOrbitB, 0.0, 1.0);
  float skyCover = material.skyCloudLit.w;
  if (skyCover > -1.0) {
    vec2 skyDeck = vec2(skyAt.x / 76.0, 0.62) / (skyUp + 0.17);
    vec2 skyDrift = vec2(skyTime * 0.0021, skyTime * 0.0006);
    vec2 skyWarp = sampleVapour(skyDeck * 0.045 - skyDrift).rg - 0.5;
    vec2 skyHighAt = skyDeck * vec2(0.085, 0.13) + skyWarp * 0.13 + skyDrift;
    vec2 skyToLight = normalize(material.skyOrbA.xy - skyAt + vec2(0.001)) * vec2(1.0, -1.0) * 0.022;
    float skyHigh = sampleVapour(skyHighAt).r * 0.68 + sampleVapour(skyHighAt * 3.1 + 0.37).a * 0.32;
    float skyHighLit = sampleVapour(skyHighAt + skyToLight).r * 0.68 + sampleVapour((skyHighAt + skyToLight) * 3.1 + 0.37).a * 0.32;
    float skyThick = smoothstep(0.78 - skyCover * 0.42, 1.02 - skyCover * 0.30, skyHigh) * smoothstep(0.0, 0.10, skyUp);
    float skyRelief = clamp(0.5 + (skyHigh - skyHighLit) * 4.2, 0.0, 1.0);
    float skyLining = skyLitness * (1.0 - skyThick) * 2.2;
    vec3 skyHighTone = mix(material.skyCloudShade.rgb, material.skyCloudLit.rgb, skyRelief) + (material.skyOrbGlowA.rgb * skyLitness + material.skyCloudLit.rgb * skyLitness) * (0.35 + skyLining);
    skyLight = mix(skyLight, skyHighTone, skyThick * 0.86);
  }

  if (material.skyState.w > 0.5) {
    for (int bank = 1; bank >= 0; bank--) {
      float b = float(bank);
      float across = skyAt.x * (0.0052 + b * 0.0016) + b * 0.43 + skyTime * (0.0007 + b * 0.0003);
      float heap = sampleVapour(vec2(across, 0.21 + b * 0.33)).r;
      float puff = sampleVapour(skyAt * (0.026 - b * 0.006) + vec2(skyTime * 0.0012, b * 0.5)).b;
      float crisp = sampleVapour(skyAt * 0.085 + vec2(b * 0.3, skyTime * 0.0016)).a;
      float top = skyHorizon + (heap - 0.24 + b * 0.10) * material.skyState.w * 1.9;
      float under = top - skyAt.y + (puff - 0.5) * 13.0 + (crisp - 0.5) * 4.6;
      float body = smoothstep(0.0, 2.6, under);
      float crest = exp(-max(under, 0.0) * 0.24);
      float lump = clamp(0.32 + (puff - 0.42) * 1.5 + (crisp - 0.5) * 0.5, 0.0, 1.0);
      float glow = clamp(skyOrbitA * 1.3 + skyOrbitB, 0.0, 1.0);
      float lit = clamp(lump * 0.62 + crest * 0.7, 0.0, 1.0);
      vec3 base = mix(material.skyCloudShade.rgb, material.skyCloudLit.rgb, lit) + material.skyOrbGlowA.rgb * glow * (crest * 1.7 + 0.22);
      float sunk = smoothstep(0.0, 15.0, skyAt.y - skyHorizon + 3.0);
      vec3 tone = mix(albedo * material.baseColor.rgb + material.skyOrbGlowA.rgb * glow * 0.35, base, sunk * (0.92 - b * 0.34));
      skyLight = mix(skyLight, tone, body * (0.94 - b * 0.16));
    }
  }
  albedo = skyLight;
`,
    },
  },
};

/** The material the sky's backing is painted with. */
export default function heavensMaterial() {
  const material = new UnlitMaterial({
    label: "heavens",
    vertexColors: true,
    fog: false,
    alphaMode: "blend",
    descriptor: { bitsGpu: [heavensBit], bitsGl: [heavensBit] },
    textures: { vapour: vapourTexture() },
  });
  // Drawn behind everything, whatever else is laid over it.
  material.state.depthMask = false;
  return material;
}
