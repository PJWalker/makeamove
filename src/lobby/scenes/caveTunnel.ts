/* eslint-disable @typescript-eslint/no-magic-numbers */
import { Solid } from "../diorama/solid";
import type { Diorama } from "../diorama/diorama";
import type { Finish, Paint } from "../diorama/kit";
import { fbm } from "../diorama/noise";

export type TunnelProfile = "arch" | "canyon" | "dome" | "grotto" | "terraced";
export type TunnelSculpt = "craggy" | "organic" | "scalloped";

export interface Tunnel {
  path: (z: number) => number;
  near?: number;
  far: number;
  width: number;
  height: number;
  floor?: number;
  rough?: number;
  stepsZ?: number;
  stepsArc?: number;
  profile?: TunnelProfile;
  sculpt?: TunnelSculpt;
  finish?: Finish;
  faceted?: boolean;
  /** Optional jagged skylight opening in the roof (e.g. for a dragon's lair). */
  skylight?: { x: number; z: number; radius: number };
}

/** Shapes one ring vertex's radial factors according to the tunnel's geological profile. */
function profileFactors(
  profile: TunnelProfile,
  {
    sin,
    up,
    z,
    floor,
    height,
    ledgePhase,
    seed,
  }: {
    sin: number;
    up: number;
    z: number;
    floor: number;
    height: number;
    ledgePhase: number;
    seed: number;
  },
): [widthMul: number, heightMul: number, yShape: number] {
  switch (profile) {
    case "canyon": {
      return [0.88 - 0.32 * up ** 1.35, 1.24, sin];
    }
    case "grotto": {
      return [1.18 + 0.16 * (1 - up), 0.88, Math.sign(sin) * Math.abs(sin) ** 0.72];
    }
    case "terraced": {
      const rawY = floor + sin * height;
      const ledge = Math.sin(rawY * 2.3 + ledgePhase + fbm(z * 0.12, rawY * 0.2, seed + 71) * 1.4);
      const step = ledge > 0 ? 0.14 : -0.1;
      return [1 + step * (1 - up * 0.6), 1, sin];
    }
    default: {
      return [1, 1, sin];
    }
  }
}

/** Computes radial crag displacement for one tunnel vertex according to the sculpting style. */
function wallCrag(
  sculpt: TunnelSculpt,
  {
    cos,
    sin,
    z,
    rough,
    seed,
  }: { cos: number; sin: number; z: number; rough: number; seed: number },
) {
  const n1 = fbm(cos * 1.8 + z * 0.09, sin * 1.8 + z * 0.07, seed);
  const n2 = fbm(cos * 4.5 + z * 0.24, sin * 4.5, seed + 17);
  switch (sculpt) {
    case "craggy": {
      const ridge1 = (1 - Math.abs(n1 * 2 - 1)) ** 1.4 - 0.45;
      const ridge2 = (1 - Math.abs(n2 * 2 - 1)) ** 1.5 - 0.45;
      return ridge1 * rough * 2.3 + ridge2 * rough * 0.95;
    }
    case "scalloped": {
      const scoop = Math.sin(n1 * Math.PI * 3.2 + z * 0.18) * 0.55 + (n2 - 0.5) * 0.45;
      return scoop * rough * 1.5;
    }
    default: {
      return (n1 - 0.5) * rough * 2.2 + (n2 - 0.5) * rough * 0.7;
    }
  }
}

/** Tests whether a tunnel quad falls inside the optional roof skylight opening. */
function inSkylight(
  positions: readonly number[],
  [p00, p11]: readonly [number, number],
  {
    skylight,
    roofCut,
    seed,
  }: { skylight: NonNullable<Tunnel["skylight"]>; roofCut: number; seed: number },
) {
  const mx = (positions[p00 * 3]! + positions[p11 * 3]!) * 0.5;
  const my = (positions[p00 * 3 + 1]! + positions[p11 * 3 + 1]!) * 0.5;
  const mz = (positions[p00 * 3 + 2]! + positions[p11 * 3 + 2]!) * 0.5;
  const jitter = (fbm(mx * 0.45, mz * 0.45, seed + 51) - 0.5) * skylight.radius * 0.55;
  return my > roofCut && Math.hypot(mx - skylight.x, mz - skylight.z) < skylight.radius + jitter;
}

/**
 * A continuous sculpted 3D rock tunnel or domed cavern shell extending smoothly
 * backwards along `path(z)`, with varied cross-section profiles and wall sculpting.
 */
export function tunnel(d: Diorama, colour: Paint, options: Tunnel) {
  const {
    path,
    near = 16,
    far,
    width,
    height,
    floor = -1.6,
    rough = 1.1,
    stepsZ = 44,
    stepsArc = 28,
    profile = "arch",
    sculpt = "organic",
    finish = "stone",
    faceted = false,
    skylight,
  } = options;
  const seed = d.roll(9999);
  const asym = d.between(-0.18, 0.18);
  const ledgePhase = d.between(0, 6);
  const positions: number[] = [];
  const indices: number[] = [];
  const cols = stepsArc + 1;
  const arcStart = -0.18;
  const arcSpan = Math.PI + 0.36;

  for (let iz = 0; iz <= stepsZ; iz++) {
    const tz = iz / stepsZ;
    const z = near + (far - near) * tz;
    const cx = path(z);
    const swell =
      profile === "dome"
        ? 0.86 + 0.36 * Math.sin(tz * Math.PI) + (fbm(z * 0.09, 3.1, seed + 29) - 0.5) * 0.24
        : 0.92 + (fbm(z * 0.08, 1.7, seed + 29) - 0.5) * 0.34;
    const roofSwell =
      profile === "dome"
        ? 0.9 + 0.28 * Math.sin(tz * Math.PI)
        : 0.95 + (fbm(z * 0.07, 4.9, seed + 37) - 0.5) * 0.26;
    for (let ia = 0; ia <= stepsArc; ia++) {
      const theta = arcStart + (ia / stepsArc) * arcSpan;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      const up = Math.max(0, sin);
      const [wMul, hMul, yShape] = profileFactors(profile, {
        sin,
        up,
        z,
        floor,
        height,
        ledgePhase,
        seed,
      });
      const crag = wallCrag(sculpt, { cos, sin, z, rough, seed });
      const rx = Math.max(1.5, width * swell * (1 + cos * asym) * wMul + crag);
      const ry = Math.max(1.5, height * roofSwell * hMul + crag * 0.85);
      positions.push(cx + cos * rx, floor + yShape * ry, z);
    }
  }

  const roofCut = floor + height * 0.65;
  for (let iz = 0; iz < stepsZ; iz++) {
    for (let ia = 0; ia < stepsArc; ia++) {
      const p00 = iz * cols + ia;
      const p01 = p00 + 1;
      const p10 = (iz + 1) * cols + ia;
      const p11 = p10 + 1;
      if (skylight && inSkylight(positions, [p00, p11], { skylight, roofCut, seed })) continue;
      // Inward-facing winding so the interior of the tunnel catches torchlight and shadows.
      indices.push(p00, p01, p10, p01, p11, p10);
    }
  }

  const shell = new Solid(positions, { indices }).computeNormals();
  const piece = d.piece([0, 0, 0], { ground: true });
  piece.solid(shell, colour, { finish, faceted });
  return piece;
}
