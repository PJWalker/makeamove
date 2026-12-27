/* eslint-disable @typescript-eslint/no-magic-numbers, import/avoid-importing-barrel-files */
import type { ShaderBit } from "@pixi/3d";
import { Geometry3D, Mesh3D } from "@pixi/3d";
import { HAZE_BINDINGS, paintBit, UnlitMaterial } from "./celBits";
import type { Diorama } from "./diorama";
import type { Vec3 } from "./kit";
import vapourTexture from "./vapourTexture";

/*
 * Mist and seas of cloud: sheets of drifting vapour, thick in some places and
 * parted in others, lit on the side of the sun or moon and glowing round it.
 * Lying flat, a few of them stacked make a cloud sea; standing, they're banks
 * of mist between one depth of a scene and the next.
 */

const vapourBit: ShaderBit = {
  name: "dioramaVapour",
  requires: [paintBit],
  textures: ["vapour"],
  interStage: { vSheet: "vec2<f32>" },
  bindings: {
    material: {
      baseColor: "vec4<f32>",
      ...HAZE_BINDINGS,
      // Colour where it's lit, and how thick it is.
      vapourLit: "vec4<f32>",
      // Colour where it's in shadow, and how much of the sheet it covers.
      vapourShade: "vec4<f32>",
      // Seconds, drift across a second, how many metres its shapes are, and where in the noise it is.
      vapourState: "vec4<f32>",
      // How flat it lies (1) or how upright it stands (0), how soft its edges are, and whether it's heaped (1).
      vapourLie: "vec4<f32>",
    },
  },
  gpu: {
    vertex: { end: "output.vSheet = uv;" },
    fragment: {
      material: /* wgsl */ `
  let vpFlat = material.vapourLie.x;
  let vpAt = mix(input.vPosition.xy * vec2<f32>(1.0, 1.7), input.vPosition.xz, vpFlat) / material.vapourState.z;
  let vpTime = material.vapourState.x;
  let vpDrift = vec2<f32>(vpTime * material.vapourState.y / material.vapourState.z, vpTime * 0.0035);
  let vpSpot = vpAt * 0.16 + material.vapourState.w - vpDrift * 0.16;
  let vpWarp = sampleVapour(vpSpot * 0.6 + vec2<f32>(vpTime * 0.0013, 0.4)).rg - 0.5;
  let vpBroad = sampleVapour(vpSpot + vpWarp * 0.16).r;
  let vpFine = sampleVapour(vpSpot * 2.9 - vpDrift * 0.2 + vpWarp * 0.3).a;
  let vpThick = vpBroad * 0.72 + vpFine * 0.28;
  let vpSun = normalize(mix(vec2<f32>(material.hazeSun.x, material.hazeSun.y), material.hazeSun.xz, vpFlat) + vec2<f32>(0.0001)) * 0.03;
  let vpNearer = sampleVapour(vpSpot + vpWarp * 0.16 + vpSun).r * 0.72 + vpFine * 0.28;
  let vpCover = material.vapourShade.w;
  let vpWisp = smoothstep(1.0 - vpCover, 1.0 - vpCover + material.vapourLie.y, vpThick);
  let vpLumps = sampleVapour(input.vPosition.xy / material.vapourState.z * 0.3 + material.vapourState.w * 3.0 - vpDrift * 0.3).b;
  let vpHeight = sampleVapour(vec2<f32>(vpSpot.x * 0.8, material.vapourState.w)).r;
  let vpUnder = 0.2 + vpHeight * 0.85 - input.vSheet.y + (vpLumps - 0.5) * 0.42 + (vpFine - 0.5) * 0.16;
  let vpHeaped = material.vapourLie.z;
  let vpBody = mix(vpWisp, smoothstep(0.0, 0.1, vpUnder), vpHeaped);
  let vpMound = clamp(exp(-max(vpUnder, 0.0) * 3.4) * 0.85 + (vpLumps - 0.45) * 0.9, 0.0, 1.0);
  let vpLight = mix(clamp(0.5 + (vpThick - vpNearer) * 4.0 + (vpFine - 0.5) * 0.35, 0.0, 1.0), vpMound, vpHeaped);
  let vpEye = input.vPosition - camera.uCameraPosition.xyz;
  let vpFar = length(vpEye);
  let vpAlong = vpEye / max(vpFar, 0.001);
  let vpEdge = min(min(input.vSheet.x, 1.0 - input.vSheet.x) * 4.0, mix(min(input.vSheet.y, 1.0 - input.vSheet.y) * mix(2.6, 4.0, vpFlat), 1.0, vpHeaped));
  let vpTone = hazeTowards(mix(material.vapourShade.rgb, material.vapourLit.rgb, vpLight), vpAlong, material.hazeSun, material.hazeGlow.rgb * (0.7 + vpLight * 0.7));
  let vpHaze = hazeShare(vpFar, material.hazeShape.x, material.hazeShape.y, material.hazeColour.a) * 0.7;
  albedo = mix(vpTone, hazeTowards(material.hazeColour.rgb, vpAlong, material.hazeSun, material.hazeGlow.rgb), vpHaze) * material.baseColor.rgb;
  alpha = vpBody * material.vapourLit.w * smoothstep(0.0, 1.0, clamp(vpEdge, 0.0, 1.0)) * smoothstep(2.0, 8.0, vpFar);
`,
    },
  },
  gl: {
    vertex: { end: "vSheet = uv;" },
    fragment: {
      material: /* glsl */ `
  float vpFlat = material.vapourLie.x;
  vec2 vpAt = mix(vPosition.xy * vec2(1.0, 1.7), vPosition.xz, vpFlat) / material.vapourState.z;
  float vpTime = material.vapourState.x;
  vec2 vpDrift = vec2(vpTime * material.vapourState.y / material.vapourState.z, vpTime * 0.0035);
  vec2 vpSpot = vpAt * 0.16 + material.vapourState.w - vpDrift * 0.16;
  vec2 vpWarp = sampleVapour(vpSpot * 0.6 + vec2(vpTime * 0.0013, 0.4)).rg - 0.5;
  float vpBroad = sampleVapour(vpSpot + vpWarp * 0.16).r;
  float vpFine = sampleVapour(vpSpot * 2.9 - vpDrift * 0.2 + vpWarp * 0.3).a;
  float vpThick = vpBroad * 0.72 + vpFine * 0.28;
  vec2 vpSun = normalize(mix(vec2(material.hazeSun.x, material.hazeSun.y), material.hazeSun.xz, vpFlat) + vec2(0.0001)) * 0.03;
  float vpNearer = sampleVapour(vpSpot + vpWarp * 0.16 + vpSun).r * 0.72 + vpFine * 0.28;
  float vpCover = material.vapourShade.w;
  float vpWisp = smoothstep(1.0 - vpCover, 1.0 - vpCover + material.vapourLie.y, vpThick);
  float vpLumps = sampleVapour(vPosition.xy / material.vapourState.z * 0.3 + material.vapourState.w * 3.0 - vpDrift * 0.3).b;
  float vpHeight = sampleVapour(vec2(vpSpot.x * 0.8, material.vapourState.w)).r;
  float vpUnder = 0.2 + vpHeight * 0.85 - vSheet.y + (vpLumps - 0.5) * 0.42 + (vpFine - 0.5) * 0.16;
  float vpHeaped = material.vapourLie.z;
  float vpBody = mix(vpWisp, smoothstep(0.0, 0.1, vpUnder), vpHeaped);
  float vpMound = clamp(exp(-max(vpUnder, 0.0) * 3.4) * 0.85 + (vpLumps - 0.45) * 0.9, 0.0, 1.0);
  float vpLight = mix(clamp(0.5 + (vpThick - vpNearer) * 4.0 + (vpFine - 0.5) * 0.35, 0.0, 1.0), vpMound, vpHeaped);
  vec3 vpEye = vPosition - uCameraPosition.xyz;
  float vpFar = length(vpEye);
  vec3 vpAlong = vpEye / max(vpFar, 0.001);
  float vpEdge = min(min(vSheet.x, 1.0 - vSheet.x) * 4.0, mix(min(vSheet.y, 1.0 - vSheet.y) * mix(2.6, 4.0, vpFlat), 1.0, vpHeaped));
  vec3 vpTone = hazeTowards(mix(material.vapourShade.rgb, material.vapourLit.rgb, vpLight), vpAlong, material.hazeSun, material.hazeGlow.rgb * (0.7 + vpLight * 0.7));
  float vpHaze = hazeShare(vpFar, material.hazeShape.x, material.hazeShape.y, material.hazeColour.a) * 0.7;
  albedo = mix(vpTone, hazeTowards(material.hazeColour.rgb, vpAlong, material.hazeSun, material.hazeGlow.rgb), vpHaze) * material.baseColor.rgb;
  alpha = vpBody * material.vapourLit.w * smoothstep(0.0, 1.0, clamp(vpEdge, 0.0, 1.0)) * smoothstep(2.0, 8.0, vpFar);
`,
    },
  },
};

export interface VapourOptions {
  /** Where the middle of the sheet is; a standing one's foot is half its height below. */
  at: Vec3;
  /** Metres across, and deep (lying) or tall (standing). */
  size: readonly [number, number];
  lit: Vec3;
  shade: Vec3;
  /** Whether it stands, facing the viewer, rather than lying flat. */
  stands?: boolean;
  /** Whether it stands in heaps, billowing along its top, rather than in wisps. */
  heaped?: boolean;
  /** How thick it is at its thickest, and how much of the sheet it covers, each 0 to 1. */
  thick?: number;
  cover?: number;
  /** How gradually it thins out at its edges. */
  soft?: number;
  /** Metres a second it drifts across, and how many metres its shapes are. */
  drift?: number;
  grain?: number;
}

/** Hangs a sheet of vapour in `d`. */
export default function vapour(
  d: Diorama,
  {
    at: [x, y, z],
    size: [across, deep],
    lit,
    shade,
    stands = false,
    heaped = false,
    thick = 0.8,
    cover = 0.6,
    soft = 0.4,
    drift = 0.35,
    grain = 6,
  }: VapourOptions,
) {
  const material = d.adopt(
    new UnlitMaterial({
      label: "vapour",
      fog: false,
      alphaMode: "blend",
      doubleSided: true,
      descriptor: { bitsGpu: [vapourBit], bitsGl: [vapourBit] },
      textures: { vapour: vapourTexture() },
    }),
  );
  material.state.depthMask = false;
  material.data["vapourLit"] = [...lit, thick];
  material.data["vapourShade"] = [...shade, cover];
  material.data["vapourLie"] = [stands ? 0 : 1, soft, heaped ? 1 : 0, 0];
  const place = d.random();
  const [w, h] = [across / 2, deep / 2];
  const corners: readonly Vec3[] = stands
    ? [
        [x - w, y - h, z],
        [x + w, y - h, z],
        [x + w, y + h, z],
        [x - w, y + h, z],
      ]
    : [
        [x - w, y, z + h],
        [x + w, y, z + h],
        [x + w, y, z - h],
        [x - w, y, z - h],
      ];
  const facing: Vec3 = stands ? [0, 0, 1] : [0, 1, 0];
  d.root.addChild(
    new Mesh3D({
      geometry: new Geometry3D({
        positions: new Float32Array(corners.flat()),
        normals: new Float32Array(corners.flatMap(() => facing)),
        uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
        indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
      }),
      material,
      castShadow: false,
      receiveShadow: false,
    }),
  );
  d.onPose((seconds) => {
    material.data["vapourState"] = [seconds, drift, grain, place];
  });
}

/** A sea of cloud, its tops about `top` high: billowing banks, one behind another, each drifting at its own pace. */
export function cloudSea(
  d: Diorama,
  {
    top,
    lit,
    shade,
    near = -9,
    far = -60,
    banks = 9,
    tall = 7,
    drift = 0.35,
  }: {
    top: number;
    lit: Vec3;
    shade: Vec3;
    near?: number;
    far?: number;
    banks?: number;
    /** How tall a bank near by is; farther ones are taller. */
    tall?: number;
    drift?: number;
  },
) {
  for (let bank = 0; bank < banks; bank++) {
    const back = 1 - bank / (banks - 1);
    const height = tall * (1 + back * 0.8);
    vapour(d, {
      at: [0, top - height * 0.3, near + (far - near) * back],
      size: [110 + back * 130, height],
      lit,
      shade,
      stands: true,
      heaped: true,
      thick: 0.9,
      drift: drift * d.between(0.6, 1.3) * (bank % 2 === 0 ? 1 : -1),
      grain: 5 + back * 6,
    });
  }
}
