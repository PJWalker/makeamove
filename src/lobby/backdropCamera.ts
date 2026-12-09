/* eslint-disable @typescript-eslint/no-magic-numbers, import/avoid-importing-barrel-files */
import { Camera3D, View3D } from "@pixi/3d";
import type { Matrix4 } from "@pixi/3d";
import { AlphaFilter, Container } from "pixi.js";
import type { Application } from "pixi.js";
import backdropGrade from "./backdropGrade";
import type { BackdropGrade } from "./backdropGrade";
import { linear } from "./diorama/kit";
import type { Vec3 } from "./diorama/kit";

/** The aspect ratio the scene is composed for, and how much of its width a narrower screen may crop. */
const ASPECT = 1.6;
const CROP = 0.72;
const CLIP = { near: 0.4, far: 180 };

/** One of two compositing slots, each holding a View3D and its own camera kept in sync. */
export interface Slot {
  layer: Container;
  filter: AlphaFilter;
  camera: FramedCamera;
  view: View3D;
  grade: BackdropGrade;
}

/** Creates a compositing slot with a framed camera, post-processing grade, and View3D. */
export function createSlot(app: Application, dark: string): Slot {
  const camera = new FramedCamera({ near: CLIP.near, far: CLIP.far });
  const grade = backdropGrade();
  grade.painterly.setDark(linear(dark));
  const view = new View3D({
    camera,
    autoResize: true,
    shadowQuality: "high",
    toneMapping: "none",
    background: dark,
    passes: grade.passes,
  });
  const layer = new Container();
  layer.visible = false;
  layer.addChild(view);
  app.stage.addChild(layer);
  return { layer, filter: new AlphaFilter({ alpha: 1 }), camera, view, grade };
}

/** Lets the browser paint before a scene is laid out, which takes a moment. */
export const breather = () =>
  // eslint-disable-next-line promise/avoid-new -- wrapping requestAnimationFrame + setTimeout
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      setTimeout(resolve, 0);
    });
  });

/**
 * A camera that frames the view so the party stays at the bottom: the bottom
 * edge stays put, and a narrow screen sees more of the sky above rather than
 * losing the party off the sides.
 */
export class FramedCamera extends Camera3D {
  /** How far below the middle the bottom edge is, as the tangent of the angle down to it. */
  below = Math.tan(Math.PI / 8);

  override computeProjection(aspect: number, out: Matrix4) {
    const { below } = this;
    const half = Math.max(below, (below * ASPECT * CROP) / aspect);
    this.fov = (2 * Math.atan(half) * 180) / Math.PI;
    super.computeProjection(aspect, out);
    // Shift the frame up, so its bottom edge is `below` down whatever its height.
    const { elements } = out;
    elements[9] = -(elements[11] ?? -1) * ((half - below) / half);
    return out;
  }
}

/** Software WebGL (no GPU, as in headless test browsers) draws the scene at ~1 fps and starves the page. */
export function softwareRendered(): boolean {
  const probe = document.createElement("canvas");
  const gl = probe.getContext("webgl2") ?? probe.getContext("webgl");
  if (!gl) return true;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return /swiftshader|llvmpipe|softpipe/i.test(name);
}

export const smootherstep = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * c * (c * (c * 6 - 15) + 10);
};

/** Projects a 3D world landmark into screen UV [0..1] for the FramedCamera projection. */
export function projectFeature(
  view: { eye: Vec3; target: Vec3; below: number; aspect: number },
  feature: Vec3,
): [number, number] {
  const { eye, target, below, aspect } = view;
  const fx = target[0] - eye[0];
  const fy = target[1] - eye[1];
  const fz = target[2] - eye[2];
  const fLen = Math.hypot(fx, fy, fz) || 1;
  const fwd: Vec3 = [fx / fLen, fy / fLen, fz / fLen];
  // right = normalize(cross(fwd, up=[0,1,0])) = (-fz, 0, fx)
  const rLen = Math.hypot(fwd[2], fwd[0]) || 1;
  const right: Vec3 = [-fwd[2] / rLen, 0, fwd[0] / rLen];
  // up = cross(right, fwd)
  const up: Vec3 = [
    right[1] * fwd[2] - right[2] * fwd[1],
    right[2] * fwd[0] - right[0] * fwd[2],
    right[0] * fwd[1] - right[1] * fwd[0],
  ];
  const vx = feature[0] - eye[0];
  const vy = feature[1] - eye[1];
  const vz = feature[2] - eye[2];
  const z = Math.max(0.5, vx * fwd[0] + vy * fwd[1] + vz * fwd[2]);
  const x = vx * right[0] + vy * right[1] + vz * right[2];
  const y = vx * up[0] + vy * up[1] + vz * up[2];
  const half = Math.max(below, (below * ASPECT * CROP) / Math.max(0.2, aspect));
  const ndcX = x / (z * half * Math.max(0.2, aspect));
  const ndcY = y / (z * half) - (half - below) / half;
  return [
    Math.min(0.95, Math.max(0.05, 0.5 + 0.5 * ndcX)),
    Math.min(0.92, Math.max(0.08, 0.5 - 0.5 * ndcY)),
  ];
}
