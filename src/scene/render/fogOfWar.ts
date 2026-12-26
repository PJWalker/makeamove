import { Container, Graphics } from "pixi.js";
import { fogPasses, fogShade, tokenShows } from "../fog";
import type { FogCover, FogMode, FogPass } from "../fog";
import { insidePolygon, shapeCovers, shapePolygon } from "../geometry";
import type { Point } from "../grid";
import type { Box } from "../vision";
import type { Sight } from "./lighting";
import { UNSEEN } from "./lighting";
import ReliefCover from "./reliefCover";
import type { RenderState } from "./state";
import { SightMesh } from "./sightMesh";
import { flat } from "./style";

/** A scene's fog of war: how it's revealed, and what its characters have seen. */
export interface FogOfWar {
  mode: FogMode;
  /** What characters have seen, by the key of where from, each a polygon in the world. */
  explored: ReadonlyMap<string, Point[]>;
}

/** How strongly the GM sees the fog, so they can tell what players see and still see under it. */
const GM_STRENGTH = 0.45;

/**
 * Fog of war over everything players haven't had revealed. It's painted as
 * the passes fog.ts proves leave exactly the revealed places clear: cover
 * everything, clear what's been explored, what's in sight and what the GM
 * revealed, then cover what the GM hid.
 */
export class FogOfWarLayer {
  readonly view = new Container();
  /** All that's in it, apart from how it's laid over raised ground. */
  readonly painted = new Container();
  /** The fog, laid over raised ground. */
  readonly laid = new ReliefCover(this.view);
  fog: FogOfWar = { mode: "none", explored: new Map() };
  /** Whether this device sees under the fog (the GM's). */
  seeAll = false;
  private readonly cover = new Graphics();
  private readonly clearExplored = new Graphics({ blendMode: "erase" });
  private readonly clearSight = new Container();
  private readonly clearRevealed = new Graphics({ blendMode: "erase" });
  private readonly coverHidden = new Graphics();
  private readonly passes: Record<FogPass, Container> = {
    cover: this.cover,
    clearExplored: this.clearExplored,
    clearSight: this.clearSight,
    clearRevealed: this.clearRevealed,
    coverHidden: this.coverHidden,
  };
  private readonly sights: SightMesh[] = [];

  constructor(private readonly state: RenderState) {
    this.view.addChild(this.painted);
  }

  draw(sight: Sight | null, box: Box) {
    const { mode, explored } = this.fog;
    const passes = fogPasses(mode);
    this.view.visible = passes.length > 0;
    this.painted.removeChildren();
    if (!this.view.visible) {
      this.setSights(0);
      return;
    }
    const s = this.state;
    const alpha = this.seeAll ? GM_STRENGTH : 1;
    const cover = this.cover.clear();
    const clearExplored = this.clearExplored.clear();
    const clearRevealed = this.clearRevealed.clear();
    const coverHidden = this.coverHidden.clear();
    cover.rect(box.x, box.y, box.w, box.h).fill({ color: UNSEEN, alpha });
    for (const [key, poly] of explored)
      clearExplored
        .poly(flat(poly))
        .fill({ color: 0xff_ff_ff, alpha: s.motions.dissolved(`explored:${key}`) });
    for (const element of [...s.elements, ...s.motions.leaving()]) {
      if (element.type !== "fog" || s.hidden.has(element.id)) continue;
      const poly = flat(shapePolygon({ ...element, ...s.previews.get(element.id) }));
      const there = s.motions.dissolved(element.id);
      if (element.force === "reveal")
        clearRevealed.poly(poly).fill({ color: 0xff_ff_ff, alpha: there });
      else coverHidden.poly(poly).fill({ color: UNSEEN, alpha: alpha * there });
    }
    const from = sight?.from ?? [];
    this.setSights(from.length);
    for (const [index, at] of from.entries())
      this.sights[index]!.update({
        at,
        radius: 0.75 / s.camera.zoom,
        box,
        walls: sight!.walls,
      });
    this.painted.addChild(...passes.map((p) => this.passes[p]));
  }

  /** Keep `n` sights, one for each place the viewers see from. */
  private setSights(n: number) {
    while (this.sights.length < n) {
      const eye = new SightMesh();
      this.clearSight.addChild(eye.mesh);
      this.sights.push(eye);
    }
    for (const eye of this.sights.splice(n)) eye.destroy();
  }

  /**
   * Whether a place looks clear to this device, rather than dimmed or
   * hidden: fog.ts decides from what covers it, and whether it's in the
   * viewers' sight (`vision`: whether they see only what their tokens see).
   */
  clear(p: Point, inSight: boolean, vision: boolean): boolean {
    const { mode, cover } = this.coverAt(p, inSight);
    return fogShade(mode, vision, cover) === "clear";
  }

  /** Whether nothing of a place shows to this device, not even as it's remembered. */
  conceals(p: Point, inSight: boolean, vision: boolean): boolean {
    const { mode, cover } = this.coverAt(p, inSight);
    return fogShade(mode, vision, cover) === "unseen";
  }

  /** Whether a token there shows to this device: one it sees through (`own`) always, else as fog.ts's `tokenShows` decides. */
  showsToken(p: Point, t: { own: boolean; inSight: boolean; vision: boolean }): boolean {
    const { mode, cover } = this.coverAt(p, t.inSight);
    return tokenShows(mode, { own: t.own, vision: t.vision, cover });
  }

  /** The fog mode this device sees by, and what covers a place. */
  private coverAt(p: Point, inSight: boolean): { mode: FogMode; cover: FogCover } {
    const s = this.state;
    const mode = this.seeAll ? "none" : this.fog.mode;
    const fogShapes = (force: "hide" | "reveal") =>
      mode !== "none" &&
      s.elements.some(
        (element) =>
          element.type === "fog" &&
          element.force === force &&
          !s.hidden.has(element.id) &&
          shapeCovers({ ...element, ...s.previews.get(element.id) }, p),
      );
    return {
      mode,
      cover: {
        hidden: fogShapes("hide"),
        revealed: fogShapes("reveal"),
        explored:
          mode === "auto" && this.fog.explored.values().some((poly) => insidePolygon(poly, p)),
        inSight,
      },
    };
  }
}
