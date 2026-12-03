import type { Motion, Vec3 } from "./splat";

export interface StrokeStyle {
  vary?: number;
  opacity?: number;
  motion?: Motion;
  phase?: number;
  /** Subtle top-to-bottom value multiplier [top, bottom]. */
  gradient?: readonly [number, number];
}

export interface DabSpec extends StrokeStyle {
  at: Vec3;
  normal: Vec3;
  along: Vec3;
  size: readonly [number, number];
  colour: Vec3;
}

export interface DotSpec {
  at: Vec3;
  size: Vec3 | number;
  colour: Vec3;
  opacity: number;
  light?: number;
  motion?: Motion;
  phase?: number;
  lit?: boolean;
  heading?: Vec3;
}

export interface DrapeSpec extends StrokeStyle {
  from: Vec3;
  to: Vec3;
  radii: readonly [number, number];
  colour: Vec3;
  folds?: number;
  depth?: number;
  arc?: readonly [number, number];
  rings?: number;
  columns?: number;
  twist?: number;
  scallop?: number;
}

export interface DomeSpec extends StrokeStyle {
  centre: Vec3;
  radii: Vec3;
  colour: Vec3;
  wrap?: "lat" | "lon";
  minZ?: number;
  rows?: number;
  cols?: number;
}

export interface LimbSpec extends StrokeStyle {
  points: readonly Vec3[];
  radii: readonly [number, number];
  colour: Vec3;
  around?: number;
  segments?: number;
  facing?: Vec3;
  widthScale?: number;
}

export interface DiscSpec extends StrokeStyle {
  centre: Vec3;
  radii: readonly [number, number];
  colour: Vec3;
  normal?: Vec3;
  rings?: number;
  inner?: number;
  dome?: number;
}

export interface ArcSpec extends StrokeStyle {
  centre: Vec3;
  plane: readonly [Vec3, Vec3];
  radius: number;
  thickness: number;
  colour: Vec3;
  count: number;
  span?: readonly [number, number];
  normal?: Vec3;
  taper?: readonly [number, number] | "crescent";
}

export interface FigureAnchor {
  origin: Vec3;
  facing: -1 | 1;
  idlePhase?: number;
}
