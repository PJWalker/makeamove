import {
  AddEquation,
  CustomBlending,
  HalfFloatType,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RedFormat,
  ZeroFactor,
} from "three";

/** Cuts what's drawn out of what it's drawn over, by its opacity. */
export const CUT = {
  blending: CustomBlending,
  blendEquation: AddEquation,
  blendSrc: ZeroFactor,
  blendDst: OneMinusSrcAlphaFactor,
} as const;
/** Lays what's drawn over the rest, its colours already multiplied by its opacity. */
export const OVER = { ...CUT, blendSrc: OneFactor } as const;
/** Flat, stacked in the order they're drawn. */
export const FLAT = { transparent: true, depthTest: false, depthWrite: false } as const;

/** Heights and distances: one number a pixel. */
export const NUMBERS = {
  format: RedFormat,
  type: HalfFloatType,
  depthBuffer: false,
  generateMipmaps: false,
} as const;
