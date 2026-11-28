import { ImageSource, Texture } from "pixi.js";
import { tokenIconUrl } from "../../ui/entryIcons";
import { forgetBitmaps, loadBitmap } from "../../media/images";
import type { PeerBlobs } from "../../media/images";

const textures = new Map<string, Promise<Texture | null>>();

/** Free every texture; call when the last renderer goes away. */
export function releaseTextures() {
  for (const p of textures.values()) void p.then((t) => t?.destroy(true));
  textures.clear();
  forgetBitmaps();
}

/**
 * Texture px across an image drawn whole (a token's, say), at most. Maps
 * can be far bigger than a GPU takes in one texture; they're drawn in tiles
 * (tiledMap.ts) from the full image.
 */
const MAX_TEXTURE_SIZE = 2048;

/** An image shrunk to fit MAX_TEXTURE_SIZE, or itself if it already does. */
async function fitted(bitmap: ImageBitmap): Promise<ImageBitmap> {
  const scale = MAX_TEXTURE_SIZE / Math.max(bitmap.width, bitmap.height);
  if (scale >= 1) return bitmap;
  return createImageBitmap(bitmap, {
    resizeWidth: Math.max(1, Math.round(bitmap.width * scale)),
    resizeHeight: Math.max(1, Math.round(bitmap.height * scale)),
    resizeQuality: "high",
  });
}

/** An image's texture, loaded once and shared; null if it isn't on this device yet. */
export function textureFor(hash: string, peers: PeerBlobs | null): Promise<Texture | null> {
  let p = textures.get(hash);
  if (!p) {
    p = loadBitmap(hash, peers).then(async (bitmap) =>
      bitmap
        ? new Texture({
            source: new ImageSource({
              resource: await fitted(bitmap),
              autoGenerateMipmaps: true,
            }),
          })
        : null,
    );
    textures.set(hash, p);
    // A miss isn't final; a peer may supply it later.
    void p.then((t) => t || textures.get(hash) !== p || textures.delete(hash));
  }
  return p;
}

/** A library icon's texture for a token, loaded once and shared; null if it can't load. */
export function iconTextureFor(name: string): Promise<Texture | null> {
  const url = tokenIconUrl(name);
  let p = textures.get(url);
  if (!p) {
    const image = new Image();
    image.src = url;
    p = image.decode().then(
      () =>
        new Texture({
          source: new ImageSource({ resource: image, autoGenerateMipmaps: true }),
        }),
      (error: unknown) => {
        console.error(`Couldn't load token icon ${name}`, error);
        return null;
      },
    );
    textures.set(url, p);
  }
  return p;
}
