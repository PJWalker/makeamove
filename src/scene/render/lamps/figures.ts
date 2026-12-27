import type { Mesh, Texture } from "three";
import type { Camera } from "../../camera";
import { figureHeight } from "../../figure";
import type { Point } from "../../grid";
import type { Ground } from "../elevations";
import type { LampLight } from "../lighting";
import type UnseenGround from "../unseenGround";

/** How wide a figure is, as a share of its token: creatures don't fill their space. */
const FIGURE_WIDTH = 0.7;
/** A token as the light meets it, in world px. */
export interface Figure {
  x: number;
  y: number;
  /** How wide the token is. */
  size: number;
  /** How high its feet are over the scene's floor. */
  base: number;
  /** How high it's drawn as being, which says how far it leans out. */
  plane: number;
  /** How solid it is: 0 can't be seen. */
  alpha: number;
  /** Its picture, as it's placed on screen. */
  picture: { mesh: Mesh; texture: Texture };
}

/** The ground the lamps shine on, and how what's high leans out from the middle of the view (relief.ts). */
export interface LitGround {
  maps: readonly Ground[];
  /** What's hidden of them. */
  unseen: UnseenGround;
  tallest: number;
  slope: number;
  /** How far up the screen each world px of height lifts it: as how far across the floor that is, and in screen px. */
  rise: Point;
  lift: number;
  /** The middle of the view, in the world. */
  middle: Point;
  /** How many times heights being painted have changed. */
  painted: number;
}

/** What the lamps shine on, this frame. */
export interface Lit {
  camera: Camera;
  size: { width: number; height: number };
  ground: LitGround;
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

/** How high the top of a figure is. */
export const topOf = (figure: Figure, cell: number) =>
  figure.base + figureHeight(figure.size, cell);

/** How near a figure comes to a lamp. */
export function gap(from: LampPlace, figure: Figure, cell: number): number {
  const beside = Math.hypot(figure.x - from.x, figure.y - from.y) - radiusOf(figure);
  const top = topOf(figure, cell);
  return Math.hypot(Math.max(0, beside), Math.max(0, from.height - top, figure.base - from.height));
}

/** How far off the furthest of a figure is from a lamp. */
export function furthest(from: LampPlace, figure: Figure, cell: number): number {
  const beside = Math.hypot(figure.x - from.x, figure.y - from.y) + radiusOf(figure);
  const top = topOf(figure, cell);
  return Math.hypot(
    beside,
    Math.max(Math.abs(top - from.height), Math.abs(figure.base - from.height)),
  );
}
