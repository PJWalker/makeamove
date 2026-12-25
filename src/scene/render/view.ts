import type { Container, Graphics } from "pixi.js";
import { zoomDown } from "../camera";
import type { Camera } from "../camera";
import type { Pose } from "../tokenMotion";
import type { Transform } from "../types";
import type ReliefView from "./reliefView";
import type { RenderState } from "./state";
import type { SdfText } from "./sdfText";

/** An element's drawing: its root in a layer, and how to move it to a transform. */
export interface View {
  root: Container;
  /** Changes when the element needs rebuilding rather than just moving. */
  key: string;
  /** Changes when asynchronously loaded drawing content arrives. */
  revision?: number;
  apply: (t: Transform) => void;
  dropHighlight?: Graphics;
  dropFlash?: Graphics;
  /** A token's body, turned over and greyed when it's down. */
  pose?: Container;
  /** How grey its body is, 0 to 1. */
  grey?: number;
  /** How a token is posed as it moves, hovers or is struck; at rest if absent. */
  motion?: Pose;
  /** What only the GM sees: a wall, a lamp or area, an effect's outline. */
  helper?: Container;
  /** A door's leaves, which players see once they know of it. */
  door?: Container;
  /** Swing a door `open`, 0 to 1, on a grid of `cell`-sized cells. */
  swing?: (open: number, cell: number) => void;
  /** A pin's name, under it: its target's title, set as it changes (ElementLayer.syncPins). */
  pinLabel?: SdfText;
  /** Play out a moving effect as it is at `time`, in seconds. */
  animate?: (time: number) => void;
  /** Follow the camera, for what's drawn differently by what's on screen (a map's tiles and heights). */
  track?: (state: RenderState, resolution: number) => void;
  /** A map's heights. */
  relief?: ReliefView;
}

/** Lay a drawing inside the world out in screen px instead, whatever the camera does. */
export function onScreen(view: Container, camera: Camera) {
  view.scale.set(1 / camera.zoom, 1 / zoomDown(camera));
  view.position.set(-camera.x / camera.zoom, -camera.y / zoomDown(camera));
}

/** Graphics only free their own geometry when told to destroy their context. */
export const DESTROY_VIEW = { children: true, context: true } as const;
