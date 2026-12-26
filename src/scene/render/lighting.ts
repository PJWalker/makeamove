import { Color, Container, Graphics } from "pixi.js";
import { visibleWorld } from "../camera";
import { areaPolygon, fromLocal, shapeOutline } from "../geometry";
import type { Point } from "../grid";
import type { EffectElement, SceneElement, WallElement } from "../types";
import { blocked, blockingSegments, segmentDistance, lightReach, sightSegments } from "../vision";
import type { Segment } from "../vision";
import { reducedMotion } from "../../ui/transition";
import { hashPhase } from "../tokenMotion";
import ReliefCover from "./reliefCover";
import type { RenderState } from "./state";
import { SightMesh } from "./sightMesh";
import { flat, WHITE } from "./style";

/** A scene's lighting: whether it's on, and how dark it is where no light reaches (0 to 1). */
export interface Lighting {
  enabled: boolean;
  darkness: number;
}

/** A light as it shines now. */
export interface LampLight {
  id: string;
  at: Point;
  /** How high it is over the scene's floor, in world px. */
  height: number;
  /** Whether it's left to hang where it will, so it's carried by a token it's on. */
  hangs: boolean;
  /** How big the lamp itself is: how soft its shadows are. */
  radius: number;
  bright: number;
  dim: number;
  /** Red, green and blue, 0 to 1. */
  colour: [number, number, number];
  /** The walls in its reach. */
  walls: Segment[];
  /** How far through a flicker it is: 1 at full strength and reach. */
  level: number;
}

/** Where the viewers see from, and the walls in the way. */
export interface Sight {
  from: Point[];
  walls: Segment[];
}

/** The colour of what players can't see. */
export const UNSEEN = 0x05_07_0c;

/** How dark what players remember but can't see now is, with fog of war (0 to 1). */
const REMEMBERED_SHADE = 0.6;

/** The sizes of a glowing effect's nested rings, which soften its edge. */
const GLOW_RINGS = Array.from({ length: 10 }, (_, index) => 1 - index * 0.05);

/** The colour a light tints with: a see-through one tints less, towards white, which doesn't tint at all. */
function shine(colour: string): LampLight["colour"] {
  const c = new Color(colour);
  const toWhite = (v: number) => 1 - c.alpha * (1 - v);
  return [toWhite(c.red), toWhite(c.green), toWhite(c.blue)];
}

/**
 * A glowing effect: dim light through it, in its colour, at its strength
 * (its colour's opacity), softening towards its edge in nested rings. Each is
 * given with how much of the dark it lifts, and its colour.
 */
function glow(
  element: EffectElement,
  ring: (poly: number[], fill: { lift: number; tint: { color: number; alpha: number } }) => void,
) {
  const colour = new Color(element.colour);
  const rings = GLOW_RINGS.length;
  // Rings that together lift the dark by half (dim light) in the middle.
  const lift = 1 - (1 - 0.5 * colour.alpha) ** (1 / rings);
  const tint = { color: colour.toNumber(), alpha: (0.14 * colour.alpha) / rings };
  for (const k of GLOW_RINGS) {
    const outline = shapeOutline(element, element.w * k, element.h * k);
    ring(flat(outline.map((p) => fromLocal(element, p))), { lift, tint });
  }
}

/**
 * Light and sight: the lamps, for the 3D scene to light (lamps/lampLights.ts), the
 * areas and effects that are lit or dark whatever the lamps do, and fog over
 * what the viewers can't see.
 */
export class LightingLayer {
  /** Glowing effects' colour, and over it the lamps', under the darkness. */
  readonly tintLayer = new Container();
  /** Darkness where lights don't reach, then areas of solid dark. */
  readonly lightLayer = new Container();
  /** Everything outside the viewers' sight, with what they see erased out of it. */
  readonly sightLayer = new Container();
  /** Marks where in the stack the 3D scene washes lamps' colours over what they light. */
  readonly lampTint = new Container();
  /**
   * Areas of solid light, and glowing effects. The 3D scene draws the darkness
   * in its place in the stack, with this and the lamps' light cut out of it.
   */
  readonly lit = new Graphics();
  /** The lamps shining now. */
  lamps: LampLight[] = [];
  /** How dark it is where no light reaches, as this device sees it (0 to 1). */
  dark = 0;
  /** The lights that flicker, with an offset so no two waver together. */
  private flickering: { lamp: LampLight; phase: number }[] = [];
  /** Glowing effects' colour, washed over them. */
  private readonly glowTint = new Graphics();
  /** Areas of solid dark, over everything else. */
  private readonly lightDark = new Graphics();
  private readonly sightG = new Graphics();
  /** What the cover over what's out of sight was last drawn for. */
  private covered = "";
  /** All that's in the sight layer, apart from how it's laid over raised ground. */
  readonly outOfSight = new Container();
  /** Areas of solid dark, laid over raised ground. */
  readonly darkCover = new ReliefCover(this.lightDark);
  /** The cover over what's out of sight, laid over raised ground. */
  readonly sightCover = new ReliefCover(this.sightLayer);
  private readonly sights = new Map<string, SightMesh>();
  /** Where the viewers see from and the walls in the way, for hiding tokens they can't see; null when they see everything. */
  sight: Sight | null = null;
  /** The part of the world drawn over: what's in view, and a margin round it. */
  box = { x: 0, y: 0, w: 0, h: 0 };

  constructor(private readonly state: RenderState) {
    this.lightLayer.addChild(this.lit, this.lightDark);
    this.tintLayer.addChild(this.glowTint, this.lampTint);
    // Sight covers the view and erases what's seen.
    this.outOfSight.addChild(this.sightG);
    this.sightLayer.addChild(this.outOfSight);
  }

  /**
   * Set out the lamps and how dark it is without them; then, for a player,
   * black over everything their tokens can't see (sightMesh.ts); with fog of
   * war, only dimmed, as what's remembered. The GM sees the darkness at half
   * strength.
   */
  draw(lighting: Lighting, viewerIds: string[] | null, remembered: boolean) {
    const s = this.state;
    const view = visibleWorld(s.camera, s.size.width, s.size.height);
    const margin = Math.max(view.w, view.h);
    const box = {
      x: view.x - margin,
      y: view.y - margin,
      w: view.w + 2 * margin,
      h: view.h + 2 * margin,
    };
    this.box = box;
    const at = (element: SceneElement) => s.previews.get(element.id) ?? element;
    const ajar = (door: WallElement) => s.motions.ajar(door);
    const { enabled, darkness } = lighting;
    const viewers =
      viewerIds?.flatMap((id) => {
        const element = s.byId.get(id);
        return element ? [element] : [];
      }) ?? null;
    // Only walls and effects block or glow, so only they need placing where they're dragged to.
    // Panning redraws this every frame, so skip the work when there's no light or sight to draw.
    const placed: SceneElement[] =
      enabled || viewers?.length
        ? s.elements.flatMap((element) =>
            element.type === "wall" || element.type === "effect"
              ? [{ ...element, ...at(element) }]
              : [],
          )
        : [];

    const erase = this.lit.clear();
    const dark = this.lightDark.clear();
    const glowTint = this.glowTint.clear();
    const strength = viewerIds ? 1 : 0.5;
    const areas = s.elements.filter(
      (element) => element.type === "area" && !s.hidden.has(element.id),
    );
    this.lightLayer.visible =
      enabled &&
      (darkness > 0 || areas.some((element) => element.type === "area" && element.tone === "dark"));
    this.dark = darkness * strength;
    this.lamps = [];
    this.flickering = [];
    this.tintLayer.visible = enabled;
    if (enabled) {
      const walls = blockingSegments(placed, ajar);
      for (const element of [...s.elements, ...s.motions.leaving()]) {
        if (element.type !== "light" || s.hidden.has(element.id)) continue;
        const t = s.place(element);
        const centre = { x: t.x, y: t.y };
        const strengthNow = s.motions.lightStrength(element.id);
        const bright = element.bright * strengthNow;
        const dim = element.dim * strengthNow;
        const reach = lightReach(bright, dim);
        const lamp: LampLight = {
          id: element.id,
          at: centre,
          height: s.elevations.heightOf(element),
          hangs: element.elevation === undefined,
          radius: Math.min(t.w, t.h) / 2,
          bright,
          dim,
          colour: shine(element.colour),
          walls: walls.filter((w) => segmentDistance(centre, w) < reach),
          level: 1,
        };
        this.lamps.push(lamp);
        if (element.flicker) this.flickering.push({ lamp, phase: hashPhase(element.id) });
      }
      for (const element of this.lightLayer.visible ? areas : []) {
        if (element.type !== "area") continue;
        const poly = flat(areaPolygon({ ...element, ...at(element) }));
        if (element.tone === "light") erase.poly(poly).fill({ color: 0xff_ff_ff, alpha: 1 });
        else dark.poly(poly).fill({ color: 0x00_00_00, alpha: strength });
      }
      for (const element of placed) {
        if (element.type !== "effect" || !element.glow || s.hidden.has(element.id)) continue;
        const { x, y, w, h } = s.elevations.seen(element);
        glow({ ...element, x, y, w, h }, (poly, { tint }) => glowTint.poly(poly).fill(tint));
        if (this.lightLayer.visible)
          glow(element, (poly, { lift }) => erase.poly(poly).fill({ color: WHITE, alpha: lift }));
      }
    }
    // Nothing to draw needs no texture drawn for it.
    this.glowTint.visible = glowTint.bounds.isValid;
    this.lightDark.visible = dark.bounds.isValid;

    this.sightLayer.visible = Boolean(viewers?.length);
    this.sight = null;
    const seeing = new Set<string>();
    if (viewers?.length) {
      const alpha = remembered ? REMEMBERED_SHADE : 1;
      const covered = [box.x, box.y, box.w, box.h, alpha].join(":");
      // Left alone while it's the same, so what's drawn from it can be too.
      if (covered !== this.covered)
        this.sightG.clear().rect(box.x, box.y, box.w, box.h).fill({ color: UNSEEN, alpha });
      this.covered = covered;
      const sightWalls = sightSegments(
        placed.filter((element) => !s.hidden.has(element.id)),
        ajar,
      );
      const from = viewers.map((element) => {
        const t = at(element);
        return { id: element.id, at: { x: t.x, y: t.y } };
      });
      this.sight = { from: from.map((v) => v.at), walls: sightWalls };
      for (const v of from) {
        seeing.add(v.id);
        // An eye a pixel across, so the edge of sight is smooth but sharp.
        this.sightOf(v.id).update({
          at: v.at,
          radius: 0.75 / s.camera.zoom,
          box,
          walls: sightWalls,
        });
      }
    }
    for (const [id, sight] of this.sights) {
      if (seeing.has(id)) continue;
      sight.destroy();
      this.sights.delete(id);
    }
  }

  /** The mesh drawn for a viewer, made the first time it's needed. */
  private sightOf(id: string): SightMesh {
    let sight = this.sights.get(id);
    if (!sight) {
      sight = new SightMesh();
      this.outOfSight.addChild(sight.mesh);
      this.sights.set(id, sight);
    }
    return sight;
  }

  /**
   * Waver the flickering lights, by a few sines out of step with each other,
   * so it never quite repeats. Whether there are any, to draw the next frame.
   * Steady under reduced motion.
   */
  flicker(): boolean {
    if (this.flickering.length === 0 || reducedMotion.matches) return false;
    const t = performance.now() / 1000;
    for (const { lamp, phase: p } of this.flickering) {
      const wave =
        0.5 * Math.sin(7.3 * t + p) +
        0.3 * Math.sin(13.7 * t + 2.1 * p) +
        0.2 * Math.sin(23.1 * t + 3.7 * p);
      lamp.level = Math.min(1, Math.max(0, 0.55 + 0.45 * wave));
    }
    return true;
  }

  /** Whether a place is in the viewers' sight (always true when they see everything). */
  inSight(t: Point): boolean {
    const { sight } = this;
    return !sight || sight.from.some((p) => !blocked(p, t, sight.walls));
  }
}
