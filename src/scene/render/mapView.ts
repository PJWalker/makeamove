import { Graphics, Sprite } from "pixi.js";
import type { Container } from "pixi.js";
import { decodeImage } from "../../media/images";
import type { PeerBlobs } from "../../media/images";
import { toWorld } from "../camera";
import type { Camera } from "../camera";
import type { MapElement, Transform } from "../types";
import ReliefView from "./reliefView";
import type { View } from "./view";
import { SdfText } from "./sdfText";
import { cabin } from "./style";
import { textureFor } from "./textures";
import { TiledMap } from "./tiledMap";
import type { MapViewport } from "./tiledMap";

/** Screen px round the view to load tiles for too, so a pan finds them ready. */
const PREFETCH = 256;

/**
 * The part of a map's image on screen (with PREFETCH round it), in image
 * px, and how many image px each device px shows. The map is drawn
 * `t.w` × `t.h` about its centre, turned by `t.rot`.
 */
export function mapViewport(
  t: Transform,
  image: { width: number; height: number },
  camera: Camera,
  screen: { width: number; height: number },
  resolution: number,
): MapViewport {
  const cos = Math.cos(t.rot);
  const sin = Math.sin(t.rot);
  const kx = image.width / t.w;
  const ky = image.height / t.h;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const sx of [-PREFETCH, screen.width + PREFETCH])
    for (const sy of [-PREFETCH, screen.height + PREFETCH]) {
      const p = toWorld(camera, { x: sx, y: sy });
      const dx = p.x - t.x;
      const dy = p.y - t.y;
      const x = (dx * cos + dy * sin + t.w / 2) * kx;
      const y = (-dx * sin + dy * cos + t.h / 2) * ky;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  return { x0, y0, x1, y1, downsample: Math.min(kx, ky) / (camera.zoom * resolution) };
}

/**
 * A map: a faint placeholder until its image loads, a note if this device
 * lacks it, and then the image: a big one in tiles at the detail the zoom
 * needs, any other whole.
 */
export function buildMapView(
  element: MapElement,
  root: Container,
  key: string,
  invalidate: () => void,
  peers: PeerBlobs | null,
): View {
  const placeholder = new Graphics()
    .rect(-0.5, -0.5, 1, 1)
    .fill({ color: 0xff_ff_ff, alpha: 0.06 });
  root.addChild(placeholder);
  let missing: SdfText | null = null;
  let size: Transform = element;
  const showMissing = () => {
    if (missing || root.destroyed) return;
    placeholder.clear().rect(-0.5, -0.5, 1, 1).fill({ color: 0xff_ff_ff, alpha: 0.12 });
    missing = new SdfText({
      text: "Image not on this device",
      font: cabin(400),
      size: 28,
      fill: 0xff_ff_ff,
      anchor: 0.5,
    });
    missing.alpha = 0.7;
    missing.scale.set(Math.min(size.w, size.h) / 900);
    root.addChild(missing);
  };
  const { image } = element;

  // A big map: drawn from its tiles, at the detail the zoom needs.
  let tiled: TiledMap | null = null;
  if (image.tiles) {
    tiled = new TiledMap(
      { width: image.width, height: image.height, levels: image.tiles.levels },
      (hash) => decodeImage(hash, peers),
      () => {
        if (tiled?.unavailable) showMissing();
        else placeholder.visible = false;
        invalidate();
      },
    );
    root.addChild(tiled.view);
    root.once("destroyed", () => tiled?.destroy());
  }

  // Any other: the image whole.
  let sprite: Sprite | null = null;
  if (!tiled)
    void textureFor(image.hash, peers).then((texture) => {
      if (root.destroyed) return;
      if (texture) {
        sprite = new Sprite({ texture, anchor: 0.5 });
        sprite.setSize(size.w, size.h);
        root.addChild(sprite);
        placeholder.visible = false;
      } else showMissing();
      invalidate();
    });

  const relief = new ReliefView(element.id, root, { peers, invalidate });
  const fit = () => {
    sprite?.setSize(size.w, size.h);
    if (!tiled) return;
    tiled.view.position.set(-size.w / 2, -size.h / 2);
    tiled.view.scale.set(size.w / tiled.width, size.h / tiled.height);
  };
  fit();
  return {
    root,
    key,
    apply: (t) => {
      size = t;
      root.position.set(t.x, t.y);
      root.rotation = t.rot;
      placeholder.scale.set(t.w, t.h);
      fit();
      missing?.scale.set(Math.min(t.w, t.h) / 900);
    },
    relief,
    track: (state, resolution) => {
      if (!root.visible) return;
      // With the view tilted, high ground shows from under the bottom of the screen.
      const { tallest, lift } = state.elevations;
      const { width, height } = state.size;
      const screen = { width, height: height + tallest * lift };
      if (tiled) tiled.show(mapViewport(size, tiled, state.camera, screen, resolution));
      relief.track(size, state, resolution);
    },
  };
}
