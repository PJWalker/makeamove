import { Graphics } from "pixi.js";
import { toScreen, zoomDown } from "../camera";
import type { TokenElement } from "../types";
import type { RenderState } from "./state";
import { INK, WHITE } from "./style";
import { onScreen } from "./view";

/** How big the ring on the ground is, as a share of the token. */
const RING = 0.6;
/** How far up the screen, in px, a token has to be lifted for its stem to be all there. */
const FULL_LIFT = 40;
/** The dot in the middle of the ring, in px. */
const DOT = 3;
/** Light over dark, so it shows on any map. */
const STROKES = [
  { color: INK, width: 5, alpha: 0.45 },
  { color: WHITE, width: 2, alpha: 0.9 },
];

/**
 * In a tilted view, a line down from each token that's off the ground to a
 * ring on the ground under it, so where it's flying over can be told from
 * how high it is.
 */
export default class Stems {
  readonly view = new Graphics();

  private readonly state: RenderState;

  constructor(state: RenderState) {
    this.state = state;
  }

  draw(shown: (token: TokenElement) => boolean) {
    const s = this.state;
    const { camera, elevations } = s;
    const g = this.view.clear();
    this.view.visible = elevations.lift > 0;
    if (!this.view.visible) return;
    onScreen(g, camera);
    for (const element of s.elements) {
      if (element.type !== "token" || s.hidden.has(element.id)) continue;
      if (!elevations.aloft(element) || !shown(element)) continue;
      const seen = elevations.seen(element);
      const body = toScreen(camera, { x: seen.x, y: seen.y + seen.h / 2 });
      const foot = toScreen(camera, elevations.onGround(s.place(element)));
      const alpha = Math.min(1, (foot.y - toScreen(camera, seen).y) / FULL_LIFT);
      if (alpha <= 0) continue;
      const radius = (Math.min(seen.w, seen.h) / 2) * RING;
      for (const stroke of STROKES) {
        const line = { ...stroke, alpha: stroke.alpha * alpha };
        g.ellipse(foot.x, foot.y, radius * camera.zoom, radius * zoomDown(camera)).stroke(line);
        if (foot.y > body.y) g.moveTo(foot.x, foot.y).lineTo(body.x, body.y).stroke(line);
      }
      g.circle(foot.x, foot.y, DOT).fill({ color: WHITE, alpha });
    }
  }
}
