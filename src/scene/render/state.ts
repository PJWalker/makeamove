import type { Application } from "pixi.js";
import type { PeerBlobs } from "../../media/images";
import type { Camera } from "../camera";
import type { Grid } from "../grid";
import type { SceneElement, Transform } from "../types";
import type { Elevations } from "./elevations";
import type { Motions } from "./motions";
import type UnseenGround from "./unseenGround";

/** The parts of the picture that can be marked for redrawing (see SceneRenderer.invalidate). */
export type RenderPart =
  | "camera"
  | "elements"
  | "grid"
  | "lighting"
  | "overlay"
  | "presence"
  | "previews";

/** What every layer reads to draw a frame: the renderer, seen read-only. */
export interface RenderState {
  readonly app: Application;
  /** Where to fetch images this device lacks. */
  readonly peers: PeerBlobs | null;
  readonly camera: Camera;
  readonly grid: Grid;
  readonly size: { width: number; height: number };
  /** The scene's elements, bottom to top. */
  readonly elements: readonly SceneElement[];
  readonly byId: ReadonlyMap<string, SceneElement>;
  /** Live transforms while dragging. */
  readonly previews: ReadonlyMap<string, Transform>;
  /** Where an element is now, on the map: where it's being dragged, on its way there, or where it is. See `elevations.seen` for where that shows. */
  place(element: SceneElement): Transform;
  /** What's moving, arriving and leaving. */
  readonly motions: Motions;
  /** How high everything is, and where that makes it show. */
  readonly elevations: Elevations;
  /** The raised ground that's hidden from this device. */
  readonly unseenGround: UnseenGround;
  /** Whether maps' heights show, tinted: while the GM works on them. */
  readonly heightsShown: boolean;
  /** How many times heights being painted have changed. */
  readonly heightsPainted: number;
  /** Elements hidden for now, such as text while it's edited. */
  readonly hidden: ReadonlySet<string>;
  /** Parts of the canvas covered by UI, in screen px. */
  insets(): { left: number; right: number; top: number };
  invalidate(...what: RenderPart[]): void;
}
