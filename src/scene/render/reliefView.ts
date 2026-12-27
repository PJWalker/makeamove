import type { Container } from "pixi.js";
import { knownHeights, loadHeights } from "../../media/heights";
import type { HeightField } from "../../media/heights";
import type { PeerBlobs } from "../../media/images";
import { toWorld, unturned, zoomDown } from "../camera";
import type { Camera } from "../camera";
import { floorTurn } from "../floor";
import type { Point } from "../grid";
import { peakOf } from "../heightField";
import { leanOf } from "../relief";
import type { MapElement, Transform } from "../types";
import { LEVEL } from "./elevations";
import { ReliefFilter } from "./reliefFilter";
import type { ReliefPlace } from "./reliefFilter";
import type { RenderState } from "./state";

const HALF = 0.5;

/** What a map's heights are drawn from. */
type Relief = Pick<MapElement, "elevation" | "peak" | "relief">;

/** From a place on screen (x, y, 1) to how far across a map drawn as `t` it is, 0 to 1, and how far down. */
export function onMap(t: Transform, camera: Camera): Pick<ReliefPlace, "across" | "down"> {
  const cos = Math.cos(t.rot);
  const sin = Math.sin(t.rot);
  // Across the floor, in the world, for each px across the screen and each px down it.
  const turn = floorTurn(camera);
  const right = unturned({ x: 1 / camera.zoom, y: 0 }, turn);
  const down = unturned({ x: 0, y: 1 / zoomDown(camera) }, turn);
  const start = toWorld(camera, { x: 0, y: 0 });
  // From the map's middle, back along its own two sides.
  const along = ({ x, y }: Point) => (cos * x + sin * y) / t.w;
  const below = ({ x, y }: Point) => (cos * y - sin * x) / t.h;
  const from = { x: start.x - t.x, y: start.y - t.y };
  return {
    across: [along(right), along(down), HALF + along(from)],
    down: [below(right), below(down), HALF + below(from)],
  };
}

/** Where a map drawn as `t`, its lowest ground `base` world px up, is on screen, for finding its heights from there. */
export function reliefPlace(
  { t, field, peak, base }: { t: Transform; field: { width: number }; peak: number; base: number },
  state: Pick<RenderState, "camera" | "grid" | "heightsShown" | "size"> & {
    elevations: { slope: number; lift: number };
  },
  resolution: number,
): ReliefPlace {
  const { camera, grid, size, heightsShown, elevations } = state;
  const { zoom } = camera;
  const tall = (peak * grid.size) / grid.unit;
  const lean = (height: number) => leanOf(height, elevations.slope);
  return {
    ...onMap(t, camera),
    // `t` has already leaned and lifted with the lowest ground, so this is the rest of the way.
    middle: { x: size.width / 2, y: size.height / 2 - base * elevations.lift },
    lean: (1 + lean(base + tall)) / (1 + lean(base)) - 1,
    lift: tall * elevations.lift,
    peak: tall * zoom,
    lowest: 0,
    sample: (t.w / field.width) * zoom,
    resolution,
    tinted: heightsShown,
    shaded: true,
  };
}

/** Where height maps come from, and what to call once one's here. */
interface Fetching {
  peers: PeerBlobs | null;
  invalidate: () => void;
}

/** A map's height map as it's drawn: fetched, or shown as it's painted, over the map in `root`. */
export default class ReliefView {
  private readonly id: string;
  private readonly root: Container;
  private readonly peers: PeerBlobs | null;
  private readonly invalidate: () => void;
  private map: Relief = {};
  private own: HeightField | null = null;
  private painting: HeightField | null = null;
  private filter: ReliefFilter | null = null;
  /** What the map is drawn through now: the filter, or nothing while it's flat. */
  private applied: ReliefFilter | null = null;
  /** The size the filter's heights are, and whether they've changed since they were last drawn. */
  private drawn: HeightField | null = null;
  private stale = false;

  constructor(id: string, root: Container, from: Fetching) {
    const { peers, invalidate } = from;
    this.id = id;
    this.root = root;
    this.peers = peers;
    this.invalidate = invalidate;
    root.once("destroyed", () => {
      this.filter?.free();
      this.filter = null;
    });
  }

  /** Follow the map's own height map. */
  set(map: Relief) {
    const { relief } = map;
    const changed = relief?.hash !== this.map.relief?.hash;
    this.map = map;
    if (!changed) return;
    this.own = relief ? knownHeights(relief.hash) : null;
    if (relief && !this.own) void this.load(relief);
  }

  private async load(relief: NonNullable<MapElement["relief"]>) {
    try {
      const field = await loadHeights(relief, this.peers);
      if (this.root.destroyed || this.map.relief?.hash !== relief.hash) return;
      this.own = field;
      this.invalidate();
    } catch (error) {
      console.error(`Couldn't read height map ${relief.hash}`, error);
    }
  }

  /** The heights it's drawn with, if they're here. */
  get field(): HeightField | null {
    return this.painting ?? this.own;
  }

  /** Show heights being painted instead of the map's own; null to stop. The same ones may come again, changed. */
  paint(field: HeightField | null) {
    this.painting = field;
    this.stale = true;
  }

  /** Draw the map, placed at `t`, with its heights as seen by the camera now. */
  track(t: Transform, state: RenderState, resolution: number) {
    const { field } = this;
    const peak = field ? peakOf(this.map, state.grid) : 0;
    const base = ((this.map.elevation ?? 0) * state.grid.size) / state.grid.unit;
    const unseen = state.unseenGround.of(this.id);
    // A map lifted whole leaves out what's hidden, for what's under it to show.
    const gone = unseen !== null && base > 0;
    const raised = field !== null && (peak > 0 || state.heightsShown);
    if (!raised && !gone) {
      this.apply(null);
      return;
    }
    const heights = field ?? LEVEL;
    const filter = this.filterFor(heights, state);
    filter.follow(reliefPlace({ t, field: heights, peak, base }, state, resolution), unseen, gone);
    this.apply(filter);
  }

  private apply(filter: ReliefFilter | null) {
    if (filter === this.applied) return;
    this.applied = filter;
    this.root.filters = filter;
  }

  private filterFor(field: HeightField, state: RenderState): ReliefFilter {
    const { drawn } = this;
    if (this.filter && drawn?.width === field.width && drawn.height === field.height) {
      if (this.stale || drawn !== field) this.filter.repaint(field);
    } else {
      this.apply(null);
      this.filter?.free();
      this.filter = new ReliefFilter(field, state);
    }
    this.drawn = field;
    this.stale = false;
    return this.filter;
  }
}
