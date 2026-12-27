import { BaseMaterial3D, createLightingBit } from "@pixi/3d";
import type { ShaderBit } from "@pixi/3d";
import { unit } from "./solid";
import { SURFACES } from "./surfaces";
import type { Finish } from "./surfaces";
import surfaceTexture from "./textures";
import { flutterBit, setWind, windBit } from "./wind";
import type { Wind } from "./wind";

/*
 * Painterly cel lighting (Arcane / MTG style): smooth form shading meeting a
 * crisp terminator with warm chromatic boost, hard cast shadows, sky/ground
 * bounce, omnidirectional Fresnel rim, domain-warped triplanar brushwork,
 * per-finish specular/velvet/snow/crystal response, and height-aware haze.
 * Written in both WGSL (WebGPU) and GLSL (WebGL).
 */

/** Paint's mottle: a smooth noise in [-1, 1] over 3D space, and three of it. */
const NOISE = {
  gpu: /* wgsl */ `
fn paintHash(p: vec3<f32>) -> f32 {
  return fract(sin(dot(p, vec3<f32>(127.1, 311.7, 74.7))) * 43758.5453);
}
fn paintNoise(p: vec3<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = mix(mix(paintHash(i), paintHash(i + vec3<f32>(1.0, 0.0, 0.0)), u.x),
              mix(paintHash(i + vec3<f32>(0.0, 1.0, 0.0)), paintHash(i + vec3<f32>(1.0, 1.0, 0.0)), u.x), u.y);
  let b = mix(mix(paintHash(i + vec3<f32>(0.0, 0.0, 1.0)), paintHash(i + vec3<f32>(1.0, 0.0, 1.0)), u.x),
              mix(paintHash(i + vec3<f32>(0.0, 1.0, 1.0)), paintHash(i + vec3<f32>(1.0, 1.0, 1.0)), u.x), u.y);
  return mix(a, b, u.z) * 2.0 - 1.0;
}
fn hazeShare(toEye: f32, start: f32, density: f32, most: f32) -> f32 {
  let thick = max(toEye - start, 0.0) * density;
  return (1.0 - exp(-(thick * thick + thick) * 0.5)) * most;
}
// Air glows round the sun or moon: a broad bloom about it, and a tighter one inside that.
fn hazeTowards(colour: vec3<f32>, along: vec3<f32>, sun: vec4<f32>, glow: vec3<f32>) -> vec3<f32> {
  let facing = max(dot(along, sun.xyz), 0.0);
  return colour + glow * sun.w * (0.34 * pow(facing, 5.0) + 0.6 * pow(facing, 28.0));
}
`,
  gl: /* glsl */ `
float paintHash(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}
float paintNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(paintHash(i), paintHash(i + vec3(1.0, 0.0, 0.0)), u.x),
                mix(paintHash(i + vec3(0.0, 1.0, 0.0)), paintHash(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);
  float b = mix(mix(paintHash(i + vec3(0.0, 0.0, 1.0)), paintHash(i + vec3(1.0, 0.0, 1.0)), u.x),
                mix(paintHash(i + vec3(0.0, 1.0, 1.0)), paintHash(i + vec3(1.0, 1.0, 1.0)), u.x), u.y);
  return mix(a, b, u.z) * 2.0 - 1.0;
}
float hazeShare(float toEye, float start, float density, float most) {
  float thick = max(toEye - start, 0.0) * density;
  return (1.0 - exp(-(thick * thick + thick) * 0.5)) * most;
}
vec3 hazeTowards(vec3 colour, vec3 along, vec4 sun, vec3 glow) {
  float facing = max(dot(along, sun.xyz), 0.0);
  return colour + glow * sun.w * (0.34 * pow(facing, 5.0) + 0.6 * pow(facing, 28.0));
}
`,
};

/** The air of a diorama: its colour (linear RGB) and the most it covers, and where it starts and how fast it thickens. */
export const HAZE_BINDINGS = {
  hazeColour: "vec4<f32>",
  hazeShape: "vec4<f32>",
  // Which way the sun or moon is, and how strongly the air glows round it; then the glow's colour.
  hazeSun: "vec4<f32>",
  hazeGlow: "vec4<f32>",
} as const;

/** The shared header: noise and haze. */
export const paintBit: ShaderBit = {
  name: "dioramaPaint",
  gpu: { header: NOISE.gpu },
  gl: { header: NOISE.gl },
};

/** Where on the solid a fragment is, in its own space, so the paint's mottle stays put as the piece moves. */
export const localBit: ShaderBit = {
  name: "dioramaLocal",
  interStage: { vLocal: "vec3<f32>" },
  gpu: { vertex: { end: "output.vLocal = position.xyz;" } },
  gl: { vertex: { end: "vLocal = position.xyz;" } },
};

/** A lit surface's inputs: its finish, triplanar detail & bump texture, the light all around, and the haze. */
const celSurfaceBit: ShaderBit = {
  name: "celSurface",
  requires: [paintBit, localBit],
  interStage: { vLocalNormal: "vec3<f32>" },
  textures: ["surfaceMap"],
  bindings: {
    material: {
      baseColor: "vec4<f32>",
      // diffuse, shine, tightness, metal
      finishA: "vec4<f32>",
      // sheen, sparkle, rim, tile
      finishB: "vec4<f32>",
      // bump, contrast, warp, macro
      finishC: "vec4<f32>",
      sky: "vec4<f32>",
      ground: "vec4<f32>",
      ...HAZE_BINDINGS,
    },
  },
  gpu: {
    vertex: { end: "output.vLocalNormal = input.aNormal;" },
    fragment: {
      material: /* wgsl */ `
  let celToEye = distance(camera.uCameraPosition.xyz, input.vPosition);
  let celNearSoft = mix(0.56, 1.0, smoothstep(2.0, 9.5, celToEye));
  let celTile = material.finishB.w;
  let celBump = material.finishC.x * celNearSoft;
  let celContrast = material.finishC.y * mix(0.68, 1.0, smoothstep(1.8, 8.5, celToEye));
  let celMacro = material.finishC.w;
  let celLocal = input.vLocal;
  let celAbsN = abs(input.vLocalNormal) + vec3<f32>(0.0001);
  let celPow = celAbsN * celAbsN * celAbsN * celAbsN;
  let celW = celPow / (celPow.x + celPow.y + celPow.z);
  let celSX = sampleSurfaceMap(celLocal.zy * celTile);
  let celSY = sampleSurfaceMap(celLocal.xz * celTile);
  let celSZ = sampleSurfaceMap(celLocal.xy * celTile);
  let celDetail = celSX * celW.x + celSY * celW.y + celSZ * celW.z;
  let celBrush = (celDetail.r - 0.5) * 2.0;
  let celBroken = mix(vec3<f32>(0.90, 0.96, 1.10), vec3<f32>(1.10, 1.01, 0.90), celDetail.g);
  var celMacroTone = 1.0;
  if (celMacro > 0.0) {
    celMacroTone += paintNoise(input.vLocal * 0.24) * celMacro;
  }
  albedo *= material.baseColor.rgb * mix(vec3<f32>(1.0), celBroken, 0.42) * (1.0 + celBrush * celContrast) * celMacroTone;
  let bx = celSX.ba * 2.0 - 1.0;
  let by = celSY.ba * 2.0 - 1.0;
  let bz = celSZ.ba * 2.0 - 1.0;
  let celBumpVec = vec3<f32>(by.x * celW.y + bz.x * celW.z, bx.y * celW.x + bz.y * celW.z, bx.x * celW.x + by.y * celW.y);
  let celTangentBump = celBumpVec - normal * dot(celBumpVec, normal);
  normal = normalize(normal + celTangentBump * celBump);
  var viewDir = normalize(camera.uCameraPosition.xyz - input.vPosition);
  let celDiffuse = material.finishA.x;
  let celShine = material.finishA.y;
  let celTightness = material.finishA.z;
  let celMetal = material.finishA.w;
  let celSheen = material.finishB.x;
  let celSparkle = material.finishB.y;
  let celRim = material.finishB.z;
`,
    },
  },
  gl: {
    vertex: { end: "vLocalNormal = aNormal;" },
    fragment: {
      material: /* glsl */ `
  float celToEye = distance(uCameraPosition.xyz, vPosition);
  float celNearSoft = mix(0.56, 1.0, smoothstep(2.0, 9.5, celToEye));
  float celTile = material.finishB.w;
  float celBump = material.finishC.x * celNearSoft;
  float celContrast = material.finishC.y * mix(0.68, 1.0, smoothstep(1.8, 8.5, celToEye));
  float celMacro = material.finishC.w;
  vec3 celLocal = vLocal;
  vec3 celAbsN = abs(vLocalNormal) + vec3(0.0001);
  vec3 celPow = celAbsN * celAbsN * celAbsN * celAbsN;
  vec3 celW = celPow / (celPow.x + celPow.y + celPow.z);
  vec4 celSX = sampleSurfaceMap(celLocal.zy * celTile);
  vec4 celSY = sampleSurfaceMap(celLocal.xz * celTile);
  vec4 celSZ = sampleSurfaceMap(celLocal.xy * celTile);
  vec4 celDetail = celSX * celW.x + celSY * celW.y + celSZ * celW.z;
  float celBrush = (celDetail.r - 0.5) * 2.0;
  vec3 celBroken = mix(vec3(0.90, 0.96, 1.10), vec3(1.10, 1.01, 0.90), celDetail.g);
  float celMacroTone = 1.0;
  if (celMacro > 0.0) {
    celMacroTone += paintNoise(vLocal * 0.24) * celMacro;
  }
  albedo *= material.baseColor.rgb * mix(vec3(1.0), celBroken, 0.42) * (1.0 + celBrush * celContrast) * celMacroTone;
  vec2 bx = celSX.ba * 2.0 - 1.0;
  vec2 by = celSY.ba * 2.0 - 1.0;
  vec2 bz = celSZ.ba * 2.0 - 1.0;
  vec3 celBumpVec = vec3(by.x * celW.y + bz.x * celW.z, bx.y * celW.x + bz.y * celW.z, bx.x * celW.x + by.y * celW.y);
  vec3 celTangentBump = celBumpVec - normal * dot(celBumpVec, normal);
  normal = normalize(normal + celTangentBump * celBump);
  vec3 viewDir = normalize(uCameraPosition.xyz - vPosition);
  float celDiffuse = material.finishA.x;
  float celShine = material.finishA.y;
  float celTightness = material.finishA.z;
  float celMetal = material.finishA.w;
  float celSheen = material.finishB.x;
  float celSparkle = material.finishB.y;
  float celRim = material.finishB.z;
`,
    },
  },
};

/**
 * A lighting bit whose loop also visits lights behind a surface, which the
 * library's loop skips: velvet's nap and the rim catch light from behind.
 * Everything else lit only from in front fades to nothing as it turns away.
 */
function backlit(bit: ShaderBit): ShaderBit {
  const skip = /\n\s*if \(nDotL <= 0\.0\) (?:{ continue; }|continue;)/g;
  const { gpu, gl } = bit;
  return {
    ...bit,
    gpu: { ...gpu, fragment: { lighting: gpu?.fragment?.["lighting"]?.replaceAll(skip, "") } },
    gl: { ...gl, fragment: { lighting: gl?.fragment?.["lighting"]?.replaceAll(skip, "") } },
  };
}

/** The cel lighting itself, for every light that reaches a surface; then the light all around, and the haze. */
const celLightingBit = backlit(
  createLightingBit({
    name: "celLighting",
    preLighting: {
      gpu: "var celDirect = vec3<f32>(0.0);",
      gl: "vec3 celDirect = vec3(0.0);",
    },
    perLight: {
      gpu: /* wgsl */ `
    let celLight = light.color * attenuation * shadow;
    let celTurned = smoothstep(-0.02, 0.14, nDotL + celBrush * 0.13);
    let celGradient = mix(0.38, 1.0, smoothstep(0.02, 0.92, nDotL + celBrush * 0.08));
    let celTermBand = smoothstep(-0.08, 0.08, nDotL) * (1.0 - smoothstep(0.08, 0.34, nDotL));
    let celTermWarm = mix(vec3<f32>(1.0), vec3<f32>(1.24, 0.93, 0.72), celTermBand * 0.62);
    celDirect += celLight * celTurned * celGradient * celDiffuse * albedo * celTermWarm;
    if (celShine > 0.0) {
      let celTint = mix(vec3<f32>(1.0), albedo, celMetal);
      let celHalf = pow(max(dot(normal, normalize(lightDir + viewDir)), 0.0), celTightness);
      celDirect += celLight * celTint * (smoothstep(0.42, 0.58, celHalf) + celHalf * 0.48) * celTurned * celShine;
    }
    let celFacing = dot(normal, lightDir);
    if (celSheen > 0.0) {
      let celGrazing = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.0);
      celDirect += celLight * albedo * celGrazing * clamp(celFacing + 0.5, 0.0, 1.0) * celSheen;
      if (celMetal < 0.05) {
        let celBack = pow(clamp(dot(viewDir, normalize(-lightDir + normal * 0.45)), 0.0, 1.0), 3.0);
        let celSssTint = mix(vec3<f32>(1.18, 1.08, 0.68), vec3<f32>(0.76, 0.94, 1.22), step(0.1, celSparkle));
        celDirect += celLight * albedo * celSssTint * celBack * (0.28 + celSheen * 0.65);
      }
    }
    let celEdge = smoothstep(0.42, 0.68, 1.0 - max(dot(normal, viewDir), 0.0));
    let celBehind = clamp(-dot(lightDir, viewDir) * 0.65 + 0.52, 0.0, 1.0);
    celDirect += celLight * celBehind * celEdge * smoothstep(-0.45, -0.14, celFacing) * celRim * 1.18 * mix(albedo, vec3<f32>(1.0), 0.52);
`,
      gl: /* glsl */ `
    vec3 celLight = light.color * attenuation * shadow;
    float celTurned = smoothstep(-0.02, 0.14, nDotL + celBrush * 0.13);
    float celGradient = mix(0.38, 1.0, smoothstep(0.02, 0.92, nDotL + celBrush * 0.08));
    float celTermBand = smoothstep(-0.08, 0.08, nDotL) * (1.0 - smoothstep(0.08, 0.34, nDotL));
    vec3 celTermWarm = mix(vec3(1.0), vec3(1.24, 0.93, 0.72), celTermBand * 0.62);
    celDirect += celLight * celTurned * celGradient * celDiffuse * albedo * celTermWarm;
    if (celShine > 0.0) {
      vec3 celTint = mix(vec3(1.0), albedo, celMetal);
      float celHalf = pow(max(dot(normal, normalize(lightDir + viewDir)), 0.0), celTightness);
      celDirect += celLight * celTint * (smoothstep(0.42, 0.58, celHalf) + celHalf * 0.48) * celTurned * celShine;
    }
    float celFacing = dot(normal, lightDir);
    if (celSheen > 0.0) {
      float celGrazing = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.0);
      celDirect += celLight * albedo * celGrazing * clamp(celFacing + 0.5, 0.0, 1.0) * celSheen;
      if (celMetal < 0.05) {
        float celBack = pow(clamp(dot(viewDir, normalize(-lightDir + normal * 0.45)), 0.0, 1.0), 3.0);
        vec3 celSssTint = mix(vec3(1.18, 1.08, 0.68), vec3(0.76, 0.94, 1.22), step(0.1, celSparkle));
        celDirect += celLight * albedo * celSssTint * celBack * (0.28 + celSheen * 0.65);
      }
    }
    float celEdge = smoothstep(0.42, 0.68, 1.0 - max(dot(normal, viewDir), 0.0));
    float celBehind = clamp(-dot(lightDir, viewDir) * 0.65 + 0.52, 0.0, 1.0);
    celDirect += celLight * celBehind * celEdge * smoothstep(-0.45, -0.14, celFacing) * celRim * 1.18 * mix(albedo, vec3(1.0), 0.52);
`,
    },
    postLighting: {
      gpu: /* wgsl */ `
  let celAround = mix(material.ground.rgb, material.sky.rgb, smoothstep(-0.8, 0.9, normal.y));
  let celScattered = celAround * (1.0 + celSparkle * 0.14) * vec3<f32>(1.0 - celSparkle * 0.12, 1.0, 1.0 + celSparkle * 0.18);
  var celLit = celDirect + celScattered * albedo * celDiffuse;
  if (celMetal > 0.0) {
    let celRefl = reflect(-viewDir, normal);
    let celAbove = smoothstep(-0.04, 0.12, celRefl.y);
    let celFresnel = 0.72 + 0.78 * pow(1.0 - max(dot(normal, viewDir), 0.0), 3.0);
    let celHorizon = exp(-abs(celRefl.y) * 9.0) * 0.38;
    celLit += (mix(material.ground.rgb * 0.55, material.sky.rgb * 1.65, celAbove) + material.sky.rgb * celHorizon) * albedo * celMetal * celFresnel;
  }
  let celLowMist = 1.0 + smoothstep(6.0, -5.0, input.vPosition.y) * 0.35;
  let celHazeAmt = hazeShare(celToEye, material.hazeShape.x, material.hazeShape.y * celLowMist, material.hazeColour.a);
  let celHazeCol = mix(material.hazeColour.rgb, mix(material.hazeColour.rgb, material.sky.rgb, 0.32), smoothstep(-1.0, 16.0, input.vPosition.y));
  let celAerial = mix(celLit, vec3<f32>(dot(celLit, vec3<f32>(0.2126, 0.7152, 0.0722))), celHazeAmt * 0.22);
  finalColor = mix(celAerial, hazeTowards(celHazeCol, -viewDir, material.hazeSun, material.hazeGlow.rgb), celHazeAmt);
`,
      gl: /* glsl */ `
  vec3 celAround = mix(material.ground.rgb, material.sky.rgb, smoothstep(-0.8, 0.9, normal.y));
  vec3 celScattered = celAround * (1.0 + celSparkle * 0.14) * vec3(1.0 - celSparkle * 0.12, 1.0, 1.0 + celSparkle * 0.18);
  vec3 celLit = celDirect + celScattered * albedo * celDiffuse;
  if (celMetal > 0.0) {
    vec3 celRefl = reflect(-viewDir, normal);
    float celAbove = smoothstep(-0.04, 0.12, celRefl.y);
    float celFresnel = 0.72 + 0.78 * pow(1.0 - max(dot(normal, viewDir), 0.0), 3.0);
    float celHorizon = exp(-abs(celRefl.y) * 9.0) * 0.38;
    celLit += (mix(material.ground.rgb * 0.55, material.sky.rgb * 1.65, celAbove) + material.sky.rgb * celHorizon) * albedo * celMetal * celFresnel;
  }
  float celLowMist = 1.0 + smoothstep(6.0, -5.0, vPosition.y) * 0.35;
  float celHazeAmt = hazeShare(celToEye, material.hazeShape.x, material.hazeShape.y * celLowMist, material.hazeColour.a);
  vec3 celHazeCol = mix(material.hazeColour.rgb, mix(material.hazeColour.rgb, material.sky.rgb, 0.32), smoothstep(-1.0, 16.0, vPosition.y));
  vec3 celAerial = mix(celLit, vec3(dot(celLit, vec3(0.2126, 0.7152, 0.0722))), celHazeAmt * 0.22);
  finalColor = mix(celAerial, hazeTowards(celHazeCol, -viewDir, material.hazeSun, material.hazeGlow.rgb), celHazeAmt);
`,
    },
  }),
);

/** Something that gives off its own light (flame, lava, a lit window): unshaded, burning through the haze more than solid things do. */
const glowBit: ShaderBit = {
  name: "dioramaGlow",
  requires: [paintBit],
  bindings: {
    material: { baseColor: "vec4<f32>", ...HAZE_BINDINGS, glow: "vec4<f32>" },
  },
  gpu: {
    fragment: {
      material: /* wgsl */ `
  albedo *= material.baseColor.rgb;
  let glowShare = hazeShare(distance(camera.uCameraPosition.xyz, input.vPosition), material.hazeShape.x, material.hazeShape.y, material.hazeColour.a) * 0.55 * (1.0 - material.glow.y);
  // Light laid over things (glow.x 1) just fades into the haze; a glowing solid takes its colour.
  albedo = mix(mix(albedo, material.hazeColour.rgb, glowShare), albedo * (1.0 - glowShare), material.glow.x);
  alpha *= material.baseColor.a;
`,
    },
  },
  gl: {
    fragment: {
      material: /* glsl */ `
  albedo *= material.baseColor.rgb;
  float glowShare = hazeShare(distance(uCameraPosition.xyz, vPosition), material.hazeShape.x, material.hazeShape.y, material.hazeColour.a) * 0.55 * (1.0 - material.glow.y);
  albedo = mix(mix(albedo, material.hazeColour.rgb, glowShare), albedo * (1.0 - glowShare), material.glow.x);
  alpha *= material.baseColor.a;
`,
    },
  },
};

/**
 * Crystal: glowing from within with its own colour, each flat facet lit
 * differently (one bright, the next dim) so it reads as cut and clear, with a
 * pale edge where it turns from the viewer and a glint off the odd facet.
 * Each facet's tone comes from which way it faces in the world, not the eye,
 * so moving the eye doesn't flicker it.
 */
const crystalBit: ShaderBit = {
  name: "dioramaCrystal",
  requires: [paintBit],
  bindings: { material: { baseColor: "vec4<f32>", ...HAZE_BINDINGS } },
  gpu: {
    fragment: {
      material: /* wgsl */ `
  let crystalFacing = floor(normal * 6.0) / 6.0;
  let crystalFacet = fract(sin(dot(crystalFacing, vec3<f32>(12.9898, 78.233, 37.719))) * 43758.545);
  let crystalView = normalize(camera.uCameraPosition.xyz - input.vPosition);
  let crystalEdge = pow(1.0 - abs(dot(normal, crystalView)), 2.5);
  let crystalGlint = smoothstep(0.75, 0.95, dot(reflect(-crystalView, normal), normalize(vec3<f32>(0.3, 1.0, 0.4)))) * 0.5;
  albedo = albedo * material.baseColor.rgb * (crystalFacet * 0.45 + normal.y * 0.25 + 0.55) + vec3<f32>(crystalEdge * 0.4 + crystalGlint);
  albedo = mix(albedo, material.hazeColour.rgb, hazeShare(distance(camera.uCameraPosition.xyz, input.vPosition), material.hazeShape.x, material.hazeShape.y, material.hazeColour.a) * 0.55);
  alpha *= 0.9;
`,
    },
  },
  gl: {
    fragment: {
      material: /* glsl */ `
  vec3 crystalFacing = floor(normal * 6.0) / 6.0;
  float crystalFacet = fract(sin(dot(crystalFacing, vec3(12.9898, 78.233, 37.719))) * 43758.545);
  vec3 crystalView = normalize(uCameraPosition.xyz - vPosition);
  float crystalEdge = pow(1.0 - abs(dot(normal, crystalView)), 2.5);
  float crystalGlint = smoothstep(0.75, 0.95, dot(reflect(-crystalView, normal), normalize(vec3(0.3, 1.0, 0.4)))) * 0.5;
  albedo = albedo * material.baseColor.rgb * (crystalFacet * 0.45 + normal.y * 0.25 + 0.55) + vec3(crystalEdge * 0.4 + crystalGlint);
  albedo = mix(albedo, material.hazeColour.rgb, hazeShare(distance(uCameraPosition.xyz, vPosition), material.hazeShape.x, material.hazeShape.y, material.hazeColour.a) * 0.55);
  alpha *= 0.9;
`,
    },
  },
};

/** The light all around a diorama, from the sky above and the ground below, in linear RGB. */
export interface Around {
  sky: readonly [number, number, number];
  ground: readonly [number, number, number];
}

/** The air of one diorama: its colour, and how thick it is. */
export interface Haze {
  /** Linear RGB. */
  colour: readonly [number, number, number];
  /** How far, in metres, before the haze starts. */
  start: number;
  /** How quickly it thickens past that, per metre. */
  density: number;
  /** The most it ever covers, so the farthest things still show a little. */
  most: number;
  /** The sun or moon shining through it, if there is one out. */
  scatter?: Scatter | undefined;
}

/** Light scattered through the air round the sun or moon. */
export interface Scatter {
  /** Which way the sun or moon is. */
  towards: readonly [number, number, number];
  /** Linear RGB. */
  colour: readonly [number, number, number];
}

/** Sets a material's haze. */
export function setHaze(material: BaseMaterial3D, { colour, start, density, most, scatter }: Haze) {
  material.data["hazeColour"] = [...colour, most];
  material.data["hazeShape"] = [start, density, 0, 0];
  material.data["hazeSun"] = scatter ? [...unit([...scatter.towards]), 1] : [0, 1, 0, 0];
  material.data["hazeGlow"] = [...(scatter?.colour ?? [0, 0, 0]), 1];
}

/** What each lit material's surface is, to set its light all around later. */
const finishes = new WeakMap<BaseMaterial3D, Finish>();

/** A lit surface, coloured by its vertices, textured and bump-mapped by its finish; it can be blown about by `wind`. */
export function celMaterial(finish: Finish, wind?: Wind) {
  const leafy = finish === "foliage";
  const stirred = [...(wind ? [windBit] : []), ...(leafy ? [flutterBit] : [])];
  const bits = [...stirred, celSurfaceBit, celLightingBit];
  const material = new BaseMaterial3D({
    label: `cel ${finish}${wind ? " windblown" : ""}`,
    vertexColors: true,
    fog: false,
    descriptor: {
      bitsGpu: bits,
      bitsGl: bits,
    },
    textures: {
      surfaceMap: surfaceTexture(finish),
    },
  });
  const { diffuse, shine, tightness, metal, sheen, sparkle, tile, bump, contrast, warp, macro } =
    SURFACES[finish];
  material.data["finishA"] = [diffuse, shine, tightness, metal];
  material.data["finishB"] = [sheen, sparkle, 1, tile];
  material.data["finishC"] = [bump, contrast, warp, macro];
  if (wind) setWind(material, wind, 0);
  // A leaf shows from both sides, each lit as the mass it's part of.
  if (leafy) material.state.culling = false;
  finishes.set(material, finish);
  return material;
}

/** Sets a lit material's light all around, and how strong its rims are. */
export function setAround(material: BaseMaterial3D, { sky, ground }: Around, rim: number) {
  material.data["sky"] = [...sky, 1];
  material.data["ground"] = [...ground, 1];
  const surface = SURFACES[finishes.get(material) ?? "matte"];
  const { sheen, sparkle, tile } = surface;
  material.data["finishB"] = [sheen, sparkle, rim * surface.rim, tile];
}

/**
 * Something that shines by its own light; `additive`, light laid over what's
 * behind it (shafts, sparks, haze); `sky`, far beyond the haze and fading in
 * with its alpha.
 */
export function glowMaterial({ additive = false, sky = false } = {}) {
  const material = new UnlitMaterial({
    label: ["glow", additive ? "additive" : "", sky ? "sky" : ""].join(" "),
    vertexColors: true,
    fog: false,
    alphaMode: additive || sky ? "blend" : "opaque",
    descriptor: { bitsGpu: [glowBit], bitsGl: [glowBit] },
  });
  material.data["glow"] = [additive ? 1 : 0, sky ? 1 : 0, 0, 0];
  if (additive) material.state.blendMode = "add";
  if (additive || sky) material.state.depthMask = false;
  return material;
}

/** Clear, glowing crystal, its facets catching the light. */
export function crystalMaterial() {
  return new UnlitMaterial({
    label: "crystal",
    vertexColors: true,
    fog: false,
    alphaMode: "blend",
    descriptor: { bitsGpu: [crystalBit], bitsGl: [crystalBit] },
  });
}

/** A material that does no lighting of its own. */
export class UnlitMaterial extends BaseMaterial3D {
  override lit = false;
}
