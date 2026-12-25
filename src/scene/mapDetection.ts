import { store } from "../lib/store";
import type { Greyscale } from "../media/greyscale";
import type { HeightField } from "../media/heights";
import { greyscaleOf, loadBlob } from "../media/images";
import { findHeights } from "./detectHeights";
import type { Raised } from "./detectHeights";
import {
  DEFAULT_DETECT,
  MAX_SAMPLES,
  SAMPLES_PER_CELL,
  outlinePaths,
  wallsAlong,
  wallsNotIn,
} from "./detectWalls";
import type { DetectSettings } from "./detectWalls";
import type { ToolContext } from "./gestures/types";
import { heightSampling } from "./heightField";
import type { MapElement, Transform } from "./types";
import { wallEnds } from "./vision";

/** What's looked for on a map. */
export type DetectTarget = "height" | "walls";

/** What was found on a map. */
export interface Found {
  walls: Transform[];
  heights: HeightField;
  /** Which shades stand up from the floor: as chosen, or as guessed. */
  raised: Raised;
}

/** Walls and heights being found on a map: how detection is tuned, and what it found (nothing yet while the image loads). */
export interface MapDetection {
  mapId: string;
  settings: DetectSettings;
  /** Which shades the GM said stand up from the floor; null to guess. */
  raised: Raised | null;
  /** What to add of what's found. */
  wanted: readonly DetectTarget[];
  found: Found | null;
  /** Whether the map's image couldn't be had. */
  missing: boolean;
}

const PREVIEW = { colour: "#ffd27a", width: 3 };

/**
 * Finding the walls and heights on a map (see detectWalls.ts and
 * detectHeights.ts), for the GM to tune and then add as one undo step.
 * Until then they're only shown, as a proposal.
 */
export class MapDetector {
  readonly state = store<MapDetection | null>(null);
  private readonly c: ToolContext;
  /** The image as last sampled, by how many samples it was cut into. */
  private sampled: { hash: string; bySide: Map<number, Greyscale> } | null = null;
  /** The map's place when it was last looked over. */
  private placed: Transform | null = null;
  /** Counts refreshes, so one overtaken by a later one (or by stopping) drops its result. */
  private run = 0;

  constructor(c: ToolContext) {
    this.c = c;
  }

  /** Start finding walls and heights on map `id`. */
  async start(id: string) {
    this.stop();
    this.state.value = {
      mapId: id,
      settings: DEFAULT_DETECT,
      raised: null,
      wanted: ["walls", "height"],
      found: null,
      missing: false,
    };
    this.show();
    await this.refresh();
  }

  /** Tune detection; what's found follows straight away. */
  async tune(patch: Partial<DetectSettings>) {
    const state = this.state.value;
    if (!state) return;
    this.state.value = { ...state, settings: { ...state.settings, ...patch } };
    await this.refresh();
  }

  /** Say which shades stand up from the floor. */
  async raise(raised: Raised) {
    const state = this.state.value;
    if (!state) return;
    this.state.value = { ...state, raised };
    await this.refresh();
  }

  /** Choose what to add of what's found. */
  want(wanted: readonly DetectTarget[]) {
    const state = this.state.value;
    if (!state) return;
    this.state.value = { ...state, wanted };
    this.show();
  }

  /** Look again if the map has moved or been resized since. */
  async follow() {
    const state = this.state.value;
    if (!state) return;
    const map = this.c.element(state.mapId);
    const was = this.placed;
    if (map && was && (["x", "y", "w", "h", "rot"] as const).every((k) => map[k] === was[k]))
      return;
    await this.refresh();
  }

  /** Look again, as the map, grid and settings are now. */
  async refresh() {
    const run = ++this.run;
    const state = this.state.value;
    const map = state && this.c.element(state.mapId);
    if (map?.type !== "map") {
      this.stop();
      return;
    }
    this.placed = { x: map.x, y: map.y, w: map.w, h: map.h, rot: map.rot };
    const { cell } = this.c.heights;
    const samples = await Promise.all([
      this.sample(map, Math.max(cell / SAMPLES_PER_CELL, Math.max(map.w, map.h) / MAX_SAMPLES)),
      this.sample(map, heightSampling(map, cell)),
    ]);
    // Overtaken while the image loaded.
    const now = this.state.value;
    if (run !== this.run || !now) return;
    const [coarse, fine] = samples;
    this.state.value = {
      ...now,
      found: coarse && fine ? this.look(map, now, { coarse, fine }) : null,
      missing: !coarse || !fine,
    };
    this.show();
  }

  /** What the samples of a map show: its walls from the coarse ones, its heights from the fine ones. */
  private look(
    map: MapElement,
    { settings, raised }: MapDetection,
    { coarse, fine }: Record<"coarse" | "fine", Greyscale>,
  ): Found {
    const { grid } = this.c.renderer;
    // The samples as read, which may be a little coarser than asked for.
    const perCell = (shades: Greyscale) => (this.c.heights.cell * shades.width) / map.w;
    const paths = outlinePaths(coarse, settings, perCell(coarse));
    const frame = { frame: map, width: coarse.width, height: coarse.height };
    const heights = findHeights(fine, settings, {
      samplesPerCell: perCell(fine),
      chosen: raised,
    });
    return {
      walls: wallsAlong(paths, frame, { grid, existing: this.existing() }),
      heights: heights.field,
      raised: heights.raised,
    };
  }

  private existing() {
    return this.c.allElements().filter((element) => element.type === "wall");
  }

  /** Add what's found and wanted to the scene, as one undo step, and finish. */
  commit() {
    const state = this.state.value;
    if (!state?.found) return;
    const { mapId, found, wanted } = state;
    const addWalls = () => {
      if (!wanted.includes("walls")) return;
      // Walls someone has added since they were found go in only once.
      const walls = wallsNotIn(found.walls, this.existing());
      if (walls.length > 0)
        this.c.scene.add(
          ...walls.map((t) => ({ type: "wall" as const, layer: "over" as const, ...t })),
        );
    };
    this.stop();
    if (wanted.includes("height")) void this.c.heights.commit(mapId, found.heights, addWalls);
    else addWalls();
  }

  stop() {
    const state = this.state.value;
    if (!state) return;
    this.run++;
    this.state.value = null;
    this.placed = null;
    this.c.heights.show(state.mapId, null);
    this.show();
  }

  /** What's found and wanted, drawn on the map. */
  private show() {
    const state = this.state.value;
    const { renderer } = this.c;
    const walls = state?.wanted.includes("walls") ? state.found?.walls : null;
    renderer.proposal = walls
      ? { kind: "walls", walls: walls.map((t) => wallEnds(t)), layer: "over", ...PREVIEW }
      : null;
    if (state)
      this.c.heights.show(
        state.mapId,
        state.wanted.includes("height") ? (state.found?.heights ?? null) : null,
      );
    renderer.invalidate("overlay", "presence");
  }

  /**
   * The map's image cut into samples about `perSample` world px apart, but
   * no finer than the image itself. Read in the image worker.
   */
  private async sample(map: MapElement, perSample: number): Promise<Greyscale | null> {
    const { image } = map;
    const spacing = Math.max(perSample, map.w / image.width);
    const maxSide = Math.max(1, Math.round(Math.max(map.w, map.h) / spacing));
    if (this.sampled?.hash !== image.hash) this.sampled = { hash: image.hash, bySide: new Map() };
    const { bySide } = this.sampled;
    const known = bySide.get(maxSide);
    if (known) return known;
    const blob = await loadBlob(image.hash, this.c.renderer.peers);
    if (!blob) return null;
    const shades = await greyscaleOf(blob, maxSide);
    bySide.set(maxSide, shades);
    return shades;
  }
}
