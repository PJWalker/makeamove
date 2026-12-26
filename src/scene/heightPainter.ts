import { knownHeights, storeHeights } from "../media/heights";
import type { HeightField } from "../media/heights";
import type { BlobReference } from "../media/images";
import { notify } from "../lib/notices";
import { hits } from "./geometry";
import { cellOr, DEFAULT_GRID } from "./grid";
import type { Point } from "./grid";
import { flatField, peakOf } from "./heightField";
import type SceneRenderer from "./renderer";
import type { SceneDoc as SceneDocument } from "./sceneDoc";
import type { MapElement, SceneElement } from "./types";

/** What painting heights sees of the controller. */
interface HeightContext {
  readonly renderer: SceneRenderer;
  readonly scene: SceneDocument;
  readonly allElements: () => readonly SceneElement[];
  readonly element: (id: string) => SceneElement | null;
}

/** A map's heights as painted here, while they're on their way into the scene. */
interface Painted {
  field: HeightField;
  /** How many changes to it are still being stored. */
  storing: number;
}

/** A change to a map's heights, and whatever else goes with it. */
interface HeightChange {
  id: string;
  field: HeightField;
  alongside: (() => void) | undefined;
}

/**
 * Changing maps' height maps. A change shows straight away; its image is
 * then stored and the map pointed at it, one undo step for each. Changes
 * made while an earlier one is still being stored build on it.
 */
export default class HeightPainter {
  private readonly c: HeightContext;
  private readonly painted = new Map<string, Painted>();
  private queue: Promise<void> = Promise.resolve();

  constructor(c: HeightContext) {
    this.c = c;
  }

  /** The topmost map at a world point, locked or not. */
  mapAt(p: Point): MapElement | null {
    const map = this.c
      .allElements()
      .findLast((element): element is MapElement => element.type === "map" && hits(element, p));
    return map ?? null;
  }

  /** A map's heights as they are now, flat if it has none; null while they're still loading. */
  fieldOf(map: MapElement): HeightField | null {
    const painted = this.painted.get(map.id);
    if (painted) return painted.field;
    return map.relief ? knownHeights(map.relief.hash) : flatField(map, this.cell);
  }

  get cell() {
    return cellOr(this.c.renderer.grid, DEFAULT_GRID.size);
  }

  /** Show a map with other heights for now; null to go back to its own. */
  show(id: string, field: HeightField | null) {
    this.c.renderer.showHeights(id, field ?? this.painted.get(id)?.field ?? null);
  }

  /** Give a map new heights, along with whatever else `alongside` does, as one undo step. */
  commit(id: string, field: HeightField, alongside?: () => void): Promise<void> {
    const entry = this.painted.get(id) ?? { field, storing: 0 };
    entry.field = field;
    entry.storing++;
    this.painted.set(id, entry);
    this.show(id, field);
    this.queue = this.queue.then(() => this.store({ id, field, alongside }, entry));
    return this.queue;
  }

  private async store({ id, field, alongside }: HeightChange, entry: Painted) {
    let relief: BlobReference | null = null;
    try {
      relief = await storeHeights(field);
    } catch (error) {
      console.error(`Couldn't store the height map of map ${id}`, error);
      notify({ text: "Couldn't save the heights you painted." });
    }
    const { scene, renderer } = this.c;
    scene.transact(() => {
      alongside?.();
      const map = this.c.element(id);
      if (relief && map?.type === "map")
        scene.update([[id, { relief, peak: peakOf(map, renderer.grid) }]]);
    });
    if (--entry.storing > 0) return;
    this.painted.delete(id);
    this.show(id, null);
  }
}
