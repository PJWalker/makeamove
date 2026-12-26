import { Matrix, RenderTexture } from "pixi.js";
import type { Application, Container, Texture } from "pixi.js";
import type { Transform } from "../types";
import type { Ground } from "./elevations";
import { looksIn, sameLooks } from "./looks";
import type { Looks } from "./looks";

/** Px in a picture of what's hidden to each height sample, for a sharper edge than the heights have. */
const PER_SAMPLE = 2;
/** The most px along a picture's longer side, and the fewest. */
const MOST = 1024;
const LEAST = 64;
const HALF = 0.5;

/** What's hidden of one map: see-through where it can be seen, solid where it can't. */
export interface Unseen {
  texture: Texture;
  /** The same, for the 3D scene's lamps. */
  canvas: () => HTMLCanvasElement;
  /** Changes whenever the picture does. */
  version: number;
}

interface Picture extends Unseen {
  target: RenderTexture;
  /** What it was drawn of. */
  of: { cover: Looks | null; map: string };
}

/** From the world to a picture of all of `map`, `width` by `height` px. */
function ontoMap(map: Transform, width: number, height: number): Matrix {
  return new Matrix()
    .translate(-map.x, -map.y)
    .rotate(-map.rot)
    .scale(width / map.w, height / map.h)
    .translate(width * HALF, height * HALF);
}

/** How big a picture of `ground` is. */
function sizeOf({ field, map }: Ground): { width: number; height: number } {
  const longer = Math.max(map.w, map.h);
  const across = Math.min(MOST, Math.max(LEAST, Math.max(field.width, field.height) * PER_SAMPLE));
  const size = (side: number) => Math.max(1, Math.round((side / longer) * across));
  return { width: size(map.w), height: size(map.h) };
}

/**
 * Which raised ground is hidden from this device, out of sight or under fog.
 * Drawn standing, it would hide floor behind it that can be seen, and give
 * away that something tall's there. So whatever draws raised ground looks
 * past what's hidden here, as if it weren't there.
 */
export default class UnseenGround {
  private readonly pictures = new Map<string, Picture>();
  /** Pictures no longer needed, until nothing draws with them. */
  private spare: Picture[] = [];
  private versions = 0;

  /** What's hidden of a map; null if nothing is. */
  of(mapId: string): Unseen | null {
    return this.pictures.get(mapId) ?? null;
  }

  /** Picture what `cover` hides of each ground; null if it hides nothing. */
  draw(app: Application, grounds: readonly Ground[], cover: Container | null) {
    const hiding = cover ? grounds.filter((ground) => !ground.overFog) : [];
    const kept = new Set(hiding.map((ground) => ground.id));
    for (const id of this.pictures.keys()) if (!kept.has(id)) this.drop(id);
    if (!cover) return;
    const looks = looksIn(cover);
    for (const ground of hiding) {
      const { width, height } = sizeOf(ground);
      const old = this.pictures.get(ground.id)?.target;
      if (old && (old.width !== width || old.height !== height)) this.drop(ground.id);
      const picture = this.pictures.get(ground.id) ?? this.make(app, ground.id, { width, height });
      const { x, y, w, h, rot } = ground.map;
      const map = [x, y, w, h, rot].join(":");
      if (picture.of.map === map && sameLooks(picture.of.cover, looks)) continue;
      picture.of = { cover: looks, map };
      app.renderer.render({
        container: cover,
        target: picture.target,
        transform: ontoMap(ground.map, width, height),
        clear: true,
        clearColor: [0, 0, 0, 0],
      });
      picture.version = ++this.versions;
    }
  }

  private make(app: Application, id: string, size: { width: number; height: number }): Picture {
    const target = RenderTexture.create({ ...size, resolution: 1, scaleMode: "linear" });
    let drawn: { canvas: HTMLCanvasElement; version: number } | null = null;
    const picture: Picture = {
      target,
      texture: target,
      version: 0,
      of: { cover: null, map: "" },
      canvas: () => {
        if (drawn?.version !== picture.version) {
          const canvas = app.renderer.extract.canvas({ target, resolution: 1 });
          if (!(canvas instanceof HTMLCanvasElement))
            throw new Error("The picture of hidden ground is not a browser canvas.");
          drawn = { canvas, version: picture.version };
        }
        return drawn.canvas;
      },
    };
    this.pictures.set(id, picture);
    return picture;
  }

  private drop(id: string) {
    const picture = this.pictures.get(id);
    if (picture) this.spare.push(picture);
    this.pictures.delete(id);
  }

  /** Free what's no longer needed, once everything's drawn with what there is now. */
  sweep() {
    for (const { target } of this.spare) target.destroy(true);
    this.spare = [];
  }

  destroy() {
    for (const id of this.pictures.keys()) this.drop(id);
    this.sweep();
  }
}
