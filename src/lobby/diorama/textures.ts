/* eslint-disable @typescript-eslint/no-magic-numbers, import/avoid-importing-barrel-files */
import { BufferImageSource, Texture } from "pixi.js";
import { SURFACES } from "./surfaces";
import type { Finish } from "./surfaces";

/*
 * Seamless procedural detail and bump textures for every diorama surface
 * finish, generated once on CPU into RGBA8 buffers and cached globally.
 *
 * Each texel packs:
 *   R: albedo value / painterly dab modulation (0.5 = neutral 1.0x)
 *   G: colour temperature variation (0 = cool shadow dab, 1 = warm ochre dab)
 *   B: bump slope dH/dU encoded in [0, 1] (0.5 = flat)
 *   A: bump slope dH/dV encoded in [0, 1] (0.5 = flat)
 *
 * Packing detail + bump into one tileable texture lets the cel shader run
 * triplanar texturing and bump-mapping in 3 hardware-filtered taps instead of
 * dozens of 3D noise evaluations per fragment.
 */

const SIZE = 128;
const MASONRY_ROWS = 4;
const MASONRY_COLS = 2;

/** Height (and tread depth on horizontal faces) of one brick course in the `masonry` finish, in metres. */
export const MASONRY_COURSE = 1 / (SURFACES.masonry.tile * MASONRY_ROWS);

/** Deterministic hash on periodic integer lattice coordinates. */
function hash2(
  [ix, iy]: readonly [number, number],
  [periodX, periodY]: readonly [number, number],
  seed: number,
): number {
  const x = ((ix % periodX) + periodX) % periodX;
  const y = ((iy % periodY) + periodY) % periodY;
  let n = Math.imul(x, 374_761_393) + Math.imul(y, 668_265_263) + Math.imul(seed, 1_442_695_041);
  n = Math.imul(n ^ (n >>> 13), 1_274_126_177);
  return ((n ^ (n >>> 16)) >>> 0) / 4_294_967_295;
}

/** Seamless tileable 2D value noise in [0, 1] over u, v in [0, 1) with integer periods. */
function tileNoise(
  [u, v]: readonly [number, number],
  period: readonly [number, number],
  seed: number,
): number {
  const x = u * period[0];
  const y = v * period[1];
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2([x0, y0], period, seed);
  const b = hash2([x0 + 1, y0], period, seed);
  const c = hash2([x0, y0 + 1], period, seed);
  const d = hash2([x0 + 1, y0 + 1], period, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Seamless multi-octave fBm in [0, 1]. */
export function tileFbm(
  uv: readonly [number, number],
  period: readonly [number, number],
  { octaves, seed }: { octaves: number; seed: number },
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let [px, py] = period;
  for (let octave = 0; octave < octaves; octave++) {
    sum += tileNoise(uv, [px, py], seed + octave * 31) * amp;
    norm += amp;
    amp *= 0.5;
    px *= 2;
    py *= 2;
  }
  return sum / norm;
}

/** Seamless Worley / cellular distance (F1, F2 - F1) for cracks, pebbles, and scales. */
function tileCells(
  [u, v]: readonly [number, number],
  cells: readonly [number, number],
  seed: number,
): { f1: number; edge: number; id: number } {
  const x = u * cells[0];
  const y = v * cells[1];
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let f1 = 9;
  let f2 = 9;
  let id = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const cy = iy + dy;
      const ox = hash2([cx, cy], cells, seed);
      const oy = hash2([cx, cy], cells, seed + 17);
      const px = cx + 0.15 + ox * 0.7 - x;
      const py = cy + 0.15 + oy * 0.7 - y;
      const dist = Math.hypot(px, py);
      if (dist < f1) {
        f2 = f1;
        f1 = dist;
        id = hash2([cx, cy], cells, seed + 53);
      } else if (dist < f2) {
        f2 = dist;
      }
    }
  }
  return { f1, edge: f2 - f1, id };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const byte = (v: number) => Math.round(clamp01(v) * 255);
const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

interface Sample {
  /** Height in [0, 1] used to compute bump gradients. */
  height: number;
  /** Albedo value multiplier centered at 0.5 (range ~0..1). */
  value: number;
  /** Colour temperature shift centered at 0.5 (0 = cool, 1 = warm). */
  temp: number;
}

type Sampler = (u: number, v: number) => Sample;

const SAMPLERS: Record<Finish, { sample: Sampler; bumpStrength: number }> = {
  matte: {
    bumpStrength: 1.8,
    sample(u, v) {
      const warpU = (tileFbm([u, v], [4, 4], { octaves: 2, seed: 11 }) - 0.5) * 0.12;
      const warpV = (tileFbm([u, v], [4, 4], { octaves: 2, seed: 23 }) - 0.5) * 0.12;
      const dab = tileFbm([u + warpU, v + warpV], [6, 12], { octaves: 3, seed: 37 });
      const bristle = tileNoise([u + warpU, v + warpV], [16, 32], 53);
      const temp = tileFbm([u + warpU, v + warpV], [5, 8], { octaves: 2, seed: 71 });
      return {
        height: dab * 0.7 + bristle * 0.3,
        value: 0.5 + (dab - 0.5) * 0.55 + (bristle - 0.5) * 0.22,
        temp,
      };
    },
  },

  stone: {
    bumpStrength: 2.5,
    sample(u, v) {
      const strata = tileFbm([u, v], [3, 6], { octaves: 3, seed: 101 });
      const warpU = (strata - 0.5) * 0.08;
      const warpV = (tileFbm([u, v], [4, 4], { octaves: 2, seed: 113 }) - 0.5) * 0.08;
      const { edge, id } = tileCells([u + warpU, v + warpV], [4, 4], 127);
      const patch = smoothstep(0.25, 0.8, tileFbm([u, v], [3, 3], { octaves: 2, seed: 139 }));
      const crack = 1 - (1 - smoothstep(0.03, 0.16, edge)) * (0.22 + patch * 0.38);
      const grain = tileFbm([u, v], [10, 10], { octaves: 3, seed: 149 });
      const height = (strata * 0.46 + grain * 0.34 + id * 0.2 * patch) * (0.62 + 0.38 * crack);
      const value =
        0.5 +
        (id - 0.5) * 0.14 * patch +
        (grain - 0.5) * 0.22 +
        (strata - 0.5) * 0.2 -
        (1 - crack) * 0.16;
      const temp = clamp01(0.5 + (strata - 0.5) * 0.55 + (id - 0.5) * 0.2 * patch);
      return { height, value, temp };
    },
  },

  shale: {
    bumpStrength: 2.7,
    sample(u, v) {
      const warp = (tileFbm([u, v], [3, 3], { octaves: 2, seed: 1009 }) - 0.5) * 0.12;
      const beds = tileFbm([u, v + warp], [3, 8], { octaves: 3, seed: 1019 });
      const fineBeds = tileFbm([u, v + warp * 0.6], [4, 14], { octaves: 2, seed: 1031 });
      const ledge = smoothstep(0.22, 0.78, beds);
      const jointNoise = tileFbm([u, v], [6, 2], { octaves: 2, seed: 1049 });
      const joint = smoothstep(0.05, 0.18, Math.abs(jointNoise - 0.5));
      const grit = tileFbm([u, v], [12, 12], { octaves: 2, seed: 1063 });
      const height = (ledge * 0.52 + fineBeds * 0.28 + grit * 0.2) * (0.78 + 0.22 * joint);
      const value =
        0.5 +
        (ledge - 0.5) * 0.24 +
        (fineBeds - 0.5) * 0.16 +
        (grit - 0.5) * 0.14 -
        (1 - joint) * 0.12;
      const temp = clamp01(0.5 + (beds - 0.5) * 0.62 + (grit - 0.5) * 0.18);
      return { height, value, temp };
    },
  },

  limestone: {
    bumpStrength: 2.3,
    sample(u, v) {
      const warpU = (tileFbm([u, v], [3, 3], { octaves: 2, seed: 1103 }) - 0.5) * 0.1;
      const warpV = (tileFbm([u, v], [3, 4], { octaves: 2, seed: 1109 }) - 0.5) * 0.08;
      // Soft water-worn travertine washes and dissolution bowls (no harsh striping).
      const flute = tileFbm([u + warpU, v + warpV], [6, 3], { octaves: 3, seed: 1117 });
      const bowl = smoothstep(0.08, 0.88, tileCells([u + warpU * 0.5, v], [4, 4], 1129).f1);
      const mineral = tileFbm([u + warpU, v], [5, 4], { octaves: 3, seed: 1151 });
      const pores = tileFbm([u, v], [14, 14], { octaves: 2, seed: 1163 });
      const height = flute * 0.45 + mineral * 0.28 + bowl * 0.18 + pores * 0.09;
      const value =
        0.5 +
        (flute - 0.5) * 0.22 +
        (mineral - 0.5) * 0.26 +
        (bowl - 0.5) * 0.14 +
        (pores - 0.5) * 0.1;
      const temp = clamp01(0.5 + (mineral - 0.5) * 0.65 + (flute - 0.5) * 0.18);
      return { height, value, temp };
    },
  },

  basalt: {
    bumpStrength: 3.1,
    sample(u, v) {
      // Painterly volcanic rock: broad angular facets and soft mineral grain without harsh zebra bands.
      const axisA = tileFbm([u, v], [4, 5], { octaves: 3, seed: 1201 });
      const diagU = (u + v) % 1;
      const diagV = (u - v + 1) % 1;
      const axisB = tileFbm([diagU, diagV], [5, 5], { octaves: 3, seed: 1217 });
      const ridgeA = (1 - Math.abs(axisA * 2 - 1)) ** 1.2;
      const ridgeB = (1 - Math.abs(axisB * 2 - 1)) ** 1.3;
      const facet = ridgeA * 0.55 + ridgeB * 0.45;
      const shear = smoothstep(0.06, 0.26, Math.min(ridgeA, ridgeB));
      const coarse = tileFbm([u, v], [10, 10], { octaves: 2, seed: 1249 });
      const height = (facet * 0.58 + coarse * 0.42) * (0.68 + 0.32 * shear);
      const value = 0.5 + (facet - 0.5) * 0.26 + (coarse - 0.5) * 0.2 - (1 - shear) * 0.14;
      const temp = clamp01(0.47 + (axisA - 0.5) * 0.42 + (axisB - 0.5) * 0.28);
      return { height, value, temp };
    },
  },

  masonry: {
    bumpStrength: 4.5,
    sample(u, v) {
      const row = Math.floor(v * MASONRY_ROWS);
      const stagger = (row % 2) * 0.5;
      const bu = (u * MASONRY_COLS + stagger) % 1;
      const bv = (v * MASONRY_ROWS) % 1;
      const brickId = hash2(
        [Math.floor(u * MASONRY_COLS + stagger), row],
        [MASONRY_COLS, MASONRY_ROWS],
        211,
      );
      const grain = tileFbm([u, v], [16, 16], { octaves: 3, seed: 223 });
      const chip = (grain - 0.5) * 0.04;
      const mortarX = smoothstep(0.02, 0.065, Math.min(bu, 1 - bu) + chip);
      const mortarY = smoothstep(0.03, 0.09, Math.min(bv, 1 - bv) + chip);
      const mortar = mortarX * mortarY;
      const pit = tileCells([u, v], [12, 12], 239).f1;
      const height = mortar * (0.65 + grain * 0.25 + pit * 0.1) + (1 - mortar) * 0.12;
      const value =
        0.5 +
        (brickId - 0.5) * 0.3 +
        (grain - 0.5) * 0.26 -
        (1 - mortar) * 0.38 -
        (1 - smoothstep(0.08, 0.22, pit)) * 0.12;
      const temp = clamp01(0.5 + (brickId - 0.5) * 0.65 + (grain - 0.5) * 0.35);
      return { height, value, temp };
    },
  },

  bark: {
    bumpStrength: 4.4,
    sample(u, v) {
      const warp = (tileFbm([u, v], [4, 4], { octaves: 2, seed: 307 }) - 0.5) * 0.07;
      const furrow = tileFbm([u + warp, v], [16, 4], { octaves: 3, seed: 317 });
      const fine = tileNoise([u + warp, v], [32, 8], 331);
      const ridge = smoothstep(0.22, 0.78, furrow);
      const knot = tileCells([u, v], [4, 2], 347).f1;
      const height = ridge * 0.72 + fine * 0.2 + smoothstep(0.15, 0.45, knot) * 0.08;
      const value = 0.5 + (ridge - 0.5) * 0.62 + (fine - 0.5) * 0.2;
      const temp = clamp01(0.48 + (furrow - 0.5) * 0.6 + (fine - 0.5) * 0.2);
      return { height, value, temp };
    },
  },

  foliage: {
    bumpStrength: 3.4,
    sample(u, v) {
      const { f1, edge, id } = tileCells([u, v], [10, 10], 401);
      const leaf = 1 - smoothstep(0, 0.55, f1);
      const dab = tileFbm([u, v], [8, 8], { octaves: 3, seed: 419 });
      const vein = smoothstep(0.03, 0.18, edge);
      const height = leaf * 0.6 + vein * 0.25 + dab * 0.15;
      const value = 0.5 + (id - 0.5) * 0.44 + (leaf - 0.45) * 0.35 + (dab - 0.5) * 0.2;
      const temp = clamp01(0.5 + (id - 0.5) * 0.8 + (leaf - 0.5) * 0.3);
      return { height, value, temp };
    },
  },

  earth: {
    bumpStrength: 1.7,
    sample(u, v) {
      const warp = (tileFbm([u, v], [3, 3], { octaves: 2, seed: 509 }) - 0.5) * 0.1;
      const broad = tileFbm([u + warp, v], [4, 6], { octaves: 3, seed: 503 });
      const ripple = Math.sin((v + warp * 0.8) * Math.PI * 2 * 3 + broad * 2.4) * 0.5 + 0.5;
      const loam = tileFbm([u, v], [10, 10], { octaves: 2, seed: 541 });
      const height = broad * 0.52 + ripple * 0.28 + loam * 0.2;
      const value = 0.5 + (broad - 0.5) * 0.3 + (ripple - 0.5) * 0.14 + (loam - 0.5) * 0.14;
      const temp = clamp01(0.5 + (broad - 0.5) * 0.52 + (loam - 0.5) * 0.18);
      return { height, value, temp };
    },
  },

  metal: {
    bumpStrength: 1.6,
    sample(u, v) {
      const brush = tileFbm([u, v], [24, 6], { octaves: 3, seed: 601 });
      const hammer = tileCells([u, v], [8, 8], 617).f1;
      const dent = smoothstep(0.1, 0.55, hammer);
      const height = brush * 0.55 + dent * 0.45;
      const value = 0.5 + (brush - 0.5) * 0.26 + (dent - 0.5) * 0.18;
      const temp = clamp01(0.5 + (brush - 0.5) * 0.3);
      return { height, value, temp };
    },
  },

  satin: {
    bumpStrength: 1.9,
    sample(u, v) {
      const grain = tileFbm([u, v], [18, 7], { octaves: 3, seed: 641 });
      const { edge } = tileCells([u, v], [14, 12], 653);
      const crease = smoothstep(0.02, 0.2, edge);
      const wear = tileFbm([u, v], [4, 4], { octaves: 3, seed: 661 });
      return {
        height: grain * 0.6 + crease * 0.4,
        value: 0.5 + (grain - 0.5) * 0.24 + (wear - 0.5) * 0.42 - (1 - crease) * 0.1,
        temp: clamp01(0.5 + (wear - 0.5) * 0.6),
      };
    },
  },

  velvet: {
    bumpStrength: 1.2,
    sample(u, v) {
      const warpU = (tileFbm([u, v], [3, 3], { octaves: 2, seed: 683 }) - 0.5) * 0.08;
      const warpV = (tileFbm([u, v], [3, 3], { octaves: 2, seed: 691 }) - 0.5) * 0.08;
      const nap = tileFbm([u + warpU, v + warpV], [4, 6], { octaves: 3, seed: 701 });
      const warpSlub = tileNoise([u + warpU * 0.5, v + warpV * 0.5], [24, 6], 719);
      const weftSlub = tileNoise([u + warpU * 0.5, v + warpV * 0.5], [6, 24], 733);
      const slub = (warpSlub + weftSlub) * 0.5;
      const height = nap * 0.8 + slub * 0.2;
      const value = 0.5 + (nap - 0.5) * 0.45 + (slub - 0.5) * 0.16;
      const temp = clamp01(0.5 + (nap - 0.5) * 0.5);
      return { height, value, temp };
    },
  },

  snow: {
    bumpStrength: 1.5,
    sample(u, v) {
      const wind = tileFbm([u, v], [3, 8], { octaves: 3, seed: 809 });
      const drift = Math.sin(v * Math.PI * 2 * 2 + wind * 3.5) * 0.5 + 0.5;
      const soft = tileFbm([u, v], [10, 10], { octaves: 2, seed: 823 });
      const height = drift * 0.55 + wind * 0.32 + soft * 0.13;
      const value = 0.5 + (drift - 0.5) * 0.14 + (wind - 0.5) * 0.16 + (soft - 0.5) * 0.08;
      const temp = clamp01(0.44 + (drift - 0.5) * 0.55);
      return { height, value, temp };
    },
  },

  scales: {
    bumpStrength: 4.8,
    sample(u, v) {
      const cols = 8;
      const rows = 8;
      const row = Math.floor(v * rows);
      const su = (u * cols + (row % 2) * 0.5) % 1;
      const sv = (v * rows) % 1;
      const dx = (su - 0.5) * 2;
      const dy = sv;
      const dist = Math.hypot(dx * 0.9, (dy - 0.15) * 1.05);
      const inside = 1 - smoothstep(0.72, 0.96, dist);
      const rim = smoothstep(0.58, 0.78, dist) * inside;
      const ridge = 1 - Math.abs(dx) * 0.45;
      const micro = tileFbm([u, v], [16, 16], { octaves: 2, seed: 907 });
      const scaleId = hash2([Math.floor(u * cols + (row % 2) * 0.5), row], [cols, rows], 919);
      const height = inside * (0.35 + dy * 0.45 + ridge * 0.15) + micro * 0.08;
      const value =
        0.5 + (inside - 0.65) * 0.55 + rim * 0.22 + (scaleId - 0.5) * 0.24 + (micro - 0.5) * 0.14;
      const temp = clamp01(0.5 + (scaleId - 0.5) * 0.6 + rim * 0.25);
      return { height, value, temp };
    },
  },
};

const cache = new Map<Finish, Texture>();

/** Generates (once) and returns the seamless tileable detail+bump texture for `finish`. */
export default function surfaceTexture(finish: Finish): Texture {
  const existing = cache.get(finish);
  if (existing) return existing;

  const { sample, bumpStrength } = SAMPLERS[finish];
  const heights = new Float32Array(SIZE * SIZE);
  const values = new Float32Array(SIZE * SIZE);
  const temps = new Float32Array(SIZE * SIZE);

  for (let y = 0; y < SIZE; y++) {
    const v = y / SIZE;
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE;
      const index = y * SIZE + x;
      const s = sample(u, v);
      heights[index] = s.height;
      values[index] = s.value;
      temps[index] = s.temp;
    }
  }

  const pixels = new Uint8Array(SIZE * SIZE * 4);
  const at = (x: number, y: number) => heights[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)]!;

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      // Periodic 3x3 Sobel gradient for smooth, artifact-free bump slopes.
      const du =
        at(x + 1, y - 1) +
        2 * at(x + 1, y) +
        at(x + 1, y + 1) -
        (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
      const dv =
        at(x - 1, y + 1) +
        2 * at(x, y + 1) +
        at(x + 1, y + 1) -
        (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));

      const index = y * SIZE + x;
      const out = index * 4;
      pixels[out] = byte(values[index]!);
      pixels[out + 1] = byte(temps[index]!);
      pixels[out + 2] = byte(0.5 - du * bumpStrength * 0.25);
      pixels[out + 3] = byte(0.5 - dv * bumpStrength * 0.25);
    }
  }

  const source = new BufferImageSource({
    resource: pixels,
    width: SIZE,
    height: SIZE,
    format: "rgba8unorm",
    addressMode: "repeat",
    scaleMode: "linear",
    autoGenerateMipmaps: true,
    alphaMode: "no-premultiply-alpha",
  });
  const texture = new Texture({ source });
  cache.set(finish, texture);
  return texture;
}
