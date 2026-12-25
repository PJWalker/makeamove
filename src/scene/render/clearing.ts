import { AlphaFilter, Container, Graphics } from "pixi.js";
import { corners } from "../geometry";
import { isPlainToken } from "../types";
import type { TokenElement } from "../types";
import type { RenderState } from "./state";
import { flat, WHITE } from "./style";

/**
 * A cover (sight, or fog) with holes where tokens this device is shown are
 * drawn off their places by their height. What's hidden is decided by where a
 * token is, so one flying in the open mustn't vanish behind the dark that's
 * further back on screen.
 */
export default class Clearing {
  readonly view = new Container();
  private readonly holes = new Graphics({ blendMode: "erase" });
  /** Rendered apart, so the holes only cut the cover. */
  private readonly alone = new AlphaFilter();
  private cut = false;
  private readonly cover: Container;

  constructor(cover: Container) {
    this.cover = cover;
    this.view.addChild(cover, this.holes);
  }

  draw(s: RenderState, shown: (token: TokenElement) => boolean) {
    const g = this.holes.clear();
    let any = false;
    for (const element of this.cover.visible ? s.elements : []) {
      if (element.type !== "token" || s.hidden.has(element.id)) continue;
      const seen = s.elevations.seen(element);
      if (seen === s.place(element) || !shown(element)) continue;
      any = true;
      if (isPlainToken(element)) g.poly(flat(corners(seen)));
      else g.circle(seen.x, seen.y, Math.min(seen.w, seen.h) / 2);
      g.fill(WHITE);
    }
    this.view.visible = this.cover.visible;
    this.holes.visible = any;
    if (any === this.cut) return;
    this.cut = any;
    this.view.filters = any ? [this.alone] : [];
  }
}
