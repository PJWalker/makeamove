import {
  Buffer as GpuBuffer,
  BufferUsage,
  Geometry,
  GlProgram,
  GpuProgram,
  Shader,
  UniformGroup,
} from "pixi.js";
import type { Point } from "../grid";
import type { Segment } from "../vision";
import { sameLooks } from "./looks";
import SightQuad from "./sightQuad";
import { MAX_WALLS, packWalls, WALL_NUMBERS, WALL_SHADE_GLSL } from "./wallShade";

/*
 * What a viewer sees, worked out per pixel (M12). One quad covers the view;
 * for each pixel the fragment shader adds up how much of the viewer's eye
 * each wall hides (wallShade.ts, written again here for WebGPU). Drawn
 * erasing, it clears the cover it's drawn over.
 */

const glVertex = /* glsl */ `#version 300 es
in vec2 aPosition;
out vec2 vWorld;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vWorld = aPosition;
}
`;

const glFragment = /* glsl */ `#version 300 es
precision highp float;
in vec2 vWorld;
out vec4 finalColor;
// x, y, radius, how many walls
uniform vec4 uEye;
uniform vec4 uWalls[${String(MAX_WALLS)}];
${WALL_SHADE_GLSL}
void main() {
  float hid = 0.0;
  vec2 to = uEye.xy - vWorld;
  float dist = length(to);
  // On the eye itself, nothing's in the way.
  int walls = dist < 1e-6 ? 0 : int(uEye.w);
  vec2 dir = to / max(dist, 1e-6);
  for (int i = 0; i < ${String(MAX_WALLS)}; i++) {
    if (i >= walls || hid >= 1.0) break;
    hid += hidden(vWorld, dir, dist, uEye.z, uWalls[i]);
  }
  finalColor = vec4(1.0 - min(hid, 1.0));
}
`;

const wgsl = /* wgsl */ `
struct GlobalUniforms {
  uProjectionMatrix: mat3x3<f32>,
  uWorldTransformMatrix: mat3x3<f32>,
  uWorldColorAlpha: vec4<f32>,
  uResolution: vec2<f32>,
}
@group(0) @binding(0) var<uniform> globalUniforms: GlobalUniforms;

struct LocalUniforms {
  uTransformMatrix: mat3x3<f32>,
  uColor: vec4<f32>,
  uRound: f32,
}
@group(1) @binding(0) var<uniform> localUniforms: LocalUniforms;

struct SightUniforms {
  uEye: vec4<f32>,
  uWalls: array<vec4<f32>, ${String(MAX_WALLS)}>,
}
@group(2) @binding(0) var<uniform> sight: SightUniforms;

struct VertexOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) world: vec2<f32>,
}

@vertex
fn mainVert(@location(0) aPosition: vec2<f32>) -> VertexOutput {
  let mvp = globalUniforms.uProjectionMatrix * globalUniforms.uWorldTransformMatrix * localUniforms.uTransformMatrix;
  var out: VertexOutput;
  out.position = vec4<f32>((mvp * vec3<f32>(aPosition, 1.0)).xy, 0.0, 1.0);
  out.world = aPosition;
  return out;
}

const PI = 3.14159265;

fn discShare(t: f32) -> f32 {
  let c = clamp(t, -1.0, 1.0);
  return 0.5 + (c * sqrt(1.0 - c * c) + asin(c)) / PI;
}

fn hidden(p: vec2<f32>, dir: vec2<f32>, dist: f32, s: vec4<f32>) -> f32 {
  var a = s.xy - p;
  var b = s.zw - p;
  let n = vec2<f32>(-dir.y, dir.x);
  let r = max(sight.uEye.z, 1e-6);
  // Most walls are clear of the eye, to one side: from p it's never wider than it is.
  let sa = dot(a, n);
  let sb = dot(b, n);
  if (min(sa, sb) >= r || max(sa, sb) <= -r) { return 0.0; }
  var da = dot(a, dir);
  var db = dot(b, dir);
  let near = dist * 1e-4;
  if (max(da, db) <= near || min(da, db) >= dist) { return 0.0; }
  if (da < near) { a = mix(a, b, (near - da) / (db - da)); da = near; }
  else if (db < near) { b = mix(a, b, (near - da) / (db - da)); db = near; }
  if (da > dist) { a = mix(a, b, (dist - da) / (db - da)); da = dist; }
  else if (db > dist) { b = mix(a, b, (dist - da) / (db - da)); db = dist; }
  let ta = dot(a, n) * dist / (da * r);
  let tb = dot(b, n) * dist / (db * r);
  if (min(ta, tb) >= 1.0 || max(ta, tb) <= -1.0) { return 0.0; }
  return abs(discShare(tb) - discShare(ta));
}

@fragment
fn mainFrag(@location(0) world: vec2<f32>) -> @location(0) vec4<f32> {
  var hid = 0.0;
  let to = sight.uEye.xy - world;
  let dist = length(to);
  // On the eye itself, nothing's in the way.
  let walls = select(min(i32(sight.uEye.w), ${String(MAX_WALLS)}), 0, dist < 1e-6);
  let dir = to / max(dist, 1e-6);
  for (var i = 0; i < walls; i++) {
    if (hid >= 1.0) { break; }
    hid += hidden(world, dir, dist, sight.uWalls[i]);
  }
  return vec4<f32>(1.0 - min(hid, 1.0));
}
`;

/** The quad's last corner. */
const LAST = 3;
/** The corners of each half of the quad. */
const TWO_TRIANGLES = [0, 1, 2, 0, 2, LAST];

let programs: { gl: GlProgram; gpu: GpuProgram } | null = null;

export interface Eye {
  at: Point;
  /** How wide the eye is: how soft the edges of its sight are. */
  radius: number;
  /** The area it's drawn over, in world space. */
  box: { x: number; y: number; w: number; h: number };
  walls: Segment[];
}

/** A viewer's sight: one quad, erased from the cover it's drawn over. */
export class SightMesh {
  readonly mesh: SightQuad;
  private readonly eye = new Float32Array([0, 0, 0, 0]);
  private readonly walls = new Float32Array(WALL_NUMBERS);
  private readonly uniforms: UniformGroup;
  private readonly positions = new Float32Array([0, 0, 0, 0, 0, 0, 0, 0]);

  constructor() {
    programs ??= {
      gl: GlProgram.from({ vertex: glVertex, fragment: glFragment, name: "sight" }),
      gpu: GpuProgram.from({
        vertex: { source: wgsl, entryPoint: "mainVert" },
        fragment: { source: wgsl, entryPoint: "mainFrag" },
        name: "sight",
      }),
    };
    this.uniforms = new UniformGroup({
      uEye: { value: this.eye, type: "vec4<f32>" },
      uWalls: { value: this.walls, type: "vec4<f32>", size: MAX_WALLS },
    });
    const geometry = new Geometry({
      // A bare array would make a buffer the GPU never rewrites; the quad moves with the view.
      attributes: {
        aPosition: {
          buffer: new GpuBuffer({
            data: this.positions,
            usage: BufferUsage.VERTEX | BufferUsage.COPY_DST,
          }),
          format: "float32x2",
        },
      },
      indexBuffer: new Uint32Array(TWO_TRIANGLES),
    });
    const shader = new Shader({
      glProgram: programs.gl,
      gpuProgram: programs.gpu,
      resources: { sight: this.uniforms },
    });
    this.mesh = new SightQuad({ geometry, shader, blendMode: "erase" });
  }

  update({ at, radius, box, walls }: Eye) {
    const { x, y, w, h } = box;
    const old = [...this.positions, ...this.eye, ...this.walls];
    this.positions.set([x, y, x + w, y, x + w, y + h, x, y + h]);
    this.eye.set([at.x, at.y, radius, packWalls(this.walls, at, walls)]);
    if (sameLooks(old, [...this.positions, ...this.eye, ...this.walls])) return;
    this.mesh.version++;
    this.mesh.geometry.getBuffer("aPosition").update();
    this.uniforms.update();
  }

  destroy() {
    this.mesh.shader?.destroy();
    this.mesh.geometry.destroy();
    this.mesh.destroy();
  }
}
