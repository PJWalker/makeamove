import type { HeightField } from "../../media/heights";
import { reducedMotion } from "../../ui/transition";
import type { Camera } from "../camera";
import { ISOMETRIC, riseOf, toWorld } from "../camera";
import { lampStandsAt, standsAt } from "../elevation";
import { lampHeight } from "../figure";
import { upScreen } from "../floor";
import type { Grid, Point } from "../grid";
import { heightAt, peakOf } from "../heightField";
import { leanOf, leanOut, slopeOf, traceBack } from "../relief";
import { hasElevation } from "../types";
import type { MapElement, SceneElement, Transform } from "../types";
import { cellOf } from "./motions";

/** How quickly things rise and fall to a new height: the time, in ms, to go most of the way. */
const RISE_MS = 60;
/** The longest a frame counts for, in ms, so a rise after a pause is still seen. */
const MAX_FRAME_MS = 100;
/** How near, in world px, counts as having got there. */
const NEAR = 0.25;
/** Heights tried, from the top down, to find what's under a place on screen. */
const STEPS = 64;
/** Halvings that then pin down the height that fits. */
const REFINES = 6;
/** Heights show to a tenth of a grid unit. */
const TENTHS = 10;

/** The heights of a map lifted whole: all its lowest ground. */
export const LEVEL: HeightField = { width: 1, height: 1, data: new Uint8Array(1) };

/** A map with ground off the floor. */
export interface Ground {
  id: string;
  map: Transform;
  field: HeightField;
  /** How high its lowest ground is, and how much higher its highest, in world px. */
  base: number;
  peak: number;
  /** Whether it's drawn over the fog, so nothing hides it. */
  overFog: boolean;
}

/** The highest of `grounds` at `p`; 0, the floor, if there are none. */
function highestAt(grounds: readonly Ground[], p: Point): number {
  let highest = 0;
  for (const { map, field, base, peak } of grounds) {
    const share = heightAt({ field, map }, p);
    if (share !== null) highest = Math.max(highest, base + peak * share);
  }
  return highest;
}

/** What decides an element's height, besides where it is. */
type Standing = Pick<SceneElement, "elevation" | "type">;

/** What elevations need of the renderer; kept apart from RenderState, which holds them. */
interface RisingScene {
  readonly grid: Grid;
  readonly camera: Camera;
  readonly size: { width: number; height: number };
  readonly elements: readonly SceneElement[];
  readonly heightsShown: boolean;
  place: (element: SceneElement) => Transform;
  /** A map's heights as they're drawn now; null if it has none, or they haven't loaded. */
  heightsOf: (mapId: string) => HeightField | null;
  /** Whether a place is hidden from this device altogether, out of sight or under fog. */
  concealed: (p: Point) => boolean;
}

/**
 * How high everything on the scene is, in world px over its floor, and where
 * that makes it show. Seen from over the middle of the view, what's higher
 * leans further out (relief.ts), so what's on raised ground moves with it.
 * In the isometric view nothing leans: it's lifted straight up the screen by
 * its height instead.
 * Where things really are, for measuring, sight and light, never changes.
 */
export class Elevations {
  /** The maps with raised ground. */
  grounds: readonly Ground[] = [];
  /** How high the highest ground is. */
  tallest = 0;
  /** How much further out each px of height leans; 0 while everything's drawn flat. */
  slope = 0;
  /** How high each element is shown, on its way to where it should be. */
  private readonly heights = new Map<string, number>();
  private last = 0;

  private readonly state: RisingScene;

  constructor(state: RisingScene) {
    this.state = state;
  }

  /** Take in where everything is now. Whether anything's still rising or falling. */
  settle(now: number): boolean {
    const s = this.state;
    this.grounds = s.elements.flatMap((e) => (e.type === "map" ? this.groundOf(e) : []));
    this.tallest = Math.max(0, ...this.grounds.map((g) => g.base + g.peak));
    // Flat while heights are being worked on, so what's painted lands under the pointer.
    const flat = s.heightsShown || reducedMotion.matches;
    // An isometric view is as if from far away, so the lean goes as the view tilts.
    const near = Math.max(0, 1 - s.camera.tilt / ISOMETRIC);
    this.slope = flat ? 0 : slopeOf(this.tallest, s.camera.zoom) * near;
    const share = 1 - Math.exp(-Math.min(MAX_FRAME_MS, now - this.last) / RISE_MS);
    this.last = now;
    let moving = false;
    const kept = new Set<string>();
    for (const element of s.elements) {
      if (!hasElevation(element)) continue;
      kept.add(element.id);
      const target = this.targetOf(element, s.place(element));
      const height = this.heights.get(element.id) ?? target;
      const arrived = reducedMotion.matches || Math.abs(target - height) < NEAR;
      if (!arrived) moving = true;
      this.heights.set(element.id, arrived ? target : height + (target - height) * share);
    }
    for (const id of this.heights.keys()) if (!kept.has(id)) this.heights.delete(id);
    return moving;
  }

  /** How far up the screen each world px of height lifts what's drawn, in screen px: none from straight above. */
  get lift(): number {
    const { camera, heightsShown } = this.state;
    return heightsShown ? 0 : riseOf(camera.tilt) * camera.zoom;
  }

  /** The same, as how far that is across the floor, in world px. */
  get rise(): Point {
    return upScreen(this.state.camera, this.lift);
  }

  private groundOf(map: MapElement): Ground[] {
    const field = this.state.heightsOf(map.id);
    const base = this.toPx(map.elevation ?? 0);
    const peak = field ? this.toPx(peakOf(map, this.state.grid)) : 0;
    return base + peak > 0
      ? [
          {
            id: map.id,
            map: this.state.place(map),
            field: field ?? LEVEL,
            base,
            peak,
            overFog: map.layer === "aboveFog",
          },
        ]
      : [];
  }

  private toPx(distance: number): number {
    return (distance * this.state.grid.size) / this.state.grid.unit;
  }

  private toUnits(px: number): number {
    return Math.round((px * this.state.grid.unit * TENTHS) / this.state.grid.size) / TENTHS;
  }

  /** How high the ground is at `p`: the highest of the maps there. */
  groundAt(p: Point): number {
    return highestAt(this.grounds, p);
  }

  /** The same, of the ground that shows: what's hidden is looked past (unseenGround.ts). */
  private shownGroundAt(p: Point): number {
    const ground = this.groundAt(p);
    return ground > 0 && this.state.concealed(p)
      ? highestAt(
          this.grounds.filter((g) => g.overFog),
          p,
        )
      : ground;
  }

  /** How high something at `p` rests, left to itself. */
  private restAt(type: SceneElement["type"], p: Point, ground = this.groundAt(p)): number {
    if (type === "map") return 0;
    return ground + (type === "light" ? lampHeight(cellOf(this.state)) : 0);
  }

  /** How high something is at `p`, once it's got there. */
  private targetOf({ type, elevation }: Standing, p: Point, ground = this.groundAt(p)): number {
    if (!hasElevation({ type })) return 0;
    if (elevation === undefined) return this.restAt(type, p, ground);
    const own = this.toPx(elevation);
    if (type === "map") return own;
    return type === "light" ? lampStandsAt(ground, own, cellOf(this.state)) : standsAt(ground, own);
  }

  /** How high an element is shown now. */
  heightOf(element: SceneElement): number {
    return this.heights.get(element.id) ?? this.targetOf(element, this.state.place(element));
  }

  /** Whether an element is held off the ground beneath it, rather than standing on it. */
  aloft(element: SceneElement): boolean {
    const at = this.state.place(element);
    return this.targetOf(element, at) > this.groundAt(at);
  }

  /** How high an element is, in the grid's units, as the user reads it. */
  reading(element: SceneElement): number {
    return this.toUnits(this.targetOf(element, this.state.place(element)));
  }

  /** The elevation that puts an element at a height the user gives; none if that's where it rests. */
  elevationFor(element: SceneElement, height: number): number | undefined {
    const rest = this.toUnits(this.restAt(element.type, this.state.place(element)));
    // Under the ground is on it, but a lamp can stand lower than it would hang.
    const resting = element.type === "light" ? height === rest : height <= rest;
    return resting ? undefined : height;
  }

  /** The middle of the view, in the world: what everything leans out from. */
  middle(): Point {
    const { camera, size } = this.state;
    return toWorld(camera, { x: size.width / 2, y: size.height / 2 });
  }

  /** Where a place as high as `height` shows. */
  private leaned<T extends Point>(p: T, height: number): T {
    const lean = leanOf(height, this.slope);
    if (lean === 0 && height * this.lift === 0) return p;
    const middle = this.middle();
    const { rise } = this;
    return {
      ...p,
      x: leanOut(p.x, middle.x, lean) + height * rise.x,
      y: leanOut(p.y, middle.y, lean) + height * rise.y,
    };
  }

  /** The place as high as `height` that shows at `p`: the other way from `leaned`. */
  private traced<T extends Point>(p: T, height: number): T {
    const lean = leanOf(height, this.slope);
    if (lean === 0 && height * this.lift === 0) return p;
    const middle = this.middle();
    const { rise } = this;
    return {
      ...p,
      x: traceBack(p.x - height * rise.x, middle.x, lean),
      y: traceBack(p.y - height * rise.y, middle.y, lean),
    };
  }

  /** Where an element shows: where it is (`place`), leaned out and a little bigger by its height. */
  seen(element: SceneElement): Transform {
    const t = this.state.place(element);
    const height = this.heightOf(element);
    const at = this.leaned(t, height);
    if (at === t) return t;
    const lean = leanOf(height, this.slope);
    return { ...at, w: t.w * (1 + lean), h: t.h * (1 + lean) };
  }

  /** Where a place shows at the height `element` would have there. */
  seenAt(element: SceneElement, p: Point): Point {
    return this.leaned(p, this.targetOf(element, p));
  }

  /** Where the ground at `p` shows. */
  onGround(p: Point): Point {
    return this.leaned(p, this.groundAt(p));
  }

  /** Which of two tokens is drawn over the other, before how they're stacked: in a tilted view, the higher. */
  over(element: SceneElement): number {
    return this.lift === 0 ? 0 : this.heightOf(element);
  }

  /** Where a pointer at `p` is among things as high as `element`. */
  level(element: SceneElement, p: Point): Point {
    return this.traced(p, this.heightOf(element));
  }

  /** Where something has to be to show at `p`, looking from the top down for the first height that fits. */
  under<T extends Point>(element: Standing, p: T): T {
    if ((this.slope === 0 && this.lift === 0) || !hasElevation(element)) return p;
    const own = this.toPx(element.elevation ?? 0);
    const hang = element.type === "light" ? lampHeight(cellOf(this.state)) : 0;
    const top = Math.max(this.tallest + hang, own);
    if (top === 0) return p;
    const at = (height: number) => this.traced(p, height);
    const reaches = (height: number) => {
      const place = at(height);
      return this.targetOf(element, place, this.shownGroundAt(place)) >= height;
    };
    let step = 0;
    while (step < STEPS && !reaches(top * (1 - step / STEPS))) step++;
    let below = top * (1 - step / STEPS);
    if (step === 0) return at(below);
    let above = top * (1 - (step - 1) / STEPS);
    for (let i = 0; i < REFINES; i++) {
      const height = (above + below) / 2;
      if (reaches(height)) below = height;
      else above = height;
    }
    return at(below);
  }
}
