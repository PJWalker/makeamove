/* eslint-disable @typescript-eslint/no-magic-numbers */
import { XZ } from "../figure";
import type { Figure } from "../figure";
import { BOOT, DARK_LEATHER } from "../sculpt";
import { hex, scale } from "../splat";
import type { Vec3 } from "../splat";

export const WISPLIGHT = scale([0.42, 0.68, 1], 2.6);

/** What a character has in hand: a light (torch or wisp), a weapon drawn, or nothing. */
export type Hold = "none" | "torch" | "weapon";

export interface Pose {
  at: Vec3;
  facing: -1 | 1;
  hold: Hold;
  /** The index their light would have, if they carry one. */
  light: number;
}

export const BRIGHT_STEEL = hex("#b4bcc8");
export const SILVER_HAIR = hex("#d8d4cc");

/** Grounded cuffed boots, toes forward, under legs `apart` either side of centre. */
export function boots(
  fig: Figure,
  { apart, size = 1, stride = 0.04 }: { apart: number; size?: number; stride?: number },
) {
  for (const side of [-1, 1] as const) {
    const zOff = side * stride;
    fig.dome({
      centre: [side * apart, 0.065 * size, -0.02 + zOff],
      radii: [0.075 * size, 0.068 * size, 0.13 * size],
      colour: BOOT,
      rows: 3,
      cols: 5,
      minZ: -0.45,
      vary: 0.08,
    });
    fig.arc({
      centre: [side * apart, 0.16 * size, zOff],
      plane: XZ,
      radius: 0.078 * size,
      thickness: 0.024 * size,
      colour: DARK_LEATHER,
      count: 5,
      span: [-0.15 * Math.PI, 1.15 * Math.PI],
    });
  }
}
