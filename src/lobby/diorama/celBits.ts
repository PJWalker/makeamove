import { BaseMaterial3D, createLightingBit } from "@pixi/3d";
import type { ShaderBit } from "@pixi/3d";
import type { Finish } from "./kit";

/*
 * How the backdrop's dioramas are lit, after the painted look of films like
 * Arcane: light and colour that run smoothly across a surface, but a hard
 * edge wherever a form turns from the light. There are no ink lines; a shape
 * stands out from what's behind it by its colour and value alone, so:
 *   - a surface turned to a light is lit, brightest where it faces it square
 *     on and easing off towards its edge, and then meets its shadow side in a
 *     crisp terminator, as a painter would cut it;
 *   - cast shadows are hard-edged too;
 *   - a torch's light falls off smoothly across the floor and walls;
 *   - the shadow side takes the colour of the sky above and the ground below
 *     rather than going grey;
 *   - an edge turned away from the viewer catches a hard rim of the light
 *     behind it, so a dark figure against a bright sky reads as a cut-out;
 *   - every surface is mottled a little, and its facets broken up a little,
 *     as if painted over rather than printed, so a wall isn't flat colour;
 *   - each surface takes the light as its stuff does (its finish): polished
 *     metal dark but for a hard highlight and the sky and ground reflected
 *     in it, velvet soft and darker face on but bright where it turns away,
 *     snow bright, glinting here and there, its shadows blue; crystal
 *     glowing from within, its facets each catching the light differently;
 *   - the air between the viewer and far things lays a haze over them.
 *
 * Each is a @pixi/3d shader bit, written twice: WGSL for WebGPU and GLSL for
 * WebGL.
 */

/** How a finish takes the light (kit.ts's `Finish`). */
interface Surface {
  /** How much of the light it scatters, as against reflects. */
  diffuse: number;
  /** How bright its highlights are, and how tight, as a power of how square on they face. */
  shine: number;
  tightness: number;
  /** How much its highlights and reflections take its own colour, as metal's do. */
  metal: number;
  /** How much it brightens where it turns away from the viewer, as velvet's nap does. */
  sheen: number;
  /** How much it glints, as snow does. */
  sparkle: number;
}
const SURFACES: Record<Finish, Surface> = {
  matte: {
    diffuse: 1,
    shine: 0.06,
    tightness: 8,
    metal: 0,
    sheen: 0,
    sparkle: 0,
  },
  metal: {
    diffuse: 0.3,
    shine: 2.4,
    tightness: 48,
    metal: 1,
    sheen: 0,
    sparkle: 0,
  },
  velvet: {
    diffuse: 0.7,
    shine: 0,
    tightness: 1,
    metal: 0,
    sheen: 0.9,
    sparkle: 0,
  },
  snow: {
    diffuse: 1.05,
    shine: 0.25,
    tightness: 12,
    metal: 0,
    sheen: 0.15,
    sparkle: 1,
  },
};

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
fn paintNoise3(p: vec3<f32>) -> vec3<f32> {
  return vec3<f32>(paintNoise(p), paintNoise(p + vec3<f32>(31.4, 7.7, 19.1)), paintNoise(p + vec3<f32>(-11.3, 23.9, 5.3)));
}
fn brushSwirl(p: vec3<f32>) -> vec3<f32> {
  return p + paintNoise3(p * 0.42) * 0.65;
}
fn brushDab(p: vec3<f32>) -> f32 {
  let broad = paintNoise(p * vec3<f32>(1.45, 4.4, 1.45));
  let bristle = paintNoise(p * vec3<f32>(4.2, 11.2, 4.2));
  return broad * 0.72 + bristle * 0.28;
}
fn hazeShare(toEye: f32, start: f32, density: f32, most: f32) -> f32 {
  let thick = max(toEye - start, 0.0) * density;
  return (1.0 - exp(-(thick * thick + thick) * 0.5)) * most;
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
vec3 paintNoise3(vec3 p) {
  return vec3(paintNoise(p), paintNoise(p + vec3(31.4, 7.7, 19.1)), paintNoise(p + vec3(-11.3, 23.9, 5.3)));
}
vec3 brushSwirl(vec3 p) {
  return p + paintNoise3(p * 0.42) * 0.65;
}
float brushDab(vec3 p) {
  float broad = paintNoise(p * vec3(1.45, 4.4, 1.45));
  float bristle = paintNoise(p * vec3(4.2, 11.2, 4.2));
  return broad * 0.72 + bristle * 0.28;
}
float hazeShare(float toEye, float start, float density, float most) {
  float thick = max(toEye - start, 0.0) * density;
  return (1.0 - exp(-(thick * thick + thick) * 0.5)) * most;
}
`,
};

/** The air of a diorama: its colour (linear RGB) and the most it covers, and where it starts and how fast it thickens. */
const HAZE_BINDINGS = {
  hazeColour: "vec4<f32>",
  hazeShape: "vec4<f32>",
} as const;

/** The shared header: noise and haze. */
const paintBit: ShaderBit = {
  name: "dioramaPaint",
  gpu: { header: NOISE.gpu },
  gl: { header: NOISE.gl },
};

/** Where on the solid a fragment is, in its own space, so the paint's mottle stays put as the piece moves. */
const localBit: ShaderBit = {
  name: "dioramaLocal",
  interStage: { vLocal: "vec3<f32>" },
  gpu: { vertex: { end: "output.vLocal = position.xyz;" } },
  gl: { vertex: { end: "vLocal = position.xyz;" } },
};

/** A lit surface's inputs: its finish, the light all around, and the haze; the paint mottled over it and its facets broken up. */
const celSurfaceBit: ShaderBit = {
  name: "celSurface",
  requires: [paintBit, localBit],
  bindings: {
    material: {
      baseColor: "vec4<f32>",
      // diffuse, shine, tightness, metal
      finishA: "vec4<f32>",
      // sheen, sparkle, rim
      finishB: "vec4<f32>",
      sky: "vec4<f32>",
      ground: "vec4<f32>",
      ...HAZE_BINDINGS,
    },
  },
  gpu: {
    fragment: {
      material: /* wgsl */ `
  let celLocal = input.vLocal;
  let celSwirl = brushSwirl(celLocal);
  let celBrush = brushDab(celSwirl);
  let celTemp = paintNoise(celSwirl * vec3<f32>(1.8, 3.6, 1.8) + vec3<f32>(9.2, 4.1, 13.7));
  let celBroken = mix(vec3<f32>(0.88, 0.97, 1.13), vec3<f32>(1.13, 1.01, 0.87), celTemp * 0.5 + 0.5);
  albedo *= material.baseColor.rgb * mix(vec3<f32>(1.0), celBroken, 0.55) * (1.0 + paintNoise(celLocal * 0.55) * 0.14 + celBrush * 0.2);
  normal = normalize(normal + paintNoise3(celSwirl * vec3<f32>(2.4, 5.6, 2.4)) * 0.24 + paintNoise3(celSwirl * 8.5) * 0.08);
  var viewDir = normalize(camera.uCameraPosition.xyz - input.vPosition);
  let celToEye = distance(camera.uCameraPosition.xyz, input.vPosition);
  let celDiffuse = material.finishA.x;
  let celShine = material.finishA.y;
  let celTightness = material.finishA.z;
  let celMetal = material.finishA.w;
  let celSheen = material.finishB.x;
  let celSparkle = material.finishB.y;
  let celRim = material.finishB.z;
  let celGrain = paintNoise(input.vPosition * 38.0 + viewDir * 3.0);
`,
    },
  },
  gl: {
    fragment: {
      material: /* glsl */ `
  vec3 celLocal = vLocal;
  vec3 celSwirl = brushSwirl(celLocal);
  float celBrush = brushDab(celSwirl);
  float celTemp = paintNoise(celSwirl * vec3(1.8, 3.6, 1.8) + vec3(9.2, 4.1, 13.7));
  vec3 celBroken = mix(vec3(0.88, 0.97, 1.13), vec3(1.13, 1.01, 0.87), celTemp * 0.5 + 0.5);
  albedo *= material.baseColor.rgb * mix(vec3(1.0), celBroken, 0.55) * (1.0 + paintNoise(celLocal * 0.55) * 0.14 + celBrush * 0.2);
  normal = normalize(normal + paintNoise3(celSwirl * vec3(2.4, 5.6, 2.4)) * 0.24 + paintNoise3(celSwirl * 8.5) * 0.08);
  vec3 viewDir = normalize(uCameraPosition.xyz - vPosition);
  float celToEye = distance(uCameraPosition.xyz, vPosition);
  float celDiffuse = material.finishA.x;
  float celShine = material.finishA.y;
  float celTightness = material.finishA.z;
  float celMetal = material.finishA.w;
  float celSheen = material.finishB.x;
  float celSparkle = material.finishB.y;
  float celRim = material.finishB.z;
  float celGrain = paintNoise(vPosition * 38.0 + viewDir * 3.0);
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
    // A painterly brushstroke terminator: broken up along the dab ridges rather than a razor-flat CG line.
    let celTurned = smoothstep(-0.02, 0.13, nDotL + celBrush * 0.13);
    let celGradient = mix(0.42, 1.0, smoothstep(0.02, 0.95, nDotL + celBrush * 0.08));
    celDirect += celLight * celTurned * celGradient * celDiffuse * albedo;
    // A highlight with a painted, hard edge, over a broader soft one.
    let celTint = mix(vec3<f32>(1.0), albedo, celMetal);
    let celHalf = pow(max(dot(normal, normalize(lightDir + viewDir)), 0.0), celTightness);
    celDirect += celLight * celTint * (smoothstep(0.42, 0.58, celHalf) + celHalf * 0.4) * celTurned * celShine;
    // A nap that catches the light where it turns away from the viewer.
    let celGrazing = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.0);
    let celFacing = dot(normal, lightDir);
    celDirect += celLight * albedo * celGrazing * clamp(celFacing + 0.5, 0.0, 1.0) * celSheen;
    // Glints, where a grain happens to face the light.
    celDirect += celLight * smoothstep(0.55, 0.62, celGrain) * celTurned * celSparkle * 2.5;
    // A rim where the surface turns away from the viewer and the light is behind it.
    let celEdge = smoothstep(0.55, 0.65, 1.0 - dot(normal, viewDir));
    let celBehind = clamp(-dot(lightDir, viewDir), 0.0, 1.0);
    celDirect += celLight * celBehind * celEdge * smoothstep(-0.35, -0.25, celFacing) * celRim * mix(albedo, vec3<f32>(1.0), 0.4);
`,
      gl: /* glsl */ `
    vec3 celLight = light.color * attenuation * shadow;
    float celTurned = smoothstep(-0.02, 0.13, nDotL + celBrush * 0.13);
    float celGradient = mix(0.42, 1.0, smoothstep(0.02, 0.95, nDotL + celBrush * 0.08));
    celDirect += celLight * celTurned * celGradient * celDiffuse * albedo;
    vec3 celTint = mix(vec3(1.0), albedo, celMetal);
    float celHalf = pow(max(dot(normal, normalize(lightDir + viewDir)), 0.0), celTightness);
    celDirect += celLight * celTint * (smoothstep(0.42, 0.58, celHalf) + celHalf * 0.4) * celTurned * celShine;
    float celGrazing = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.0);
    float celFacing = dot(normal, lightDir);
    celDirect += celLight * albedo * celGrazing * clamp(celFacing + 0.5, 0.0, 1.0) * celSheen;
    celDirect += celLight * smoothstep(0.55, 0.62, celGrain) * celTurned * celSparkle * 2.5;
    float celEdge = smoothstep(0.55, 0.65, 1.0 - dot(normal, viewDir));
    float celBehind = clamp(-dot(lightDir, viewDir), 0.0, 1.0);
    celDirect += celLight * celBehind * celEdge * smoothstep(-0.35, -0.25, celFacing) * celRim * mix(albedo, vec3(1.0), 0.4);
`,
    },
    postLighting: {
      gpu: /* wgsl */ `
  // The shadow side takes the sky's colour, shading smoothly to the ground's where it faces down.
  let celAround = mix(material.ground.rgb, material.sky.rgb, smoothstep(-0.8, 0.9, normal.y));
  // Snow's shadows are lit by the light bounced about inside it, and bluer.
  let celScattered = celAround * (1.0 + celSparkle * 0.35) * vec3<f32>(1.0 - celSparkle * 0.08, 1.0, 1.0 + celSparkle * 0.12);
  var celLit = celDirect + celScattered * albedo * celDiffuse;
  // Metal shows the sky and the ground, banded at the horizon as a painter would show chrome.
  let celAbove = smoothstep(-0.02, 0.06, reflect(-viewDir, normal).y);
  celLit += mix(material.ground.rgb * 0.6, material.sky.rgb * 1.6, celAbove) * albedo * celMetal;
  finalColor = mix(celLit, material.hazeColour.rgb, hazeShare(celToEye, material.hazeShape.x, material.hazeShape.y, material.hazeColour.a));
`,
      gl: /* glsl */ `
  vec3 celAround = mix(material.ground.rgb, material.sky.rgb, smoothstep(-0.8, 0.9, normal.y));
  vec3 celScattered = celAround * (1.0 + celSparkle * 0.35) * vec3(1.0 - celSparkle * 0.08, 1.0, 1.0 + celSparkle * 0.12);
  vec3 celLit = celDirect + celScattered * albedo * celDiffuse;
  float celAbove = smoothstep(-0.02, 0.06, reflect(-viewDir, normal).y);
  celLit += mix(material.ground.rgb * 0.6, material.sky.rgb * 1.6, celAbove) * albedo * celMetal;
  finalColor = mix(celLit, material.hazeColour.rgb, hazeShare(celToEye, material.hazeShape.x, material.hazeShape.y, material.hazeColour.a));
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
}

/** Sets a material's haze. */
export function setHaze(material: BaseMaterial3D, { colour, start, density, most }: Haze) {
  material.data["hazeColour"] = [...colour, most];
  material.data["hazeShape"] = [start, density, 0, 0];
}

/** What each lit material's surface is, to set its light all around later. */
const finishes = new WeakMap<BaseMaterial3D, Finish>();

/** A lit surface, coloured by its vertices, as every solid thing in a diorama is. */
export function celMaterial(finish: Finish) {
  const material = new BaseMaterial3D({
    label: `cel ${finish}`,
    vertexColors: true,
    fog: false,
    descriptor: {
      bitsGpu: [celSurfaceBit, celLightingBit],
      bitsGl: [celSurfaceBit, celLightingBit],
    },
  });
  const { diffuse, shine, tightness, metal, sheen, sparkle } = SURFACES[finish];
  material.data["finishA"] = [diffuse, shine, tightness, metal];
  material.data["finishB"] = [sheen, sparkle, 1, 0];
  finishes.set(material, finish);
  return material;
}

/** Sets a lit material's light all around, and how strong its rims are. */
export function setAround(material: BaseMaterial3D, { sky, ground }: Around, rim: number) {
  material.data["sky"] = [...sky, 1];
  material.data["ground"] = [...ground, 1];
  const { sheen, sparkle } = SURFACES[finishes.get(material) ?? "matte"];
  material.data["finishB"] = [sheen, sparkle, rim, 0];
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

/**
 * Turbulent, advected volumetric breath (fire, frost, acid) or the dark smoke
 * and vapour billowing around it. Uses `breathState` (time, intensity, head,
 * tail) and `breathStyle` (length, speed, smokeFlag, swirl). When `length` is
 * 0, renders as a 3D billowing puff rather than a directional jet.
 */
const breathBit: ShaderBit = {
  name: "dioramaBreath",
  requires: [paintBit, localBit],
  bindings: {
    material: {
      baseColor: "vec4<f32>",
      ...HAZE_BINDINGS,
      breathState: "vec4<f32>",
      breathStyle: "vec4<f32>",
    },
  },
  gpu: {
    fragment: {
      material: /* wgsl */ `
  let bTime = material.breathState.x;
  let bIntensity = material.breathState.y;
  let bHead = material.breathState.z;
  let bTail = material.breathState.w;
  let bLen = material.breathStyle.x;
  let bSpeed = material.breathStyle.y;
  let bSmoke = material.breathStyle.z;
  let bSwirl = material.breathStyle.w;
  let bIsJet = step(0.001, bLen);
  let bLocal = input.vLocal;
  let bZ = mix(0.45, clamp(bLocal.z / max(bLen, 0.001), 0.0, 1.0), bIsJet);
  let bAng = bZ * bSwirl * 6.28318 - bTime * 2.4;
  let bCos = cos(bAng);
  let bSin = sin(bAng);
  let bSpin = vec3<f32>(
    bLocal.x * bCos - bLocal.y * bSin,
    bLocal.x * bSin + bLocal.y * bCos,
    bLocal.z - bTime * bSpeed
  );
  let bN1 = paintNoise(bSpin * vec3<f32>(1.15, 1.15, 0.48));
  let bN2 = paintNoise(bSpin * vec3<f32>(2.6, 2.6, 1.2) + vec3<f32>(11.3, 4.7, -bTime * bSpeed * 0.55));
  let bN3 = paintNoise(bLocal * vec3<f32>(5.2, 5.2, 2.4) + vec3<f32>(-3.1, 8.9, -bTime * bSpeed * 1.45));
  let bTurb = clamp((bN1 * 0.52 + bN2 * 0.33 + bN3 * 0.15) * 0.5 + 0.5, 0.0, 1.0);
  let bView = normalize(camera.uCameraPosition.xyz - input.vPosition);
  let bFacing = abs(dot(normalize(normal), bView));
  let bSoft = pow(bFacing, mix(0.85, 1.85, bZ));
  let bCore = mix(0.6, 0.08, bZ) * bIsJet;
  let bDensity = smoothstep(0.14 + bZ * 0.28, 0.72 + bZ * 0.12, bTurb * 0.78 + bSoft * 0.52 + bCore * (1.0 - bZ));
  let bRipple = (bTurb - 0.5) * 0.22;
  let bFront = 1.0 - smoothstep(bHead - 0.22, bHead + 0.04, bZ - bRipple);
  let bBack = smoothstep(bTail - 0.04, bTail + 0.22, bZ + bRipple);
  let bWave = mix(1.0, bFront * bBack, bIsJet);
  let bTipFade = mix(1.0, 1.0 - smoothstep(0.7, 1.0, bZ - bRipple * 0.5), bIsJet);
  let bShape = bDensity * bSoft * bWave * bTipFade * bIntensity;
  let bFilament = pow(clamp(bTurb * bSoft * 1.35, 0.0, 1.0), 2.1) * (1.0 - bZ * 0.5);
  let bHaze = hazeShare(distance(camera.uCameraPosition.xyz, input.vPosition), material.hazeShape.x, material.hazeShape.y, material.hazeColour.a);
  let bFireCol = albedo * material.baseColor.rgb * (bShape * (1.15 + bFilament * 1.75)) * (1.0 - bHaze * 0.55);
  let bSmokeCol = mix(albedo * material.baseColor.rgb * (0.6 + bTurb * 0.6), material.hazeColour.rgb, bHaze * 0.7);
  albedo = mix(bFireCol, bSmokeCol, bSmoke);
  alpha *= mix(1.0, clamp(bShape * 0.78, 0.0, 0.85), bSmoke) * material.baseColor.a;
`,
    },
  },
  gl: {
    fragment: {
      material: /* glsl */ `
  float bTime = material.breathState.x;
  float bIntensity = material.breathState.y;
  float bHead = material.breathState.z;
  float bTail = material.breathState.w;
  float bLen = material.breathStyle.x;
  float bSpeed = material.breathStyle.y;
  float bSmoke = material.breathStyle.z;
  float bSwirl = material.breathStyle.w;
  float bIsJet = step(0.001, bLen);
  vec3 bLocal = vLocal;
  float bZ = mix(0.45, clamp(bLocal.z / max(bLen, 0.001), 0.0, 1.0), bIsJet);
  float bAng = bZ * bSwirl * 6.28318 - bTime * 2.4;
  float bCos = cos(bAng);
  float bSin = sin(bAng);
  vec3 bSpin = vec3(
    bLocal.x * bCos - bLocal.y * bSin,
    bLocal.x * bSin + bLocal.y * bCos,
    bLocal.z - bTime * bSpeed
  );
  float bN1 = paintNoise(bSpin * vec3(1.15, 1.15, 0.48));
  float bN2 = paintNoise(bSpin * vec3(2.6, 2.6, 1.2) + vec3(11.3, 4.7, -bTime * bSpeed * 0.55));
  float bN3 = paintNoise(bLocal * vec3(5.2, 5.2, 2.4) + vec3(-3.1, 8.9, -bTime * bSpeed * 1.45));
  float bTurb = clamp((bN1 * 0.52 + bN2 * 0.33 + bN3 * 0.15) * 0.5 + 0.5, 0.0, 1.0);
  vec3 bView = normalize(uCameraPosition.xyz - vPosition);
  float bFacing = abs(dot(normalize(normal), bView));
  float bSoft = pow(bFacing, mix(0.85, 1.85, bZ));
  float bCore = mix(0.6, 0.08, bZ) * bIsJet;
  float bDensity = smoothstep(0.14 + bZ * 0.28, 0.72 + bZ * 0.12, bTurb * 0.78 + bSoft * 0.52 + bCore * (1.0 - bZ));
  float bRipple = (bTurb - 0.5) * 0.22;
  float bFront = 1.0 - smoothstep(bHead - 0.22, bHead + 0.04, bZ - bRipple);
  float bBack = smoothstep(bTail - 0.04, bTail + 0.22, bZ + bRipple);
  float bWave = mix(1.0, bFront * bBack, bIsJet);
  float bTipFade = mix(1.0, 1.0 - smoothstep(0.7, 1.0, bZ - bRipple * 0.5), bIsJet);
  float bShape = bDensity * bSoft * bWave * bTipFade * bIntensity;
  float bFilament = pow(clamp(bTurb * bSoft * 1.35, 0.0, 1.0), 2.1) * (1.0 - bZ * 0.5);
  float bHaze = hazeShare(distance(uCameraPosition.xyz, vPosition), material.hazeShape.x, material.hazeShape.y, material.hazeColour.a);
  vec3 bFireCol = albedo * material.baseColor.rgb * (bShape * (1.15 + bFilament * 1.75)) * (1.0 - bHaze * 0.55);
  vec3 bSmokeCol = mix(albedo * material.baseColor.rgb * (0.6 + bTurb * 0.6), material.hazeColour.rgb, bHaze * 0.7);
  albedo = mix(bFireCol, bSmokeCol, bSmoke);
  alpha *= mix(1.0, clamp(bShape * 0.78, 0.0, 0.85), bSmoke) * material.baseColor.a;
`,
    },
  },
};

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

/** Turbulent, animated dragon breath: additive inferno (`smoke: false`) or billowing dark vapour (`smoke: true`). */
export function breathMaterial({
  length = 8,
  speed = 13,
  smoke = false,
  swirl = 0.55,
} = {}) {
  const material = new UnlitMaterial({
    label: smoke ? "breath smoke" : "breath jet",
    vertexColors: true,
    fog: false,
    doubleSided: true,
    alphaMode: "blend",
    descriptor: { bitsGpu: [breathBit], bitsGl: [breathBit] },
  });
  material.data["breathState"] = [0, 0, 0, 0];
  material.data["breathStyle"] = [length, speed, smoke ? 1 : 0, swirl];
  material.state.blendMode = smoke ? "normal" : "add";
  material.state.depthMask = false;
  return material;
}

/** Updates a `breathMaterial`'s animation state: `time`, `intensity` (0..1), advancing `head` (0..1), and detaching `tail` (0..1). */
export function setBreathState(
  material: BaseMaterial3D,
  time: number,
  intensity: number,
  head: number,
  tail: number,
) {
  material.data["breathState"] = [time, intensity, head, tail];
}

/** A material that does no lighting of its own. */
class UnlitMaterial extends BaseMaterial3D {
  override lit = false;
}
