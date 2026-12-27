import { AlphaFilter } from "pixi.js";
import type { Container } from "pixi.js";
import type { HeightField } from "../../media/heights";
import { leanOf } from "../relief";
import type { Ground } from "./elevations";
import { ReliefFilter } from "./reliefFilter";
import type { ReliefPlace } from "./reliefFilter";
import { onMap } from "./reliefView";
import type { RenderState } from "./state";

/** Where ground is on screen, for moving what covers it, which is drawn as if it were all on the floor. */
function coverPlace(ground: Ground, s: RenderState, resolution: number): ReliefPlace {
  const { map, field, base, peak } = ground;
  const top = base + peak;
  return {
    ...onMap(map, s.camera),
    middle: { x: s.size.width / 2, y: s.size.height / 2 },
    lean: leanOf(top, s.elevations.slope),
    lift: top * s.elevations.lift,
    lowest: base / top,
    peak: top * s.camera.zoom,
    sample: (map.w / field.width) * s.camera.zoom,
    resolution,
    tinted: false,
    shaded: false,
  };
}

/**
 * Lays a cover (sight, or fog) over raised ground as it shows, so tilting the
 * view never uncovers high ground the cover's meant to hide. The cover is
 * rendered apart from what it covers, so erasing only cuts the cover.
 */
export default class ReliefCover {
  private readonly alone = new AlphaFilter();
  private readonly over: { field: HeightField; filter: ReliefFilter }[] = [];

  private readonly root: Container;

  constructor(root: Container) {
    this.root = root;
    root.filters = [this.alone];
    root.once("destroyed", () => {
      this.fit([], null);
    });
  }

  follow(s: RenderState, resolution: number) {
    if (!this.root.visible) {
      // Hold on to nothing that may be freed while it's not drawn.
      this.fit([], null);
      return;
    }
    const { grounds, slope, lift } = s.elevations;
    const raised = slope === 0 && lift === 0 ? [] : grounds;
    const changed = this.fit(raised, s);
    for (const [i, ground] of raised.entries())
      this.over[i]!.filter.follow(coverPlace(ground, s, resolution), s.unseenGround.of(ground.id));
    if (changed) this.root.filters = [this.alone, ...this.over.map((o) => o.filter)];
  }

  /** Have a filter for each ground's heights; whether any had to change. */
  private fit(raised: readonly Ground[], s: RenderState | null): boolean {
    const same =
      raised.length === this.over.length &&
      raised.every((ground, i) => ground.field === this.over[i]!.field);
    if (same) return false;
    if (!this.root.destroyed) this.root.filters = [this.alone];
    for (const { filter } of this.over) filter.free();
    this.over.length = 0;
    if (s)
      for (const { field } of raised) this.over.push({ field, filter: new ReliefFilter(field, s) });
    return true;
  }
}
