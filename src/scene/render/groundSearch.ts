import {
  Buffer as GpuBuffer,
  BufferUsage,
  Geometry,
  GlProgram,
  GpuProgram,
  Mesh,
  RenderTexture,
  Shader,
} from "pixi.js";
import type { Application, TextureSource, UniformGroup } from "pixi.js";

/*
 * Finds, for each pixel on screen, how far down the search for raised ground
 * (reliefFilter.ts) can start. What's hidden changes with every step a player
 * takes, but only ever takes ground away, so none shows any higher than it
 * would with nothing hidden. That only depends on the view, so it's found once
 * and kept.
 */

/** How far out a height, and a place on the map, may be from rounding, so the search never starts too low. */
export const SLACK = { height: "0.004", place: "0.0001" };
/** What a step's number is divided by to keep it in a picture. */
export const BYTE = "255.0";

const glVertex = /* glsl */ `#version 300 es
in vec2 aPosition;
out vec2 vScreen;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vScreen = aPosition;
}
`;

const glFragment = (steps: string) => /* glsl */ `#version 300 es
precision highp float;
in vec2 vScreen;
out vec4 finalColor;
uniform sampler2D uHeights;
// As the filter has them.
uniform vec4 uAcross;
uniform vec4 uDown;
uniform vec4 uView;
uniform vec4 uScale;

vec2 traceBack(vec2 at, float height) {
  return uView.xy + (at + vec2(0.0, uScale.w * height) - uView.xy) / (1.0 + uView.z * height);
}

bool mayReach(vec2 p, float height) {
  if (height <= 0.0) return true;
  vec2 at = vec2(dot(uAcross.xyz, vec3(p, 1.0)), dot(uDown.xyz, vec3(p, 1.0)));
  vec2 on = clamp(at, 0.0, 1.0);
  if (any(greaterThan(abs(at - on), vec2(${SLACK.place})))) return false;
  return mix(uAcross.w, 1.0, textureLod(uHeights, on, 0.0).r) + ${SLACK.height} >= height;
}

void main() {
  float steps = clamp(ceil(distance(vScreen, traceBack(vScreen, 1.0)) * uScale.z), 4.0, ${steps}.0);
  int found = 0;
  for (int i = 0; i <= ${steps}; i++) {
    float h = max(0.0, 1.0 - float(i) / steps);
    found = i;
    if (mayReach(traceBack(vScreen, h), h)) break;
  }
  // One back, as the filter may count a step more or fewer.
  finalColor = vec4(float(max(0, found - 1)) / ${BYTE}, 0.0, 0.0, 1.0);
}
`;

const wgsl = (steps: string) => /* wgsl */ `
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

struct ReliefUniforms {
  uAcross: vec4<f32>,
  uDown: vec4<f32>,
  uView: vec4<f32>,
  uScale: vec4<f32>,
  uHides: vec4<f32>,
}
@group(2) @binding(0) var<uniform> relief: ReliefUniforms;
@group(2) @binding(1) var uHeights: texture_2d<f32>;
@group(2) @binding(2) var uHeightsSampler: sampler;

struct VertexOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) screen: vec2<f32>,
}

@vertex
fn mainVert(@location(0) aPosition: vec2<f32>) -> VertexOutput {
  let mvp = globalUniforms.uProjectionMatrix * globalUniforms.uWorldTransformMatrix * localUniforms.uTransformMatrix;
  return VertexOutput(vec4<f32>((mvp * vec3<f32>(aPosition, 1.0)).xy, 0.0, 1.0), aPosition);
}

fn traceBack(at: vec2<f32>, height: f32) -> vec2<f32> {
  return relief.uView.xy + (at + vec2<f32>(0.0, relief.uScale.w * height) - relief.uView.xy) / (1.0 + relief.uView.z * height);
}

fn mayReach(p: vec2<f32>, height: f32) -> bool {
  if (height <= 0.0) { return true; }
  let at = vec2<f32>(dot(relief.uAcross.xyz, vec3<f32>(p, 1.0)), dot(relief.uDown.xyz, vec3<f32>(p, 1.0)));
  let on = clamp(at, vec2<f32>(0.0), vec2<f32>(1.0));
  if (any(abs(at - on) > vec2<f32>(${SLACK.place}))) { return false; }
  return mix(relief.uAcross.w, 1.0, textureSampleLevel(uHeights, uHeightsSampler, on, 0.0).r) + ${SLACK.height} >= height;
}

@fragment
fn mainFrag(@location(0) screen: vec2<f32>) -> @location(0) vec4<f32> {
  let steps = clamp(ceil(distance(screen, traceBack(screen, 1.0)) * relief.uScale.z), 4.0, ${steps}.0);
  var found = 0;
  for (var i = 0; i <= ${steps}; i++) {
    let h = max(0.0, 1.0 - f32(i) / steps);
    found = i;
    if (mayReach(traceBack(screen, h), h)) { break; }
  }
  // One back, as the filter may count a step more or fewer.
  return vec4<f32>(f32(max(0, found - 1)) / ${BYTE}, 0.0, 0.0, 1.0);
}
`;

/** The quad's last corner. */
const LAST = 3;
/** The corners of each half of the quad. */
const TWO_TRIANGLES = [0, 1, 2, 0, 2, LAST];

let programs: { glProgram: GlProgram; gpuProgram: GpuProgram } | null = null;

/** What it's drawn with, and how big the screen is. */
export interface Stage {
  readonly app: Application;
  readonly size: { width: number; height: number };
}

/** Where one map's search for raised ground can start, over the whole screen. */
export default class GroundSearch {
  readonly texture = RenderTexture.create({
    width: 1,
    height: 1,
    format: "r8unorm",
    dynamic: true,
  });
  private readonly corners = new Float32Array(2 * (LAST + 1));
  private readonly mesh: Mesh<Geometry, Shader>;

  /** Follows the filter's own `place` and `heights`; `steps` is the most it tries. */
  constructor(place: UniformGroup, heights: TextureSource, steps: string) {
    programs ??= {
      glProgram: GlProgram.from({
        vertex: glVertex,
        fragment: glFragment(steps),
        name: "ground-search",
      }),
      gpuProgram: GpuProgram.from({
        vertex: { source: wgsl(steps), entryPoint: "mainVert" },
        fragment: { source: wgsl(steps), entryPoint: "mainFrag" },
        name: "ground-search",
      }),
    };
    this.mesh = new Mesh({
      geometry: new Geometry({
        attributes: {
          aPosition: {
            buffer: new GpuBuffer({
              data: this.corners,
              usage: BufferUsage.VERTEX | BufferUsage.COPY_DST,
            }),
            format: "float32x2",
          },
        },
        indexBuffer: new Uint32Array(TWO_TRIANGLES),
      }),
      shader: new Shader({
        ...programs,
        resources: { relief: place, uHeights: heights, uHeightsSampler: heights.style },
      }),
    });
  }

  /** `density` px to each screen px: the same as the filter's drawn at, so each pixel's own start is found. */
  draw({ app, size: { width, height } }: Stage, density: number) {
    this.texture.resize(width, height, density);
    this.corners.set([0, 0, width, 0, width, height, 0, height]);
    this.mesh.geometry.getBuffer("aPosition").update();
    app.renderer.render({ container: this.mesh, target: this.texture, clear: true });
  }

  free() {
    this.mesh.shader?.destroy();
    this.mesh.geometry.destroy(true);
    this.mesh.destroy();
    this.texture.destroy(true);
  }
}
