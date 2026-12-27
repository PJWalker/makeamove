/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { BaseMaterial3D, ShaderBit } from "@pixi/3d";
import { HAZE_BINDINGS, localBit, paintBit, UnlitMaterial } from "./celBits";
import { halo, shine } from "./fire";
import type { Glow } from "./fire";
import { blend, linear, shade } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { icosahedron } from "./polyhedra";
import { lumpy } from "./props";
import { scale } from "./vec";
import { cone, cylinder, sphere } from "./solids";

/*
 * A dragon's breath weapon: an incandescent throat furnace that ignites during
 * the inhale, a dark billowing mantle of soot/mist/fumes, layered turbulent
 * volumetric jet shells whose wavefront erupts forward and detaches from the
 * jaws, tumbling 3D fireballs & smoke clouds, high-velocity streaking embers
 * or shards, and two dynamic lights illuminating fangs and cavern.
 */

export interface BreathSpec {
  breath: Glow;
  light: string;
  smoke: string;
}

interface Plume {
  part: Piece;
  smoke: boolean;
  speed: number;
  phase: number;
  spread: [number, number];
  rise: number;
  size: [number, number];
  spin: [number, number, number];
  reach: number;
}

interface Streak {
  part: Piece;
  speed: number;
  phase: number;
  dir: [number, number];
  reach: number;
  drop: number;
  smoulder: boolean;
}

const JET_LENGTH = 8.8;
const SMOKE_LENGTH = 9.4;
const ORIGIN: Vec3 = [0, -0.1, 0.72];

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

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
  let bFireCol = min(albedo * material.baseColor.rgb * (bShape * (2.2 + bFilament * 4.2)) * (1.0 - bHaze * 0.4), vec3<f32>(16.0));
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
  vec3 bFireCol = min(albedo * material.baseColor.rgb * (bShape * (2.2 + bFilament * 4.2)) * (1.0 - bHaze * 0.4), vec3(16.0));
  vec3 bSmokeCol = mix(albedo * material.baseColor.rgb * (0.6 + bTurb * 0.6), material.hazeColour.rgb, bHaze * 0.7);
  albedo = mix(bFireCol, bSmokeCol, bSmoke);
  alpha *= mix(1.0, clamp(bShape * 0.78, 0.0, 0.85), bSmoke) * material.baseColor.a;
`,
    },
  },
};

function breathMaterial({ length = 8, speed = 13, smoke = false, swirl = 0.55 } = {}) {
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

function setBreathState(material: BaseMaterial3D, state: [number, number, number, number]) {
  material.data["breathState"] = state;
}

/** An open-ended organic jet shell from the jaws (z = 0) along +z to `long`. */
function jetShell(
  [start, end]: [number, number],
  long: number,
  { rise = 0.2, warp = 0.08, seed = 0 } = {},
) {
  const shell = cylinder({
    radiusTop: start,
    radiusBottom: end,
    height: long,
    radialSegments: 26,
    heightSegments: 22,
    openEnded: true,
  });
  shell.rotateX(-Math.PI / 2);
  shell.translate(0, 0, long / 2);
  return shell
    .moved((at) => {
      const along = Math.min(1, Math.max(0, at[2] / long));
      const angle = Math.atan2(at[1], at[0]);
      const ripple =
        1 +
        warp *
          along *
          (Math.sin(angle * 3 + along * 9 + seed) * 0.6 +
            Math.cos(angle * 5 - along * 14 + seed * 2) * 0.4);
      return [at[0] * ripple, at[1] * ripple + along * along * rise, at[2]];
    })
    .computeNormals();
}

/** Where a breath burst is in its 8-second cycle: inhale buildup, roar, advancing wavefront, and detaching tail. */
function breathPhase(seconds: number) {
  const along = (((seconds / 8) % 1) + 1) % 1;
  const charge = smooth(0.8, 0.99, along);
  const head = smooth(0, 0.075, along) * 1.12;
  const tail = smooth(0.36, 0.5, along) * 1.12;
  const smokeTail = smooth(0.41, 0.58, along) * 1.12;
  const fire = smooth(0, 0.035, along) * (1 - smooth(0.34, 0.49, along));
  const smoke = smooth(0.01, 0.06, along) * (1 - smooth(0.4, 0.58, along));
  const flicker =
    1 +
    Math.sin(seconds * 29) * 0.14 +
    Math.sin(seconds * 47) * 0.08 +
    Math.sin(seconds * 71) * 0.05;
  return { charge, head, tail, smokeTail, fire, smoke, flicker };
}

function addMawGlow(head: Piece, glow: Glow) {
  const d = head.diorama;
  const maw = head.part([0, -0.1, 0.42]);
  maw.sheen(
    lumpy(sphere({ radius: 0.2, widthSegments: 14, heightSegments: 10 }), 0.12, {
      seed: d.roll(999),
      scale: 4,
    }),
    shade(shine(glow, 0.85), 0.15),
    { size: [0.9, 0.65, 1.35] },
  );
  maw.sheen(halo(0.36, shade(shine(glow, 0.55), -0.45), 2.1), "own", { at: [0, -0.02, 0.45] });
  const nostrils = head.part([0, 0.1, 1.38]);
  for (const side of [-1, 1]) {
    nostrils.sheen(halo(0.11, shade(shine(glow, 0.65), -0.3), 2), "own", {
      at: [side * 0.1, 0, 0.04],
    });
  }
  return { maw, nostrils };
}

function addJetShells(head: Piece, glow: Glow, jetMat: BaseMaterial3D) {
  const d = head.diorama;
  const fire = head.part(ORIGIN, { additive: jetMat });
  const shells: {
    radii: [number, number];
    long: number;
    hottest: number;
    rise: number;
    warp: number;
  }[] = [
    { radii: [0.18, 1.85], long: JET_LENGTH, hottest: 0.42, rise: 0.48, warp: 0.15 },
    { radii: [0.16, 1.45], long: 7.8, hottest: 0.58, rise: 0.34, warp: 0.13 },
    { radii: [0.13, 1.05], long: 6.8, hottest: 0.78, rise: 0.2, warp: 0.1 },
    { radii: [0.08, 0.44], long: 4.5, hottest: 1, rise: 0.06, warp: 0.06 },
  ];
  for (const shell of shells) {
    fire.sheen(
      jetShell(shell.radii, shell.long, {
        rise: shell.rise,
        warp: shell.warp,
        seed: d.between(0, 10),
      }),
      (at) => {
        const along = Math.min(1, Math.max(0, at[2] / shell.long));
        return scale(shine(glow, shell.hottest * (1 - along * 0.88) ** 0.55), 0.075);
      },
    );
  }
  return fire;
}

function addPlumes(
  head: Piece,
  colours: { glow: Glow; smoke: Vec3 },
  materials: { jet: BaseMaterial3D; smoke: BaseMaterial3D },
): Plume[] {
  const d = head.diorama;
  const plumes: Plume[] = [];
  for (let index = 0; index < 16; index++) {
    const isSmoke = index < 6;
    const part = head.part(ORIGIN, { additive: isSmoke ? materials.smoke : materials.jet });
    part.sheen(
      lumpy(sphere({ radius: 1, widthSegments: 12, heightSegments: 9 }), 0.26, {
        seed: d.roll(999),
        scale: 3.4,
      }),
      isSmoke ? colours.smoke : scale(shine(colours.glow, d.between(0.45, 0.88)), 0.075),
    );
    const angle = d.between(0, Math.PI * 2);
    const off = d.between(isSmoke ? 0.55 : 0.1, isSmoke ? 1.45 : 0.95);
    plumes.push({
      part,
      smoke: isSmoke,
      speed: d.between(isSmoke ? 0.75 : 1.15, isSmoke ? 1.15 : 1.75),
      phase: index / 16 + d.between(-0.04, 0.04),
      spread: [Math.cos(angle) * off, Math.sin(angle) * off],
      rise: d.between(isSmoke ? 0.6 : 0.25, isSmoke ? 1.4 : 0.85),
      size: isSmoke ? [0.28, d.between(1.2, 1.75)] : [0.16, d.between(0.6, 1.05)],
      spin: [d.between(-2.4, 2.4), d.between(-2.4, 2.4), d.between(-2.4, 2.4)],
      reach: isSmoke ? SMOKE_LENGTH : JET_LENGTH,
    });
  }
  return plumes;
}

function addStreaks(head: Piece, glow: Glow): Streak[] {
  const d = head.diorama;
  const streaks: Streak[] = [];
  for (let index = 0; index < 24; index++) {
    const smoulder = index < 6;
    const part = head.part(ORIGIN);
    const radius = smoulder ? d.between(0.025, 0.045) : d.between(0.03, 0.065);
    const shape = smoulder
      ? icosahedron({ radius, detail: 0 })
      : cone({ radius, height: radius * d.between(5, 9), radialSegments: 5 });
    part.sheen(shape, shine(glow, d.between(0.65, 1)), {
      turn: smoulder ? [0, 0, 0] : [Math.PI / 2, 0, 0],
    });
    const angle = d.between(0, Math.PI * 2);
    const coneSpread = smoulder ? d.between(0.15, 0.45) : d.between(0.35, 2.2);
    streaks.push({
      part,
      speed: smoulder ? d.between(0.45, 0.85) : d.between(1.35, 2.45),
      phase: d.between(0, 10),
      dir: [Math.cos(angle) * coneSpread, Math.sin(angle) * coneSpread],
      reach: smoulder ? d.between(0.9, 1.7) : d.between(6.5, 10.6),
      drop: smoulder ? d.between(-0.7, -0.3) : d.between(-0.6, 0.8),
      smoulder,
    });
  }
  return streaks;
}

function posePlumes(
  plumes: readonly Plume[],
  seconds: number,
  phase: ReturnType<typeof breathPhase>,
) {
  for (const plume of plumes) {
    const active = plume.smoke ? phase.smoke : phase.fire;
    const tTail = plume.smoke ? phase.smokeTail : phase.tail;
    if (active <= 0.01) {
      plume.part.body.visible = false;
      continue;
    }
    const t = (((seconds * plume.speed + plume.phase) % 1) + 1) % 1;
    const inWave =
      smooth(tTail - 0.08, tTail + 0.08, t) * (1 - smooth(phase.head - 0.08, phase.head + 0.06, t));
    const envelope = smooth(0, 0.14, t) * (1 - smooth(0.72, 1, t)) * inWave;
    plume.part.body.visible = envelope > 0.02;
    if (!plume.part.body.visible) continue;
    const spreadScale = t ** 0.85;
    plume.part.body.position.set(
      plume.spread[0] * spreadScale,
      plume.spread[1] * spreadScale + t * t * plume.rise,
      0.4 + t * plume.reach,
    );
    plume.part.body.scale =
      (plume.size[0] + (plume.size[1] - plume.size[0]) * t ** 0.7) * (0.35 + 0.65 * envelope);
    plume.part.body.rotation.set(
      seconds * plume.spin[0] + plume.phase * 6,
      seconds * plume.spin[1],
      seconds * plume.spin[2],
    );
  }
}

function poseStreaks(
  streaks: readonly Streak[],
  seconds: number,
  phase: ReturnType<typeof breathPhase>,
) {
  for (const streak of streaks) {
    const t = (((seconds * streak.speed + streak.phase) % 1) + 1) % 1;
    if (streak.smoulder) {
      const show = 0.25 + phase.charge * 0.75 + phase.fire * 0.4;
      streak.part.body.visible = show > 0.1;
      streak.part.body.position.set(
        streak.dir[0] * t + Math.sin(seconds * 4 + streak.phase) * 0.08,
        0.1 - t * streak.drop + streak.dir[1] * t * 0.5,
        0.55 + t * streak.reach,
      );
      streak.part.body.scale = (1 - t) * show;
      continue;
    }
    const inWave =
      phase.fire > 0.02 && t >= phase.tail * 0.85 && t <= Math.min(1, phase.head * 1.05);
    streak.part.body.visible = inWave;
    if (!inWave) continue;
    streak.part.body.position.set(
      streak.dir[0] * t,
      streak.dir[1] * t - t * t * streak.drop,
      0.5 + t * streak.reach,
    );
    const fade = smooth(0, 0.08, t) * (1 - smooth(0.68, 1, t)) * phase.fire;
    streak.part.body.scale = Math.max(0.01, fade * 1.25);
  }
}

/** Builds the dragon's breath weapon on `head` and returns its per-frame pose updater. */
export default function buildBreath(head: Piece, spec: BreathSpec) {
  const d = head.diorama;
  const smokeColour = linear(spec.smoke);
  const jetMat = d.adopt(breathMaterial({ length: JET_LENGTH, speed: 14.5, swirl: 0.6 }));
  const smokeMat = d.adopt(
    breathMaterial({ length: SMOKE_LENGTH, speed: 9.5, smoke: true, swirl: 0.45 }),
  );
  const puffJetMat = d.adopt(breathMaterial({ length: 0, speed: 7, swirl: 0.75 }));
  const puffSmokeMat = d.adopt(breathMaterial({ length: 0, speed: 4.5, smoke: true, swirl: 0.5 }));

  const { maw, nostrils } = addMawGlow(head, spec.breath);
  const smokePart = head.part(ORIGIN, { additive: smokeMat });
  smokePart.sheen(
    jetShell([0.2, 2.25], SMOKE_LENGTH, { rise: 0.75, warp: 0.14, seed: d.between(0, 10) }),
    (at) => {
      const along = Math.min(1, Math.max(0, at[2] / SMOKE_LENGTH));
      const warm = smooth(0.15, 0.55, along) * (1 - smooth(0.65, 1, along));
      return blend(smokeColour, shade(shine(spec.breath, 0.28), -1.8), warm * 0.35);
    },
  );
  const fire = addJetShells(head, spec.breath, jetMat);
  const plumes = addPlumes(
    head,
    { glow: spec.breath, smoke: smokeColour },
    { jet: puffJetMat, smoke: puffSmokeMat },
  );
  const streaks = addStreaks(head, spec.breath);

  const lightColour = linear(spec.light);
  const mawLight = d.pointLight([0, -0.05, 0.85], lightColour, {
    strength: 22,
    reach: 14,
    kind: "steady",
    piece: head,
  });
  // A SpotLight (pointed along fire's +z jet via rotation.y = π) so the party
  // and pillars blocking the dragon's breath cast crisp shadows across the lair,
  // blindingly bright so auto-exposure pulls the rest of the lair into deep shadow.
  const plumeLight = d.spotLight([0, 0.25, 2.2], lightColour, {
    strength: 34,
    reach: 32,
    coneAngle: 54,
    penumbra: 0.55,
    radius: 0.3,
    kind: "steady",
    piece: fire,
    castShadow: true,
    shadow: { bias: 0.0008, normalBias: 0.05 },
  });
  plumeLight.rotation.y = Math.PI;

  return (seconds: number) => {
    const phase = breathPhase(seconds);
    const furnace =
      Math.min(1, 0.14 + phase.charge * 0.78 + phase.fire * 0.95) * (0.9 + phase.flicker * 0.1);
    maw.body.scale = 0.45 + furnace * 0.85;
    nostrils.body.scale =
      0.25 + (phase.charge * 0.95 + phase.fire * 0.7) * (0.85 + phase.flicker * 0.15);
    nostrils.body.visible = phase.charge > 0.05 || phase.fire > 0.05;

    fire.body.visible = phase.fire > 0.005;
    smokePart.body.visible = phase.smoke > 0.005;
    setBreathState(jetMat, [seconds, phase.fire * phase.flicker, phase.head, phase.tail]);
    setBreathState(smokeMat, [seconds, phase.smoke * 0.95, phase.head, phase.smokeTail]);
    setBreathState(puffJetMat, [seconds, phase.fire * phase.flicker * 0.92, 1, 0]);
    setBreathState(puffSmokeMat, [seconds, phase.smoke * 0.85, 1, 0]);

    posePlumes(plumes, seconds, phase);
    poseStreaks(streaks, seconds, phase);
    mawLight.intensity *= 0.08 + phase.charge * 0.65 + phase.fire * 0.9 * phase.flicker;
    plumeLight.intensity *= phase.fire * phase.flicker;
    return { roaring: phase.fire, charge: phase.charge };
  };
}
