import { Graphics } from "pixi.js";
import { toScreen, zoomDown } from "../camera";
import type { Camera } from "../camera";
import { isDisc, rectBetween } from "../floor";
import { corners } from "../geometry";
import type { Point } from "../grid";
import type { SceneElement, Transform } from "../types";
import { HANDLE_SIZE, knobFrame, lightHandles, rotateHandlePosition } from "./handles";
import type { RenderState } from "./state";
import { ACCENT, INK } from "./style";

/** How far outside a token its selection ring is, in px. */
const GAP = 3;

export interface OverlayState {
  selected: SceneElement[];
  /** Show resize and rotate handles (one unlocked element selected). */
  handles: boolean;
  /** Frame around a multi-selection, with a knob to rotate it as a group. */
  group: Transform | null;
  /** Where a marquee was started and where it's got to, in the world: opposite corners of a box on screen. */
  marquee: { from: Point; to: Point } | null;
  /** The token this device's targets are measured from, if any. */
  rangeFrom: string | null;
}

/** A frame's corners on screen: top left, top right, bottom right, bottom left. */
function screenCorners(t: Transform, cam: Camera): Point[] {
  return corners(t).map((p) => toScreen(cam, p));
}

/** Just where something is and its size, without the rest of what it holds. */
const where = ({ x, y, w, h }: Transform) => ({ x, y, w, h });

/** Draw the stem from the middle of a frame's top edge to its rotate knob; returns where the knob is. */
function drawKnobStem(g: Graphics, t: Transform, cam: Camera): Point {
  const [tl, tr] = screenCorners(t, cam) as [Point, Point];
  const knob = rotateHandlePosition(t, cam);
  g.moveTo((tl.x + tr.x) / 2, (tl.y + tr.y) / 2)
    .lineTo(knob.x, knob.y)
    .stroke({ color: ACCENT, width: 2 });
  return knob;
}

/** The selection, its handles, and the marquee, in screen space. */
export class OverlayLayer {
  readonly view = new Graphics();

  constructor(private readonly state: RenderState) {}

  draw(o: OverlayState) {
    const s = this.state;
    const g = this.view.clear();
    const { selected, handles, group, marquee } = o;
    const cam = s.camera;

    for (const element of selected) {
      const t = s.elevations.seen(element);
      if (isDisc(element)) {
        const c = toScreen(cam, t);
        const r = Math.min(t.w, t.h) / 2;
        g.ellipse(c.x, c.y, r * cam.zoom + GAP, r * zoomDown(cam) + GAP);
      } else {
        g.poly(screenCorners(t, cam));
      }
      g.stroke({
        color: element.locked ? 0xff_ff_ff : ACCENT,
        alpha: element.locked ? 0.5 : 1,
        width: 2,
      });
    }

    const selectedElement = selected.length === 1 ? selected[0]! : undefined;
    if (handles && selectedElement?.type === "light") {
      const element = selectedElement;
      const light = {
        ...element,
        ...s.previews.get(element.id),
        ...where(s.elevations.seen(element)),
      } as typeof element;
      const c = toScreen(cam, light);
      for (const r of [light.bright, light.dim]) {
        g.ellipse(c.x, c.y, r * cam.zoom, r * zoomDown(cam)).stroke({
          color: ACCENT,
          alpha: 0.8,
          width: 1.5,
        });
      }
      for (const { at } of lightHandles(light, cam)) g.circle(at.x, at.y, HANDLE_SIZE / 2 + 1);
      g.fill(ACCENT).stroke({ color: INK, width: 1.5 });
    } else if (handles && selected.length === 1) {
      const element = selected[0]!;
      const t = s.elevations.seen(element);
      const points = screenCorners(t, cam);
      const knob = drawKnobStem(g, knobFrame(element, t, cam), cam);
      for (const p of points) {
        g.rect(p.x - HANDLE_SIZE / 2, p.y - HANDLE_SIZE / 2, HANDLE_SIZE, HANDLE_SIZE);
      }
      g.circle(knob.x, knob.y, HANDLE_SIZE / 2 + 1);
      g.fill(ACCENT).stroke({ color: INK, width: 1.5 });
    }

    if (group) {
      g.poly(screenCorners(group, cam)).stroke({
        color: ACCENT,
        alpha: 0.6,
        width: 1.5,
      });
      const knob = drawKnobStem(g, group, cam);
      g.circle(knob.x, knob.y, HANDLE_SIZE / 2 + 1);
      g.fill(ACCENT).stroke({ color: INK, width: 1.5 });
    }

    if (marquee) {
      const box = rectBetween(toScreen(cam, marquee.from), toScreen(cam, marquee.to));
      g.rect(box.x, box.y, box.w, box.h)
        .fill({ color: ACCENT, alpha: 0.08 })
        .stroke({ color: ACCENT, alpha: 0.7, width: 1.5 });
    }
  }
}
