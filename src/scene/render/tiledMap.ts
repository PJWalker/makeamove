import { Container, ImageSource, Rectangle, Sprite, Texture } from "pixi.js";
import {
  levelFor,
  parentTile,
  pow2,
  TILE_SIZE,
  tileSpan,
  tilesMeeting,
  topLevel,
  withGutter,
} from "../mapTiles";
import type { Span } from "../mapTiles";

/** Image px of neighbouring tile kept round each tile's texture, at its level, so filtering leaves no seams. */
const GUTTER = 2;
/** GPU memory for one map's tiles, beyond which the least recently shown go. */
const BUDGET_BYTES = 192 * 2 ** 20;
/** Tiles cut from the image at once. */
const CONCURRENT_LOADS = 4;

/** The part of the image in view, in image px, and how many image px each device px shows. */
export interface MapViewport {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  downsample: number;
}

interface Tile {
  readonly level: number;
  readonly col: number;
  readonly row: number;
  sprite: Sprite | null;
  bytes: number;
  loading: boolean;
  lastShown: number;
}

const tileKey = (level: number, col: number, row: number) => [level, col, row].join(":");

/** Where `inner` sits within `outer`, in texture px at `k` texture px per image px. */
const frameWithin = (inner: Span, outer: Span, k: number) => ({
  at: (inner.start - outer.start) * k,
  length: inner.length * k,
});

/**
 * A map image drawn as a pyramid of tiles (see mapTiles.ts), in image px:
 * only the tiles in view are on the GPU, at the level the zoom needs, so a
 * big map keeps its full detail close up and costs no more than a small one
 * zoomed out. Until a tile arrives, the nearest coarser tile already loaded
 * stands in for it; the top level's single tile is always loaded.
 */
export class TiledMap {
  readonly view = new Container();
  private readonly tiles = new Map<string, Tile>();
  private readonly top: number;
  private readonly queue: Tile[] = [];
  private loads = 0;
  private bytes = 0;
  private shownAt = 0;
  private destroyed = false;
  private viewport: MapViewport | null = null;

  /** `onTile` asks for a redraw once a tile has arrived. */
  constructor(
    private readonly image: ImageBitmap,
    private readonly onTile: () => void,
  ) {
    this.view.sortableChildren = true;
    this.top = topLevel(Math.max(image.width, image.height), TILE_SIZE);
    this.request(this.tile(this.top, 0, 0));
  }

  get width() {
    return this.image.width;
  }

  get height() {
    return this.image.height;
  }

  /** Whether any tile in view is still on its way. */
  get loading() {
    return this.loads > 0 || this.queue.length > 0;
  }

  /** Show the tiles `viewport` needs, fetching any not loaded yet. */
  show(viewport: MapViewport) {
    this.viewport = viewport;
    const shown = ++this.shownAt;
    const { level, cols, rows } = this.inView(viewport);
    const visible = new Set<Tile>();
    for (let row = rows.first; row < rows.end; row++)
      for (let col = cols.first; col < cols.end; col++) {
        const tile = this.tile(level, col, row);
        this.request(tile);
        visible.add(this.standIn(tile));
      }
    for (const tile of this.tiles.values()) {
      const on = visible.has(tile);
      if (on) tile.lastShown = shown;
      if (tile.sprite) tile.sprite.visible = on;
    }
    this.evict(visible);
    this.pump();
  }

  destroy() {
    this.destroyed = true;
    this.queue.length = 0;
    for (const tile of this.tiles.values())
      tile.sprite?.destroy({ texture: true, textureSource: true });
    this.tiles.clear();
    this.view.destroy({ children: true });
  }

  private tile(level: number, col: number, row: number): Tile {
    const key = tileKey(level, col, row);
    let tile = this.tiles.get(key);
    if (!tile) {
      tile = { level, col, row, sprite: null, bytes: 0, loading: false, lastShown: 0 };
      this.tiles.set(key, tile);
    }
    return tile;
  }

  /** The tile itself once loaded, or else its nearest loaded ancestor (the top tile at worst). */
  private standIn(tile: Tile): Tile {
    let { level, col, row } = tile;
    let found = tile;
    while (!found.sprite && level < this.top) {
      level++;
      col = parentTile(col);
      row = parentTile(row);
      found = this.tiles.get(tileKey(level, col, row)) ?? found;
    }
    return found.sprite ? found : this.tile(this.top, 0, 0);
  }

  private request(tile: Tile) {
    if (tile.sprite || tile.loading) return;
    tile.loading = true;
    this.queue.push(tile);
  }

  /** Whether a queued tile is still worth cutting: in view at the current level, or the top tile. */
  private wanted(tile: Tile): boolean {
    if (tile.level === this.top) return true;
    if (!this.viewport) return false;
    const { level, cols, rows } = this.inView(this.viewport);
    return (
      tile.level === level &&
      cols.first <= tile.col &&
      tile.col < cols.end &&
      rows.first <= tile.row &&
      tile.row < rows.end
    );
  }

  /** The level a viewport needs, and its tiles there that are in view. */
  private inView(v: MapViewport) {
    const level = levelFor(Math.max(1, Math.floor(v.downsample)), this.top);
    const span = TILE_SIZE * pow2(level);
    return {
      level,
      cols: tilesMeeting(Math.floor(v.x0), Math.ceil(v.x1), this.width, span),
      rows: tilesMeeting(Math.floor(v.y0), Math.ceil(v.y1), this.height, span),
    };
  }

  private pump() {
    while (this.loads < CONCURRENT_LOADS && this.queue.length > 0) {
      const tile = this.queue.shift()!;
      if (!this.wanted(tile)) {
        tile.loading = false;
        continue;
      }
      this.loads++;
      void this.load(tile);
    }
  }

  private async load(tile: Tile) {
    let sprite: Sprite | null = null;
    try {
      sprite = await this.cut(tile);
    } catch (error) {
      console.error(`Couldn't cut map tile ${tileKey(tile.level, tile.col, tile.row)}`, error);
    }
    this.loads--;
    tile.loading = false;
    if (!sprite) {
      this.pump();
      return;
    }
    if (this.destroyed) {
      sprite.destroy({ texture: true, textureSource: true });
      return;
    }
    tile.sprite = sprite;
    tile.bytes = sprite.texture.source.pixelWidth * sprite.texture.source.pixelHeight * 4 * (4 / 3);
    this.bytes += tile.bytes;
    this.view.addChild(sprite);
    if (this.viewport) this.show(this.viewport);
    this.onTile();
  }

  /** Cut a tile's texture from the image, scaled down to its level, with a gutter round it. */
  private async cut(tile: Tile): Promise<Sprite> {
    const scale = pow2(tile.level);
    const span = TILE_SIZE * scale;
    const x = tileSpan(tile.col, this.width, span);
    const y = tileSpan(tile.row, this.height, span);
    const gx = withGutter(x, this.width, GUTTER * scale);
    const gy = withGutter(y, this.height, GUTTER * scale);
    const bitmap = await createImageBitmap(this.image, gx.start, gy.start, gx.length, gy.length, {
      resizeWidth: Math.ceil(gx.length / scale),
      resizeHeight: Math.ceil(gy.length / scale),
      resizeQuality: "high",
    });
    const source = new ImageSource({ resource: bitmap, autoGenerateMipmaps: true });
    // Texture px per image px, exactly: the last tile's size needn't divide by the scale.
    const kx = bitmap.width / gx.length;
    const ky = bitmap.height / gy.length;
    const fx = frameWithin(x, gx, kx);
    const fy = frameWithin(y, gy, ky);
    const texture = new Texture({
      source,
      frame: new Rectangle(fx.at, fy.at, fx.length, fy.length),
    });
    const sprite = new Sprite({ texture, roundPixels: false });
    sprite.position.set(x.start, y.start);
    sprite.setSize(x.length, y.length);
    // Finer tiles draw over the coarser ones standing in round them.
    sprite.zIndex = this.top - tile.level;
    return sprite;
  }

  /** Free the least recently shown tiles until within budget, keeping those in view. */
  private evict(visible: ReadonlySet<Tile>) {
    if (this.bytes <= BUDGET_BYTES) return;
    const spare = [...this.tiles.values()]
      .filter((t) => t.sprite && !visible.has(t) && t.level !== this.top)
      .sort((a, b) => a.lastShown - b.lastShown);
    for (const tile of spare) {
      if (this.bytes <= BUDGET_BYTES) break;
      tile.sprite!.destroy({ texture: true, textureSource: true });
      tile.sprite = null;
      this.bytes -= tile.bytes;
      tile.bytes = 0;
    }
  }
}
