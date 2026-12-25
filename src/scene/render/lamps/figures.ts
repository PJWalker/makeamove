import type { Mesh, Texture } from "three";
import type { Camera } from "../../camera";
import { figureHeight } from "../../figure";
import type { Point } from "../../grid";
import type { LampLight } from "../lighting";

/** How wide a figure is, as a share of its token: creatures don't fill their space. */
const FIGURE_WIDTH = 0.7;
/** A token as the light meets it, in world px. */
export interface Figure {
  x: number;
  y: number;
  /** How wide the token is. */
  size: number;
  /** How far off the ground it stands. */
  base: number;
  /** How solid it is: 0 can't be seen. */
  alpha: number;
  /** Its picture, as it's placed on screen. */
  picture: { mesh: Mesh; texture: Texture };
}

/** What the lamps shine on, this frame. */
export interface Lit {
  camera: Camera;
  cell: number;
  lamps: readonly LampLight[];
  figures: readonly Figure[];
  /** How dark it is where no lamp reaches (0 to 1). */
  dark: number;
  /** What's lit whatever the lamps do, over the whole view; null if nothing is. */
  lit: Texture | null;
}

/** Where a lamp shines from. */
export interface LampPlace extends Point {
  height: number;
}

/** How wide a figure stands, from its middle. */
export const radiusOf = (figure: Figure) => (figure.size / 2) * FIGURE_WIDTH;

/** How near a figure comes to a lamp. */
export function gap(from: LampPlace, figure: Figure, cell: number): number {
  const beside = Math.hypot(figure.x - from.x, figure.y - from.y) - radiusOf(figure);
  const top = figure.base + figureHeight(figure.size, cell);
  return Math.hypot(Math.max(0, beside), Math.max(0, from.height - top, figure.base - from.height));
}
