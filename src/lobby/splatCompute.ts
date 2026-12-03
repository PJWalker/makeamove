/* eslint-disable @typescript-eslint/no-magic-numbers, new-cap */
import {
  attribute,
  float,
  Fn,
  instanceIndex,
  int,
  positionGeometry,
  select,
  storage,
  vec4,
} from "three/tsl";
import { StorageBufferAttribute } from "three/webgpu";
import type { DataTexture } from "three/webgpu";
import { evaluateSplat, passed } from "./splatShaders";
import type { SplatUniforms } from "./splatUniforms";

/*
 * Projects each splat once in a WebGPU compute pass (rather than four times
 * per quad corner in the vertex stage) into a compact storage buffer, then
 * reads the projected quads in exact back-to-front sorted order in a minimal
 * vertex shader. Visually identical to the vertex path.
 */

const VECS_PER_SPLAT = 4;

export interface SplatComputeSpec {
  splats: DataTexture;
  count: number;
  lights: number;
  uniforms: SplatUniforms;
}

/** Builds a WebGPU compute projection node and its matching thin sorted vertex node. */
export function createSplatCompute({ splats, count, lights, uniforms }: SplatComputeSpec) {
  const vecCount = Math.max(1, count) * VECS_PER_SPLAT;
  const buffer = new StorageBufferAttribute(vecCount, 4);
  const projected = storage(buffer, "vec4", vecCount);

  const computeNode = Fn(() => {
    const s = evaluateSplat({ index: int(instanceIndex), splats, lights, u: uniforms });
    const base = instanceIndex.mul(VECS_PER_SPLAT);
    projected.element(base).assign(vec4(s.ndc.x, s.ndc.y, 0, select(s.hidden, float(0), float(1))));
    projected
      .element(base.add(1))
      .assign(vec4(s.axisMajor.x, s.axisMajor.y, s.axisMinor.x, s.axisMinor.y));
    projected.element(base.add(2)).assign(s.colour);
    projected.element(base.add(3)).assign(vec4(s.brush, s.stroke, s.glow, s.extent));
  })().compute(Math.max(1, count));

  const vertexNode = Fn(() => {
    const sortedIndex = int(attribute("splat", "float"));
    const base = sortedIndex.mul(VECS_PER_SPLAT);
    const p0 = projected.element(base);
    const p1 = projected.element(base.add(1));
    const p2 = projected.element(base.add(2));
    const p3 = projected.element(base.add(3));
    const corner = positionGeometry.xy;
    passed.colour.assign(p2);
    passed.offset.assign(corner.mul(p3.w));
    passed.major.assign(corner.x);
    passed.brush.assign(p3.x);
    passed.stroke.assign(p3.y);
    passed.glow.assign(p3.z);
    const pos = p0.xy.add(p1.xy.mul(corner.x)).add(p1.zw.mul(corner.y));
    return select(p0.w.lessThan(0.5), vec4(0, 0, 2, 1), vec4(pos, 0, 1));
  })();

  return {
    computeNode,
    vertexNode,
    dispose() {
      computeNode.dispose();
    },
  };
}
