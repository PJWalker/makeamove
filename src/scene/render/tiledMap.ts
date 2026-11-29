import { Container, ImageSource, Rectangle, Sprite, Texture } from "pixi.js";
import type { TileSet } from "../../media/images";
import {
  levelFor,
  levelGrid,
  parentTile,
  pow2,
  TILE_SIZE,
  tileCut,
  tilesMeeting,
} from "../../media/tiles";
import type { Span } from "../../media/tiles";

/** GPU memory for one map's tiles, beyond which the least recently shown go. */
const BUDGET_BYTES = 192 * 2 ** 20;
/** Tiles loaded at once. */
const CONCURRENT_LOADS = 4;

/** A tiled image: its full size and its tiles (see tiles.ts). */
export interface TiledImage extends TileSet {
  width: number;
  height: number;
}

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
  /** Not on this device, nor to be had from a peer when last asked; the view is rebuilt when peers arrive. */
  missing: boolean;
  lastShown: number;
}

const tileKey = (level: number, col: number, row: number) => [level, col, row].join(":");

/** Where `inner` sits within `outer`, in texture px at `k` texture px per image px. */
const frameWithin = (inner: Span, outer: Span, k: number) => ({
  at: (inner.start - outer.start) * k,
  length: inner.length * k,
});

/**
 * A map image drawn from its pyramid of tiles (see tiles.ts), in image px:
 * only the tiles in view are decoded and on the GPU, at the level the zoom
 * needs, so a big map keeps its full detail close up and costs no more than
 * a small one zoomed out. Until a tile arrives, the nearest coarser tile
 * already loaded stands in for it; the top level's single tile is always loaded.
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

  /**
   * `load` decodes a tile by its hash (null if this device can't get it
   * yet); `onTile` is told once one has arrived, or turned out missing.
   */
  constructor(
    private readonly image: TiledImage,
    private readonly load: (hash: string) => Promise<ImageBitmap | null>,
    private readonly onTile: () => void,
  ) {
    this.view.sortableChildren = true;
    this.top = image.levels.length - 1;
    this.request(this.tile(this.top, 0, 0));
  }

  get width() {
    return this.image.width;
  }

  get height() {
    return this.image.height;
  }

  /** Whether even the top tile can't be had: the image isn't on this device or a peer's yet. */
  get unavailable() {
    return this.tile(this.top, 0, 0).missing;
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
      tile = {
        level,
        col,
        row,
        sprite: null,
        bytes: 0,
        loading: false,
        missing: false,
        lastShown: 0,
      };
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
    if (tile.sprite || tile.loading || tile.missing) return;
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
      void this.arrive(tile);
    }
  }

  private async arrive(tile: Tile) {
    let sprite: Sprite | null = null;
    try {
      sprite = await this.fetch(tile);
    } catch (error) {
      console.error(`Couldn't load map tile ${tileKey(tile.level, tile.col, tile.row)}`, error);
    }
    this.loads--;
    tile.loading = false;
    tile.missing = !sprite;
    if (!sprite) {
      this.pump();
      this.onTile();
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

  /** A tile's sprite, placed in image px over the part of the image it shows; null if it can't be had yet. */
  private async fetch(tile: Tile): Promise<Sprite | null> {
    const { cols } = levelGrid(this.width, this.height, tile.level);
    const hash = this.image.levels[tile.level]?.[tile.row * cols + tile.col];
    const bitmap = hash ? await this.load(hash) : null;
    if (!bitmap) return null;
    if (this.destroyed) {
      bitmap.close();
      return null;
    }
    const { x, y, cutX, cutY } = tileCut(this.image, tile);
    const source = new ImageSource({ resource: bitmap, autoGenerateMipmaps: true });
    // Texture px per image px, exactly: the last tile's size needn't divide by the level's scale.
    const fx = frameWithin(x, cutX, bitmap.width / cutX.length);
    const fy = frameWithin(y, cutY, bitmap.height / cutY.length);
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
