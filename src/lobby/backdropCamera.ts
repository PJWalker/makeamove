/* eslint-disable @typescript-eslint/no-magic-numbers, import/avoid-importing-barrel-files */
import { Camera3D, View3D } from "@pixi/3d";
import type { Matrix4 } from "@pixi/3d";
import { Container } from "pixi.js";
import type { Application } from "pixi.js";
import backdropGrade from "./backdropGrade";
import type { BackdropGrade } from "./backdropGrade";
import { linear } from "./diorama/kit";
import type { Vec3 } from "./diorama/kit";
import { cross, unit } from "./diorama/solid";
import { dot, sub } from "./diorama/vec";

/** The aspect ratio the scene is composed for, and how much of its width a narrower screen may crop. */
const ASPECT = 1.6;
const CROP = 0.72;
const CLIP = { near: 0.4, far: 180 };

/** Holds the View3D, its camera, and its post-processing grade. */
export interface Slot {
  layer: Container;
  camera: FramedCamera;
  view: View3D;
  grade: BackdropGrade;
}

/** Creates the backdrop View3D slot with a framed camera and post-processing grade. */
export function createSlot(app: Application, dark: string): Slot {
  const camera = new FramedCamera({ near: CLIP.near, far: CLIP.far });
  const grade = backdropGrade();
  const darkLinear = linear(dark);
  grade.exposure.setDark(darkLinear);
  grade.painterly.setDark(darkLinear);
  const view = new View3D({
    camera,
    autoResize: true,
    shadowQuality: "medium",
    toneMapping: "none",
    background: dark,
    passes: grade.passes,
  });
  const layer = new Container();
  layer.visible = false;
  layer.addChild(view);
  app.stage.addChild(layer);
  return { layer, camera, view, grade };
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

interface Sightline {
  eye: Vec3;
  target: Vec3;
  below: number;
  aspect: number;
}

/** Where a point in the world falls on the picture, as (across, down) in shares of it, which may be off its edges. */
export function projectPoint(
  { eye, target, below, aspect }: Sightline,
  at: Vec3,
): [number, number] {
  const forward = unit(sub(target, eye));
  const right = unit(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const to = sub(at, eye);
  const z = Math.max(0.5, dot(to, forward));
  const wide = Math.max(0.2, aspect);
  const half = Math.max(below, (below * ASPECT * CROP) / wide);
  const across = dot(to, right) / (z * half * wide);
  const upward = dot(to, up) / (z * half) - (half - below) / half;
  return [0.5 + 0.5 * across, 0.5 - 0.5 * upward];
}

/** Where a landmark falls on the picture, kept a little inside its edges. */
export function projectFeature(view: Sightline, feature: Vec3): [number, number] {
  const [across, down] = projectPoint(view, feature);
  return [Math.min(0.95, Math.max(0.05, across)), Math.min(0.92, Math.max(0.08, down))];
}
