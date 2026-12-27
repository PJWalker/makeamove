/** What a lit solid's surface is like: each finish has its own lighting response and tileable detail/bump texture. */
export type Finish =
  | "bark"
  | "basalt"
  | "earth"
  | "foliage"
  | "limestone"
  | "masonry"
  | "matte"
  | "metal"
  | "satin"
  | "scales"
  | "shale"
  | "snow"
  | "stone"
  | "velvet";

/** Every lit finish, in a fixed order. */
export const FINISHES: readonly Finish[] = [
  "matte",
  "stone",
  "shale",
  "limestone",
  "basalt",
  "masonry",
  "bark",
  "foliage",
  "earth",
  "metal",
  "snow",
  "velvet",
  "scales",
  "satin",
];

/** How a finish takes the light and samples its procedural detail/bump texture. */
export interface Surface {
  /** How much of the light it scatters, as against reflects. */
  diffuse: number;
  /** How bright its highlights are, and how tight, as a power of how square on they face. */
  shine: number;
  tightness: number;
  /** How much its highlights and reflections take its own colour, as metal's do. */
  metal: number;
  /** How much it brightens where it turns away from the viewer, as velvet's nap does. */
  sheen: number;
  /** How strongly its edges catch a light behind it: full on people and things, less on the land, so they stand out from it. */
  rim: number;
  /** How much it glints, as snow does. */
  sparkle: number;
  /** Triplanar texture repeat rate (cycles per metre), bump strength, and albedo detail contrast. */
  tile: number;
  bump: number;
  contrast: number;
  /** 3D domain-warp amplitude (metres) to break visible tiling on organic rock/earth surfaces. */
  warp: number;
  /** Large-scale world-space value & temperature breakup layered over the tiled detail. */
  macro: number;
}

export const SURFACES: Record<Finish, Surface> = {
  matte: {
    rim: 1,
    diffuse: 1,
    shine: 0.06,
    tightness: 8,
    metal: 0,
    sheen: 0,
    sparkle: 0,
    tile: 0.65,
    bump: 0.12,
    contrast: 0.22,
    warp: 0,
    macro: 0,
  },
  stone: {
    rim: 0.45,
    diffuse: 0.98,
    shine: 0.045,
    tightness: 14,
    metal: 0,
    sheen: 0,
    sparkle: 0,
    tile: 0.36,
    bump: 0.26,
    contrast: 0.3,
    warp: 0.32,
    macro: 0.22,
  },
  shale: {
    rim: 0.4,
    diffuse: 0.97,
    shine: 0.05,
    tightness: 12,
    metal: 0,
    sheen: 0,
    sparkle: 0,
    tile: 0.36,
    bump: 0.28,
    contrast: 0.3,
    warp: 0.22,
    macro: 0.24,
  },
  limestone: {
    rim: 0.45,
    diffuse: 0.94,
    shine: 0.12,
    tightness: 20,
    metal: 0,
    sheen: 0.06,
    sparkle: 0,
    tile: 0.3,
    bump: 0.22,
    contrast: 0.24,
    warp: 0.26,
    macro: 0.22,
  },
  basalt: {
    rim: 0.45,
    diffuse: 0.92,
    shine: 0.1,
    tightness: 20,
    metal: 0,
    sheen: 0,
    sparkle: 0,
    tile: 0.28,
    bump: 0.3,
    contrast: 0.3,
    warp: 0.28,
    macro: 0.26,
  },
  masonry: {
    rim: 0.6,
    diffuse: 0.98,
    shine: 0.12,
    tightness: 12,
    metal: 0,
    sheen: 0,
    sparkle: 0,
    tile: 0.48,
    bump: 0.32,
    contrast: 0.36,
    warp: 0,
    macro: 0.14,
  },
  bark: {
    rim: 0.6,
    diffuse: 0.96,
    shine: 0.08,
    tightness: 10,
    metal: 0,
    sheen: 0,
    sparkle: 0,
    tile: 0.72,
    bump: 0.3,
    contrast: 0.38,
    warp: 0.18,
    macro: 0.18,
  },
  foliage: {
    rim: 0.4,
    diffuse: 1.04,
    shine: 0.1,
    tightness: 10,
    metal: 0,
    sheen: 0.42,
    sparkle: 0,
    tile: 0.82,
    bump: 0.06,
    contrast: 0.2,
    warp: 0.2,
    macro: 0.16,
  },
  earth: {
    rim: 0.3,
    diffuse: 0.96,
    shine: 0.05,
    tightness: 8,
    metal: 0,
    sheen: 0,
    sparkle: 0,
    tile: 0.34,
    bump: 0.12,
    contrast: 0.18,
    warp: 0.28,
    macro: 0.2,
  },
  metal: {
    rim: 1,
    diffuse: 0.3,
    shine: 2.4,
    tightness: 48,
    metal: 1,
    sheen: 0,
    sparkle: 0,
    tile: 1.2,
    bump: 0.2,
    contrast: 0.35,
    warp: 0,
    macro: 0,
  },
  velvet: {
    rim: 1,
    diffuse: 0.72,
    shine: 0,
    tightness: 1,
    metal: 0,
    sheen: 0.9,
    sparkle: 0,
    tile: 1,
    bump: 0.12,
    contrast: 0.34,
    warp: 0,
    macro: 0,
  },
  snow: {
    rim: 0.5,
    diffuse: 0.86,
    shine: 0.16,
    tightness: 14,
    metal: 0,
    sheen: 0.12,
    sparkle: 0.22,
    tile: 0.32,
    bump: 0.2,
    contrast: 0.24,
    warp: 0.22,
    macro: 0.12,
  },
  scales: {
    rim: 1,
    diffuse: 0.85,
    shine: 0.5,
    tightness: 28,
    metal: 0.25,
    sheen: 0.18,
    sparkle: 0,
    tile: 1.35,
    bump: 0.32,
    contrast: 0.36,
    warp: 0,
    macro: 0,
  },
  // Oiled leather, brushed hair, polished wood: a broad, soft gleam in its own colour.
  satin: {
    rim: 1,
    diffuse: 0.88,
    shine: 0.24,
    tightness: 12,
    metal: 0.22,
    sheen: 0.22,
    sparkle: 0,
    tile: 1.5,
    bump: 0.16,
    contrast: 0.26,
    warp: 0,
    macro: 0,
  },
};
