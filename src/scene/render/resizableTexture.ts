import { CanvasTexture, DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from "three";
import type { HeightField } from "../../media/heights";
import { heightTexels } from "./heightTexels";

/**
 * A canvas as a three.js texture, whose canvas can change size.
 *
 * three.js keeps the GPU storage it made for a texture's first upload. A
 * smaller canvas would be written into one corner of it, over what was there
 * before, and a bigger one refused. So whenever a new picture is marked for
 * upload at a new size, the texture frees its storage, and the upload makes it
 * afresh. Lint keeps three's own textures out of the rest of the app, so
 * nothing that draws has to remember this.
 */
export default class ResizableTexture extends CanvasTexture {
  /** The canvas's size when last marked for upload; unset while three's constructor runs. */
  private uploaded: { width: number; height: number } | undefined;

  // eslint-disable-next-line accessor-pairs -- three.js's own needsUpdate can only be set
  override set needsUpdate(value: boolean) {
    if (value) {
      const { width, height } = this.image;
      if (width !== this.uploaded?.width || height !== this.uploaded.height) this.dispose();
      this.uploaded = { width, height };
    }
    super.needsUpdate = value;
  }
}

/** A height map as a texture (heightTexels.ts). Its size never changes: other heights get another. */
export function heightTexture(field: HeightField): DataTexture {
  const { width, height } = field;
  const texture = new DataTexture(heightTexels(field), width, height, RGBAFormat, UnsignedByteType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
