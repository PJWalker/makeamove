import { AlphaFilter, Color, Container, Graphics } from "pixi.js";
import { visibleWorld } from "../camera";
import { areaPolygon, fromLocal, shapeOutline } from "../geometry";
import type { Point } from "../grid";
import { Lamp } from "../lampShader";
import type { Blocker } from "../lampShader";
import type { EffectElement, SceneElement, WallElement } from "../types";
import {
  blocked,
  blockingSegments,
  segmentDistance,
  lightReach,
  sightSegments,
  TOKEN_SHADE,
  tokenBlocker,
} from "../vision";
import type { Segment } from "../vision";
import { reducedMotion } from "../../ui/transition";
import type { RenderState } from "./state";
import { flat } from "./style";

/** A scene's lighting: whether it's on, and how dark it is where no light reaches (0 to 1). */
export interface Lighting {
  enabled: boolean;
  darkness: number;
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

/** An angle from an id, so each flickering light keeps its own rhythm. */
export function hashPhase(id: string): number {
  let h = 0;
  for (let index = 0; index < id.length; index++) h = (h * 31 + id.charCodeAt(index)) | 0;
  return ((h >>> 0) % 6283) / 1000;
}

/**
 * Light and sight: each light's colour washed over what it lights, the
 * darkness where lights don't reach, and fog over what the viewers can't see.
 */
export class LightingLayer {
  /** Each light's colour, washed over what it lights, under the darkness. */
  readonly tintLayer = new Container();
  /** Darkness where lights don't reach, with lights erased out of it. */
  readonly lightLayer = new Container();
  /** Everything outside the viewers' sight, with what they see erased out of it. */
  readonly sightLayer = new Container();
  private readonly lightG = new Graphics();
  /** Each light's reach, erased from the darkness by the lamp shader. */
  private readonly lampLayer = new Container();
  private readonly lamps = new Map<string, Lamp>();
  private readonly tints = new Map<string, Lamp>();
  /** The lights that flicker, with an offset so no two waver together. */
  private flickering: { lamps: Lamp[]; phase: number }[] = [];
  /** Glowing effects' colour, washed over them. */
  private readonly glowTint = new Graphics();
  /** Areas of solid light, and glowing effects, erased from the darkness. */
  private readonly lightErase = new Graphics({ blendMode: "erase" });
  /** Areas of solid dark, over everything else. */
  private readonly lightDark = new Graphics();
  private readonly sightG = new Graphics();
  private readonly sights = new Map<string, Lamp>();
  /** Where the viewers see from and the walls in the way, for hiding tokens they can't see; null when they see everything. */
  sight: Sight | null = null;
  /** The part of the world drawn over: what's in view, and a margin round it. */
  box = { x: 0, y: 0, w: 0, h: 0 };

  constructor(private readonly state: RenderState) {
    // Each draws dark over the view and erases what's lit or seen; a filter
    // renders it apart, so the erasing only cuts its own darkness.
    this.lightLayer.addChild(this.lightG, this.lampLayer, this.lightErase, this.lightDark);
    this.lightLayer.filters = [new AlphaFilter()];
    this.tintLayer.addChild(this.glowTint);
    this.sightLayer.addChild(this.sightG);
    this.sightLayer.filters = [new AlphaFilter()];
  }

  /**
   * Darkness, with each light's reach erased out of it by the lamp shader
   * (scene/lampShader.ts), its walls and tokens casting soft shadows; then,
   * for a player, black over everything their tokens can't see, by the same
   * shader with a lamp a pixel across; with fog of war, only dimmed, as what's
   * remembered. The GM sees the darkness at half strength.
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

    const lg = this.lightG.clear();
    const erase = this.lightErase.clear();
    const dark = this.lightDark.clear();
    const glowTint = this.glowTint.clear();
    const strength = viewerIds ? 1 : 0.5;
    const areas = s.elements.filter(
      (element) => element.type === "area" && !s.hidden.has(element.id),
    );
    this.lightLayer.visible =
      enabled &&
      (darkness > 0 || areas.some((element) => element.type === "area" && element.tone === "dark"));
    const lit = new Set<string>();
    const tinted = new Set<string>();
    this.flickering = [];
    this.tintLayer.visible = enabled;
    if (enabled) {
      lg.rect(box.x, box.y, box.w, box.h).fill({
        color: 0x00_00_00,
        alpha: darkness * strength,
      });
      const walls = blockingSegments(placed, ajar);
      const tokens = s.elements.flatMap((element) =>
        element.type === "token" && !s.hidden.has(element.id) ? [s.place(element)] : [],
      );
      for (const element of [...s.elements, ...s.motions.leaving()]) {
        if (element.type !== "light" || s.hidden.has(element.id)) continue;
        const t = s.place(element);
        const centre = { x: t.x, y: t.y };
        const strengthNow = s.motions.lightStrength(element.id);
        const bright = element.bright * strengthNow;
        const dim = element.dim * strengthNow;
        const reach = lightReach(bright, dim);
        // Tokens in reach cast short shadows; one the lamp sits on (a torch carried) casts none.
        const blockers: Blocker[] = [];
        for (const k of tokens) {
          if (Math.hypot(k.x - t.x, k.y - t.y) >= reach + k.w) continue;
          const b = tokenBlocker(centre, k, Math.min(k.w, k.h));
          if (b) blockers.push({ ...b, strength: TOKEN_SHADE });
        }
        const state = {
          at: centre,
          radius: Math.min(t.w, t.h) / 2,
          falloff: { bright, dim },
          box: { x: t.x - reach, y: t.y - reach, w: reach * 2, h: reach * 2 },
          walls: walls.filter((w) => segmentDistance(centre, w) < reach),
          blockers,
          colour: ({ ...element, ...t } as typeof element).colour,
        };
        const drawn: Lamp[] = [];
        if (this.lightLayer.visible) {
          lit.add(element.id);
          drawn.push(this.lampFor(this.lamps, element.id, this.lampLayer));
        }
        tinted.add(element.id);
        drawn.push(this.lampFor(this.tints, element.id, this.tintLayer, true));
        for (const lamp of drawn) lamp.update(state);
        if (element.flicker) this.flickering.push({ lamps: drawn, phase: hashPhase(element.id) });
      }
      for (const element of this.lightLayer.visible ? areas : []) {
        if (element.type !== "area") continue;
        const poly = flat(areaPolygon({ ...element, ...at(element) }));
        if (element.tone === "light") erase.poly(poly).fill({ color: 0xff_ff_ff, alpha: 1 });
        else dark.poly(poly).fill({ color: 0x00_00_00, alpha: strength });
      }
      for (const element of placed) {
        if (element.type !== "effect" || !element.glow || s.hidden.has(element.id)) continue;
        this.glow(element, this.lightLayer.visible ? erase : null, glowTint);
      }
    }
    this.dropLamps(this.lamps, lit);
    this.dropLamps(this.tints, tinted);

    const sg = this.sightG.clear();
    this.sightLayer.visible = Boolean(viewers?.length);
    this.sight = null;
    const seeing = new Set<string>();
    if (viewers?.length) {
      sg.rect(box.x, box.y, box.w, box.h).fill({
        color: UNSEEN,
        alpha: remembered ? REMEMBERED_SHADE : 1,
      });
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
        this.lampFor(this.sights, v.id, this.sightLayer).update({
          at: v.at,
          radius: 0.75 / s.camera.zoom,
          falloff: null,
          box,
          walls: sightWalls,
        });
      }
    }
    this.dropLamps(this.sights, seeing);
  }

  /**
   * A glowing effect: dim light through it, in its colour, at its strength
   * (its colour's opacity), softening towards its edge in nested rings.
   */
  private glow(element: EffectElement, erase: Graphics | null, tint: Graphics) {
    const colour = new Color(element.colour);
    const rings = GLOW_RINGS.length;
    // Rings that together lift the dark by half (dim light) in the middle.
    const lift = 1 - (1 - 0.5 * colour.alpha) ** (1 / rings);
    for (const k of GLOW_RINGS) {
      const poly = flat(
        shapeOutline(element, element.w * k, element.h * k).map((p) => fromLocal(element, p)),
      );
      erase?.poly(poly).fill({ color: 0xff_ff_ff, alpha: lift });
      tint.poly(poly).fill({ color: colour.toNumber(), alpha: (0.14 * colour.alpha) / rings });
    }
  }

  /** The lamp drawn for a light or a viewer, made the first time it's needed. */
  private lampFor(lamps: Map<string, Lamp>, id: string, layer: Container, tint = false): Lamp {
    let lamp = lamps.get(id);
    if (!lamp) {
      lamp = new Lamp(tint);
      layer.addChild(lamp.mesh);
      lamps.set(id, lamp);
    }
    return lamp;
  }

  /**
   * Waver the flickering lights, by a few sines out of step with each other,
   * so it never quite repeats. Whether there are any, to draw the next frame.
   * Steady under reduced motion.
   */
  flicker(): boolean {
    if (this.flickering.length === 0 || reducedMotion.matches) return false;
    const t = performance.now() / 1000;
    for (const { lamps, phase: p } of this.flickering) {
      const wave =
        0.5 * Math.sin(7.3 * t + p) +
        0.3 * Math.sin(13.7 * t + 2.1 * p) +
        0.2 * Math.sin(23.1 * t + 3.7 * p);
      const n = Math.min(1, Math.max(0, 0.55 + 0.45 * wave));
      for (const lamp of lamps) lamp.setFlicker(n);
    }
    return true;
  }

  /** Destroy the lamps not drawn this time. */
  private dropLamps(lamps: Map<string, Lamp>, keep: Set<string>) {
    for (const [id, lamp] of lamps) {
      if (keep.has(id)) continue;
      lamp.destroy();
      lamps.delete(id);
    }
  }

  /** Whether a place is in the viewers' sight (always true when they see everything). */
  inSight(t: Point): boolean {
    const { sight } = this;
    return !sight || sight.from.some((p) => !blocked(p, t, sight.walls));
  }
}
