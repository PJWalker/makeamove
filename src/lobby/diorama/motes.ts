/* eslint-disable @typescript-eslint/no-magic-numbers, import/avoid-importing-barrel-files */
import { Geometry3D, Mesh3D } from "@pixi/3d";
import type { ShaderBit } from "@pixi/3d";
import { HAZE_BINDINGS, paintBit, UnlitMaterial } from "./celBits";
import type { Diorama } from "./diorama";
import type { Vec3 } from "./kit";

/*
 * Things borne on the air by the hundred: snow, rain, embers, dust turning in
 * the light, spores and fireflies. Each kind is one mesh of small cards that
 * the GPU moves and turns to face the viewer, so a blizzard costs one draw.
 * Each drifts through a box of air, and comes back in where it left.
 */

const motesBit: ShaderBit = {
  name: "dioramaMotes",
  requires: [paintBit],
  interStage: { vMote: "vec4<f32>" },
  bindings: {
    material: {
      baseColor: "vec4<f32>",
      ...HAZE_BINDINGS,
      // The box of air: its lowest corner, then its size; and with them the seconds, and a mote's radius.
      moteFrom: "vec4<f32>",
      moteSpan: "vec4<f32>",
      // Metres a second it's borne, and how far it wanders.
      moteWind: "vec4<f32>",
      // How long a card is for its width, how fast and how deeply it twinkles, and how crisp its edge is.
      moteLook: "vec4<f32>",
    },
  },
  gpu: {
    vertex: {
      beforeTransform: /* wgsl */ `
  let moteHome = position.xyz;
  let moteRollA = fract(sin(dot(moteHome, vec3<f32>(12.9898, 78.233, 37.719))) * 43758.5453);
  let moteRollB = fract(sin(dot(moteHome, vec3<f32>(39.346, 11.135, 83.155))) * 24634.6345);
  let moteTime = material.moteFrom.w;
  let moteBlown = moteHome - material.moteFrom.xyz + material.moteWind.xyz * moteTime * (0.65 + moteRollA * 0.7);
  let moteShare = fract(moteBlown / material.moteSpan.xyz);
  var moteAt = material.moteFrom.xyz + moteShare * material.moteSpan.xyz;
  let motePhase = moteTime * (0.35 + moteRollB * 0.5) + moteRollA * 6.2832;
  moteAt += vec3<f32>(sin(motePhase), sin(motePhase * 1.31 + 2.0) * 0.6, cos(motePhase * 0.83)) * material.moteWind.w * (0.4 + moteRollB);
  let moteEdge = min(moteShare, vec3<f32>(1.0) - moteShare) * 7.0;
  let moteFade = clamp(min(moteEdge.x, min(moteEdge.y, moteEdge.z)), 0.0, 1.0);
  let moteEye = camera.uCameraPosition.xyz - moteAt;
  let moteFar = length(moteEye);
  let moteRight = vec3<f32>(camera.uViewMatrix[0][0], camera.uViewMatrix[1][0], camera.uViewMatrix[2][0]);
  let moteUp = vec3<f32>(camera.uViewMatrix[0][1], camera.uViewMatrix[1][1], camera.uViewMatrix[2][1]);
  let moteHeading = normalize(material.moteWind.xyz + vec3<f32>(0.0, 0.0001, 0.0));
  let moteLong = step(1.01, material.moteLook.x);
  let moteTall = normalize(mix(moteUp, moteHeading, moteLong));
  let moteSide = normalize(mix(moteRight, cross(moteTall, moteEye / max(moteFar, 0.001)), moteLong));
  let moteSize = material.moteSpan.w * (0.45 + 1.5 * moteRollB * moteRollB * moteRollB);
  position = vec4<f32>(moteAt + (moteSide * uv.x + moteTall * uv.y * material.moteLook.x) * moteSize, 1.0);
  let moteBeat = 0.5 + 0.5 * sin(moteTime * material.moteLook.y * (0.6 + moteRollB * 0.8) + moteRollA * 6.2832);
  let moteTwinkle = mix(1.0, moteBeat * moteBeat * moteBeat * 1.6, material.moteLook.z);
  let moteBloom = (1.0 - hazeShare(moteFar, material.hazeShape.x, material.hazeShape.y, material.hazeColour.a) * 0.8) * smoothstep(1.6, 4.5, moteFar);
`,
      end: "output.vMote = vec4<f32>(uv, moteFade * moteTwinkle * moteBloom, 0.0);",
    },
    fragment: {
      material: /* wgsl */ `
  let moteOut = length(input.vMote.xy);
  let moteSoft = pow(clamp(1.0 - moteOut, 0.0, 1.0), 1.8);
  let moteCrisp = smoothstep(1.0, 0.45, moteOut);
  albedo *= material.baseColor.rgb * mix(moteSoft, moteCrisp, material.moteLook.w) * input.vMote.z;
`,
    },
  },
  gl: {
    vertex: {
      beforeTransform: /* glsl */ `
  vec3 moteHome = position.xyz;
  float moteRollA = fract(sin(dot(moteHome, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float moteRollB = fract(sin(dot(moteHome, vec3(39.346, 11.135, 83.155))) * 24634.6345);
  float moteTime = material.moteFrom.w;
  vec3 moteBlown = moteHome - material.moteFrom.xyz + material.moteWind.xyz * moteTime * (0.65 + moteRollA * 0.7);
  vec3 moteShare = fract(moteBlown / material.moteSpan.xyz);
  vec3 moteAt = material.moteFrom.xyz + moteShare * material.moteSpan.xyz;
  float motePhase = moteTime * (0.35 + moteRollB * 0.5) + moteRollA * 6.2832;
  moteAt += vec3(sin(motePhase), sin(motePhase * 1.31 + 2.0) * 0.6, cos(motePhase * 0.83)) * material.moteWind.w * (0.4 + moteRollB);
  vec3 moteEdge = min(moteShare, vec3(1.0) - moteShare) * 7.0;
  float moteFade = clamp(min(moteEdge.x, min(moteEdge.y, moteEdge.z)), 0.0, 1.0);
  vec3 moteEye = uCameraPosition.xyz - moteAt;
  float moteFar = length(moteEye);
  vec3 moteRight = vec3(uViewMatrix[0][0], uViewMatrix[1][0], uViewMatrix[2][0]);
  vec3 moteUp = vec3(uViewMatrix[0][1], uViewMatrix[1][1], uViewMatrix[2][1]);
  vec3 moteHeading = normalize(material.moteWind.xyz + vec3(0.0, 0.0001, 0.0));
  float moteLong = step(1.01, material.moteLook.x);
  vec3 moteTall = normalize(mix(moteUp, moteHeading, moteLong));
  vec3 moteSide = normalize(mix(moteRight, cross(moteTall, moteEye / max(moteFar, 0.001)), moteLong));
  float moteSize = material.moteSpan.w * (0.45 + 1.5 * moteRollB * moteRollB * moteRollB);
  position = vec4(moteAt + (moteSide * uv.x + moteTall * uv.y * material.moteLook.x) * moteSize, 1.0);
  float moteBeat = 0.5 + 0.5 * sin(moteTime * material.moteLook.y * (0.6 + moteRollB * 0.8) + moteRollA * 6.2832);
  float moteTwinkle = mix(1.0, moteBeat * moteBeat * moteBeat * 1.6, material.moteLook.z);
  float moteBloom = (1.0 - hazeShare(moteFar, material.hazeShape.x, material.hazeShape.y, material.hazeColour.a) * 0.8) * smoothstep(1.6, 4.5, moteFar);
`,
      end: "vMote = vec4(uv, moteFade * moteTwinkle * moteBloom, 0.0);",
    },
    fragment: {
      material: /* glsl */ `
  float moteOut = length(vMote.xy);
  float moteSoft = pow(clamp(1.0 - moteOut, 0.0, 1.0), 1.8);
  float moteCrisp = smoothstep(1.0, 0.45, moteOut);
  albedo *= material.baseColor.rgb * mix(moteSoft, moteCrisp, material.moteLook.w) * vMote.z;
`,
    },
  },
};

export interface MotesOptions {
  count: number;
  /** The box of air they fill, from its lowest corner to its highest. */
  from: Vec3;
  to: Vec3;
  /** Their colours, in linear RGB; over 1 to burn. */
  colours: readonly Vec3[];
  /** A middling one's radius, in metres. */
  radius: number;
  /** Metres a second they're borne along, and how far each wanders about its way. */
  wind?: Vec3;
  wander?: number;
  /** How long each is for its width, drawn out along the wind, for rain and flying sparks. */
  long?: number;
  /** How fast they twinkle, and how deeply (0 to 1). */
  twinkle?: readonly [number, number];
  /** How crisp their edges are, from a soft glow (0) to a flake (1). */
  crisp?: number;
}

/** Fills a box of air with motes. */
export default function motes(
  d: Diorama,
  {
    count,
    from,
    to,
    colours,
    radius,
    wind = [0, 0, 0],
    wander = 0.3,
    long = 1,
    twinkle = [1, 0],
    crisp = 0,
  }: MotesOptions,
) {
  const material = d.adopt(
    new UnlitMaterial({
      label: "motes",
      vertexColors: true,
      fog: false,
      alphaMode: "blend",
      doubleSided: true,
      descriptor: { bitsGpu: [motesBit], bitsGl: [motesBit] },
    }),
  );
  material.state.blendMode = "add";
  material.state.depthMask = false;
  const span: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  material.data["moteSpan"] = [...span, radius];
  material.data["moteWind"] = [...wind, wander];
  material.data["moteLook"] = [long, ...twinkle, crisp];
  const positions = new Float32Array(count * 12);
  const colors = new Float32Array(count * 16);
  const uvs = new Float32Array(count * 8);
  const indices = new Uint32Array(count * 6);
  for (let mote = 0; mote < count; mote++) {
    const home: Vec3 = [
      from[0] + d.random() * span[0],
      from[1] + d.random() * span[1],
      from[2] + d.random() * span[2],
    ];
    const colour = d.pick(colours);
    for (const [corner, uv] of CORNERS.entries()) {
      positions.set(home, (mote * 4 + corner) * 3);
      colors.set([...colour, 1], (mote * 4 + corner) * 4);
      uvs.set(uv, (mote * 4 + corner) * 2);
    }
    const first = mote * 4;
    indices.set([first, first + 1, first + 2, first, first + 2, first + 3], mote * 6);
  }
  d.root.addChild(
    new Mesh3D({
      geometry: new Geometry3D({
        positions,
        normals: new Float32Array(count * 12).map((_, axis) => (axis % 3 === 2 ? 1 : 0)),
        colors,
        uvs,
        indices,
      }),
      material,
      castShadow: false,
      receiveShadow: false,
    }),
  );
  d.onPose((seconds) => {
    material.data["moteFrom"] = [...from, seconds];
  });
}

const CORNERS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];
