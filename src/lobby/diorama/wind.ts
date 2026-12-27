import type { BaseMaterial3D, ShaderBit } from "@pixi/3d";

/**
 * Cloth and hair blown about: waves running out from the part's own pivot,
 * where it's held, and growing the farther they get from it. The light runs
 * along them too, as the surface tips.
 */
export const windBit: ShaderBit = {
  name: "dioramaWind",
  bindings: {
    // Seconds, how far it's blown, how far from the pivot it's blown so far, and how quick the waves come.
    material: { wind: "vec4<f32>" },
  },
  gpu: {
    vertex: {
      beforeTransform: /* wgsl */ `
  let windFar = length(position.xyz);
  let windLoose = smoothstep(0.12, 1.0, windFar / material.wind.z) * material.wind.y;
  let windRun = material.wind.x * material.wind.w - windFar * 5.2 + position.x * 1.6;
  let windGust = 0.65 + 0.35 * sin(material.wind.x * 0.61);
  let windSwell = sin(windRun) * 0.7 + sin(windRun * 1.83 + position.x * 5.0 + 1.1) * 0.3;
  let windLean = cos(windRun) * windLoose * windGust;
  position += vec4<f32>(windSwell * 0.45, abs(windSwell) * 0.16, windSwell, 0.0) * windLoose * windGust;
  normal = normalize(normal + vec3<f32>(windLean * 1.6, windLean * 3.4, 0.0));
`,
    },
  },
  gl: {
    vertex: {
      beforeTransform: /* glsl */ `
  float windFar = length(position.xyz);
  float windLoose = smoothstep(0.12, 1.0, windFar / material.wind.z) * material.wind.y;
  float windRun = material.wind.x * material.wind.w - windFar * 5.2 + position.x * 1.6;
  float windGust = 0.65 + 0.35 * sin(material.wind.x * 0.61);
  float windSwell = sin(windRun) * 0.7 + sin(windRun * 1.83 + position.x * 5.0 + 1.1) * 0.3;
  float windLean = cos(windRun) * windLoose * windGust;
  position += vec4(windSwell * 0.45, abs(windSwell) * 0.16, windSwell, 0.0) * windLoose * windGust;
  normal = normalize(normal + vec3(windLean * 1.6, windLean * 3.4, 0.0));
`,
    },
  },
};

/** How a windblown material moves: how far (metres), how far from its pivot it's blown that far, and how quick the waves come. */
export interface Wind {
  blown: number;
  reach: number;
  pace: number;
}

/** Moves a windblown material's clock on. */
export function setWind(material: BaseMaterial3D, { blown, reach, pace }: Wind, seconds: number) {
  material.data["wind"] = [seconds, blown, reach, pace];
}

/** Leaves and grass stirring where they grow, as gusts pass over them. */
export const flutterBit: ShaderBit = {
  name: "dioramaFlutter",
  bindings: { material: { flutter: "vec4<f32>" } },
  gpu: {
    vertex: {
      beforeTransform: /* wgsl */ `
  let stirAt = material.flutter.x;
  let stirGust = 0.45 + 0.55 * sin(stirAt * 0.7 - position.x * 0.24 - position.z * 0.16);
  let stirWave = vec3<f32>(
    sin(stirAt * 2.3 + position.y * 3.1 + position.z * 2.3),
    sin(stirAt * 3.1 + position.x * 4.1 + position.z * 1.9) * 0.5,
    sin(stirAt * 1.9 + position.x * 2.9 + position.y * 2.1));
  position += vec4<f32>(stirWave * stirGust * material.flutter.y, 0.0);
`,
    },
  },
  gl: {
    vertex: {
      beforeTransform: /* glsl */ `
  float stirAt = material.flutter.x;
  float stirGust = 0.45 + 0.55 * sin(stirAt * 0.7 - position.x * 0.24 - position.z * 0.16);
  vec3 stirWave = vec3(
    sin(stirAt * 2.3 + position.y * 3.1 + position.z * 2.3),
    sin(stirAt * 3.1 + position.x * 4.1 + position.z * 1.9) * 0.5,
    sin(stirAt * 1.9 + position.x * 2.9 + position.y * 2.1));
  position += vec4(stirWave * stirGust * material.flutter.y, 0.0);
`,
    },
  },
};

/** How far a leaf stirs, in metres. */
const STIR = 0.014;

/** Moves the leaves' clock on. */
export function setFlutter(material: BaseMaterial3D, seconds: number) {
  material.data["flutter"] = [seconds, STIR, 0, 0];
}
