import { Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from "three";
import type { Application, Container } from "pixi.js";
import ResizableTexture from "./resizableTexture";

/** A Pixi drawing as a flat picture in the 3D scene. */
export interface Surface {
  canvas: HTMLCanvasElement;
  texture: ResizableTexture;
  mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
}

/** A new one, empty. */
export function surface(): Surface {
  const canvas = document.createElement("canvas");
  const texture = new ResizableTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.generateMipmaps = false;
  const mesh = new Mesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  return { canvas, texture, mesh };
}

export function paint(s: Surface, source: HTMLCanvasElement) {
  if (s.canvas.width !== source.width || s.canvas.height !== source.height) {
    s.canvas.width = source.width;
    s.canvas.height = source.height;
  }
  const context = s.canvas.getContext("2d");
  if (!context) throw new Error("The 3D scene's texture canvas is unavailable.");
  context.clearRect(0, 0, s.canvas.width, s.canvas.height);
  context.drawImage(source, 0, 0);
  s.texture.needsUpdate = true;
}

export function disposeSurface(s: Surface) {
  s.mesh.removeFromParent();
  s.mesh.geometry.dispose();
  s.mesh.material.dispose();
  s.texture.dispose();
}

/** Render one slice, restoring every visibility flag even on failure. */
export function raster(app: Application, roots: Container[], target: Surface) {
  const included = new Set(roots);
  const ancestors = new Set<Container>();
  for (const root of roots) {
    let { parent } = root;
    while (parent) {
      ancestors.add(parent);
      ({ parent } = parent);
    }
  }
  const saved = new Map<Container, boolean>();
  const isolate = (root: Container) => {
    if (included.has(root)) return;
    for (const child of root.children) {
      saved.set(child, child.visible);
      child.visible &&= included.has(child) || ancestors.has(child);
      if (child.visible) isolate(child);
    }
  };
  try {
    isolate(app.stage);
    app.render();
    paint(target, app.canvas);
  } finally {
    for (const [root, visible] of saved) root.visible = visible;
  }
}
