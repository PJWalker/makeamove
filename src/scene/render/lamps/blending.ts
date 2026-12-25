import {
  AddEquation,
  CustomBlending,
  HalfFloatType,
  MaxEquation,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RedFormat,
  RGFormat,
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

/** Keeps whichever is higher of what's drawn and what it's drawn over. */
export const HIGHER = {
  blending: CustomBlending,
  blendEquation: MaxEquation,
  blendSrc: OneFactor,
  blendDst: OneFactor,
} as const;

/** Distances: one number a pixel. */
export const NUMBERS = {
  format: RedFormat,
  type: HalfFloatType,
  depthBuffer: false,
  generateMipmaps: false,
} as const;
/** Heights: two numbers a pixel. */
export const NUMBER_PAIRS = { ...NUMBERS, format: RGFormat } as const;
