/* eslint-disable @typescript-eslint/no-magic-numbers */
import {
  BufferAttribute,
  CustomBlending,
  DataTexture,
  FloatType,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  NodeMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  NearestFilter,
  RedFormat,
  RGBAFormat,
  UnsignedByteType,
} from "three/webgpu";
import type { PerspectiveCamera } from "three/webgpu";
import { BRUSH, BRUSHES } from "./brushAtlas";
import { STRIDE } from "./splat";
import { PER_ROW, splatFragment, splatVertex, TEXELS } from "./splatShaders";
import { splatUniforms } from "./splatUniforms";
import type { SplatLight } from "./splatUniforms";
import splatSorter from "./splatSort";

/*
 * Draws a cloud of Gaussian splats (splat.ts) lit by a few point lights, as
 * brush strokes: a quad per splat, stretched over its outline on screen and
 * blended back to front (splatShaders.ts). The splats sit still in a float
 * texture; only their order, one index per quad in another, changes when the
 * camera has moved far enough for them to be re-sorted (splatSort.ts). They
 * can be drawn a run of that order at a time, so one picture's drawing can be
 * spread over several frames.
 */

function quadGeometry(count: number) {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = count;
  return geometry;
}

/** The order the quads are drawn in, one splat index per texel, PER_ROW to a row. */
function orderTexture(order: Float32Array, rows: number) {
  const texture = new DataTexture(order, PER_ROW, rows, RedFormat, FloatType);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

function splatTexture(data: Float32Array, rows: number) {
  const texels = new Float32Array(PER_ROW * rows * STRIDE);
  texels.set(data);
  const texture = new DataTexture(texels, PER_ROW * TEXELS, rows, RGBAFormat, FloatType);
  texture.needsUpdate = true;
  return texture;
}

function brushTexture(brushes: Uint8Array) {
  const texture = new DataTexture(
    brushes,
    BRUSH.width * BRUSHES,
    BRUSH.height,
    RedFormat,
    UnsignedByteType,
  );
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function splatCloud(data: Float32Array, brushes: Uint8Array, lights: readonly SplatLight[]) {
  const count = data.length / STRIDE;
  const rows = Math.ceil(count / PER_ROW);
  const sort = splatSorter(data);
  const splats = splatTexture(data, rows);
  const brushStrip = brushTexture(brushes);
  const uniforms = splatUniforms(lights);
  const geometry = quadGeometry(count);
  const ordered = new Float32Array(PER_ROW * rows);
  const order = orderTexture(ordered, rows);
  let shown = count;
  const material = new NodeMaterial();
  material.vertexNode = splatVertex({ splats, order }, lights.length, uniforms);
  material.fragmentNode = splatFragment(brushStrip);
  material.transparent = true;
  material.depthTest = false;
  material.depthWrite = false;
  material.blending = CustomBlending;
  material.blendSrc = OneFactor;
  material.blendDst = OneMinusSrcAlphaFactor;
  material.blendSrcAlpha = OneFactor;
  material.blendDstAlpha = OneMinusSrcAlphaFactor;
  const mesh = new Mesh(geometry, material);
  const seen = new Matrix4();
  mesh.frustumCulled = false;

  return {
    mesh,
    uniforms,
    /**
     * Re-orders the splats back to front for a camera's view (its
     * matrixWorldInverse), drawing only `stillShare` of the still strokes.
     */
    sortFor(view: Matrix4, projection: Matrix4, stillShare = 1) {
      const sorted = sort(view, seen.multiplyMatrices(projection, view), stillShare);
      uniforms.stillShare.value = stillShare;
      ordered.set(sorted.order);
      order.needsUpdate = true;
      ({ shown } = sorted);
      geometry.instanceCount = shown;
      uniforms.first.value = 0;
    },
    /** How many splats the last sort kept. */
    get shown() {
      return shown;
    },
    /** Draws only the run of the order from `first`, `length` long, or nothing if it's empty. */
    run(first: number, length: number) {
      uniforms.first.value = first;
      geometry.instanceCount = length;
      mesh.visible = length > 0;
    },
    /** Takes in where the camera is, and how it projects, for this frame. */
    frame(camera: PerspectiveCamera) {
      uniforms.cameraTurn.value.setFromMatrix4(camera.matrixWorld);
      const { elements } = camera.projectionMatrix;
      uniforms.focal.value.set(elements[0], elements[5]);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      splats.dispose();
      order.dispose();
      brushStrip.dispose();
    },
  };
}

type SplatCloud = ReturnType<typeof splatCloud>;

/**
 * Sets clouds, drawn one after another, to draw only the `part`th of `parts`
 * even runs of all their splats, so a picture can be drawn a run at a time.
 */
export function drawRuns(clouds: readonly SplatCloud[], part: number, parts: number) {
  let total = 0;
  for (const cloud of clouds) total += cloud.shown;
  const from = Math.round((total * part) / parts);
  const to = Math.round((total * (part + 1)) / parts);
  let offset = 0;
  for (const cloud of clouds) {
    const first = Math.max(0, from - offset);
    cloud.run(first, Math.max(0, Math.min(cloud.shown, to - offset) - first));
    offset += cloud.shown;
  }
}

export default splatCloud;
