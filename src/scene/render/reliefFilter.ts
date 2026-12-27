import {
  BufferImageSource,
  defaultFilterVert,
  Filter,
  GlProgram,
  GpuProgram,
  Texture,
  UniformGroup,
} from "pixi.js";
import { heightPixels } from "../../media/heights";
import type { HeightField } from "../../media/heights";
import GroundSearch, { BYTE } from "./groundSearch";
import type { Stage } from "./groundSearch";

/*
 * Draws a map with its height map (scene/relief.ts), per pixel, over the map
 * as it's drawn flat, so it works the same for a whole image and for tiles.
 *
 * For each place on screen it looks from the highest ground down for the
 * first part of the map tall enough to show there (`traceBack` in relief.ts,
 * which this mirrors). High ground also shades itself, and what's beside it,
 * lit from the top left as tokens are. Ground that's hidden from this device
 * (unseenGround.ts) is looked past, down to the floor. While only what's hidden
 * changes, the search starts from where it's known it can (groundSearch.ts).
 */

// Numbers for the shaders, as they're written there.

/** Most heights tried between the highest ground and the lowest; fewer where the lean is short. */
const STEPS = "64";
/** Halvings that then pin down where the ground meets the line of sight. */
const REFINES = "4";
/** Samples taken towards the light to see if anything shadows a place. */
const SHADOW_STEPS = "12";
/** How dark shadows are, and how strongly slopes are shaded. */
const SHADOW = "0.38";
const SHADING = "0.22";
/** How far shadows reach, as a share of how tall what casts them is. */
const REACH = "0.7";
/** How strongly heights show, in gold, while they're being worked on. */
const TINT = "0.6";

const glFragment = /* glsl */ `#version 300 es
precision highp float;
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform sampler2D uHeights;
uniform vec4 uInputSize;
uniform vec4 uInputClamp;
uniform vec4 uOutputFrame;
// Screen px to where on the height map: across, then down.
// Last in each, how high the lowest ground is as a share of the highest, and how strongly it's shaded.
uniform vec4 uAcross;
uniform vec4 uDown;
// The middle of the view, how far the highest ground leans out, and whether heights show
uniform vec4 uView;
// How tall the highest ground is, and how big a height sample is, in screen px; device px to each screen px;
// how far up the screen the highest ground is lifted, in screen px
uniform vec4 uScale;
// What's hidden of the map, where it's solid; whether any is; whether to leave it out altogether;
// and px to each screen px in the picture of which step the search can start from, 0 if that's not known
uniform sampler2D uUnseen;
uniform vec4 uHides;
uniform sampler2D uStarts;

bool unseen(vec2 at) {
  return uHides.x > 0.5 && textureLod(uUnseen, at, 0.0).a > 0.5;
}

float heightAt(vec2 p) {
  vec2 at = vec2(dot(uAcross.xyz, vec3(p, 1.0)), dot(uDown.xyz, vec3(p, 1.0)));
  if (at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0 || unseen(at)) return 0.0;
  return mix(uAcross.w, 1.0, textureLod(uHeights, at, 0.0).r);
}

// The nearest place to p that's a device px or more inside the map, clear of its soft edge.
vec2 inside(vec2 p) {
  vec2 at = vec2(dot(uAcross.xyz, vec3(p, 1.0)), dot(uDown.xyz, vec3(p, 1.0)));
  vec2 per = vec2(length(uAcross.xy), length(uDown.xy));
  vec2 edge = min(per / uScale.z, vec2(0.5));
  vec2 by = clamp(at, edge, 1.0 - edge) - at;
  // Back to the screen, where the map's two sides needn't be square to each other.
  float turn = uAcross.x * uDown.y - uAcross.y * uDown.x;
  return p + vec2(by.x * uDown.y - by.y * uAcross.y, by.y * uAcross.x - by.x * uDown.x) / turn;
}

vec2 traceBack(vec2 at, float height) {
  return uView.xy + (at + vec2(0.0, uScale.w * height) - uView.xy) / (1.0 + uView.z * height);
}

int firstStep(vec2 screen) {
  ivec2 at = ivec2(floor(screen * uHides.z));
  if (uHides.z <= 0.0 || any(lessThan(at, ivec2(0))) || any(greaterThanEqual(at, textureSize(uStarts, 0)))) return 0;
  return int(texelFetch(uStarts, at, 0).r * ${BYTE} + 0.5);
}

void main() {
  vec2 screen = vTextureCoord * uInputSize.xy + uOutputFrame.xy;
  vec2 ground = screen;
  float reach = distance(screen, traceBack(screen, 1.0)) * uScale.z;
  if (reach > 0.25) {
    float steps = clamp(ceil(reach), 4.0, ${STEPS}.0);
    int first = firstStep(screen);
    float above = first > 0 ? max(0.0, 1.0 - float(first - 1) / steps) : 1.0;
    float below = 0.0;
    for (int i = first; i <= ${STEPS}; i++) {
      float h = max(0.0, 1.0 - float(i) / steps);
      if (heightAt(traceBack(screen, h)) >= h) { below = h; break; }
      above = h;
    }
    if (below < 1.0 && above > below) {
      for (int i = 0; i < ${REFINES}; i++) {
        float h = 0.5 * (above + below);
        if (heightAt(traceBack(screen, h)) >= h) below = h; else above = h;
      }
    }
    ground = traceBack(screen, below);
    // The side of raised ground at the very edge of the map is solid, not the edge's own softness.
    if (heightAt(ground) > below + 0.02) { ground = inside(ground); }
  }
  if (uHides.y > 0.5 && unseen(vec2(dot(uAcross.xyz, vec3(ground, 1.0)), dot(uDown.xyz, vec3(ground, 1.0))))) {
    finalColor = vec4(0.0);
    return;
  }
  vec4 colour = textureLod(uTexture, clamp((ground - uOutputFrame.xy) * uInputSize.zw, uInputClamp.xy, uInputClamp.zw), 0.0);

  // A cover is only moved, not shaded.
  if (uDown.w == 0.0 && uView.w == 0.0) {
    finalColor = colour;
    return;
  }
  float here = heightAt(ground);
  float e = max(1.0, uScale.y);
  vec2 slope = vec2(
    heightAt(ground + vec2(e, 0.0)) - heightAt(ground - vec2(e, 0.0)),
    heightAt(ground + vec2(0.0, e)) - heightAt(ground - vec2(0.0, e))
  ) * uScale.x / (2.0 * e);
  float facing = dot(slope, vec2(0.7071));
  float light = 1.0 + ${SHADING} * facing / (1.0 + abs(facing));
  // Each pixel starts its samples at its own offset, so shadows fade without bands.
  float offset = fract(52.9829189 * fract(dot(floor(screen * uScale.z), vec2(0.06711056, 0.00583715))));
  float shadow = 0.0;
  for (int i = 1; i <= ${SHADOW_STEPS}; i++) {
    float t = (float(i) - offset) / ${SHADOW_STEPS}.0;
    float over = heightAt(ground - vec2(0.7071) * uScale.x * ${REACH} * t) - here - t;
    shadow = max(shadow, clamp(over * 5.0, 0.0, 1.0) * (1.0 - 0.5 * t));
  }
  colour.rgb *= mix(1.0, light * (1.0 - ${SHADOW} * shadow), uDown.w);
  colour.rgb = mix(colour.rgb, vec3(0.94, 0.73, 0.23) * colour.a, ${TINT} * uView.w * here);
  finalColor = vec4(min(colour.rgb, vec3(colour.a)), colour.a);
}
`;

/**
 * Whether the search starts from a step that's known is settled before the
 * shader's made, as only having the code for it slows down a moving view.
 */
const wgsl = (started: boolean) => /* wgsl */ `
struct GlobalFilterUniforms {
  uInputSize: vec4<f32>,
  uInputPixel: vec4<f32>,
  uInputClamp: vec4<f32>,
  uOutputFrame: vec4<f32>,
  uGlobalFrame: vec4<f32>,
  uOutputTexture: vec4<f32>,
}
struct ReliefUniforms {
  uAcross: vec4<f32>,
  uDown: vec4<f32>,
  uView: vec4<f32>,
  uScale: vec4<f32>,
  uHides: vec4<f32>,
}
@group(0) @binding(0) var<uniform> gfu: GlobalFilterUniforms;
@group(0) @binding(1) var uTexture: texture_2d<f32>;
@group(0) @binding(2) var uSampler: sampler;
@group(1) @binding(0) var<uniform> relief: ReliefUniforms;
@group(1) @binding(1) var uHeights: texture_2d<f32>;
@group(1) @binding(2) var uHeightsSampler: sampler;
@group(1) @binding(3) var uUnseen: texture_2d<f32>;
@group(1) @binding(4) var uUnseenSampler: sampler;
@group(1) @binding(5) var uStarts: texture_2d<f32>;

struct VertexOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
}

@vertex
fn mainVertex(@location(0) aPosition: vec2<f32>) -> VertexOutput {
  var position = aPosition * gfu.uOutputFrame.zw + gfu.uOutputFrame.xy;
  position.x = position.x * (2.0 / gfu.uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * gfu.uOutputTexture.z / gfu.uOutputTexture.y) - gfu.uOutputTexture.z;
  return VertexOutput(vec4<f32>(position, 0.0, 1.0), aPosition * (gfu.uOutputFrame.zw * gfu.uInputSize.zw));
}

fn unseen(at: vec2<f32>) -> bool {
  return relief.uHides.x > 0.5 && textureSampleLevel(uUnseen, uUnseenSampler, at, 0.0).a > 0.5;
}

fn heightAt(p: vec2<f32>) -> f32 {
  let at = vec2<f32>(dot(relief.uAcross.xyz, vec3<f32>(p, 1.0)), dot(relief.uDown.xyz, vec3<f32>(p, 1.0)));
  if (at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0 || unseen(at)) { return 0.0; }
  return mix(relief.uAcross.w, 1.0, textureSampleLevel(uHeights, uHeightsSampler, at, 0.0).r);
}

// The nearest place to p that's a device px or more inside the map, clear of its soft edge.
fn inside(p: vec2<f32>) -> vec2<f32> {
  let at = vec2<f32>(dot(relief.uAcross.xyz, vec3<f32>(p, 1.0)), dot(relief.uDown.xyz, vec3<f32>(p, 1.0)));
  let per = vec2<f32>(length(relief.uAcross.xy), length(relief.uDown.xy));
  let edge = min(per / relief.uScale.z, vec2<f32>(0.5));
  let by = clamp(at, edge, 1.0 - edge) - at;
  // Back to the screen, where the map's two sides needn't be square to each other.
  let across = relief.uAcross;
  let down = relief.uDown;
  let turn = across.x * down.y - across.y * down.x;
  return p + vec2<f32>(by.x * down.y - by.y * across.y, by.y * across.x - by.x * down.x) / turn;
}

fn traceBack(at: vec2<f32>, height: f32) -> vec2<f32> {
  return relief.uView.xy + (at + vec2<f32>(0.0, relief.uScale.w * height) - relief.uView.xy) / (1.0 + relief.uView.z * height);
}

fn firstStep(screen: vec2<f32>) -> i32 {
  let at = vec2<i32>(floor(screen * relief.uHides.z));
  if (relief.uHides.z <= 0.0 || any(at < vec2<i32>(0)) || any(at >= vec2<i32>(textureDimensions(uStarts)))) { return 0; }
  return i32(textureLoad(uStarts, at, 0).r * ${BYTE} + 0.5);
}

@fragment
fn mainFragment(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
  let screen = uv * gfu.uInputSize.xy + gfu.uOutputFrame.xy;
  let scale = relief.uScale;
  var ground = screen;
  let reach = distance(screen, traceBack(screen, 1.0)) * scale.z;
  if (reach > 0.25) {
    let steps = clamp(ceil(reach), 4.0, ${STEPS}.0);
    ${started ? "let first = firstStep(screen);" : ""}
    var above = ${started ? "select(1.0, max(0.0, 1.0 - f32(first - 1) / steps), first > 0)" : "1.0"};
    var below = 0.0;
    for (var i = ${started ? "first" : "0"}; i <= ${STEPS}; i++) {
      let h = max(0.0, 1.0 - f32(i) / steps);
      if (heightAt(traceBack(screen, h)) >= h) { below = h; break; }
      above = h;
    }
    if (below < 1.0 && above > below) {
      for (var i = 0; i < ${REFINES}; i++) {
        let h = 0.5 * (above + below);
        if (heightAt(traceBack(screen, h)) >= h) { below = h; } else { above = h; }
      }
    }
    ground = traceBack(screen, below);
    // The side of raised ground at the very edge of the map is solid, not the edge's own softness.
    if (heightAt(ground) > below + 0.02) { ground = inside(ground); }
  }
  let onMap = vec2<f32>(dot(relief.uAcross.xyz, vec3<f32>(ground, 1.0)), dot(relief.uDown.xyz, vec3<f32>(ground, 1.0)));
  if (relief.uHides.y > 0.5 && unseen(onMap)) { return vec4<f32>(0.0); }
  let at = clamp((ground - gfu.uOutputFrame.xy) * gfu.uInputSize.zw, gfu.uInputClamp.xy, gfu.uInputClamp.zw);
  let colour = textureSampleLevel(uTexture, uSampler, at, 0.0);

  // A cover is only moved, not shaded.
  if (relief.uDown.w == 0.0 && relief.uView.w == 0.0) { return colour; }
  let here = heightAt(ground);
  let e = max(1.0, scale.y);
  let slope = vec2<f32>(
    heightAt(ground + vec2<f32>(e, 0.0)) - heightAt(ground - vec2<f32>(e, 0.0)),
    heightAt(ground + vec2<f32>(0.0, e)) - heightAt(ground - vec2<f32>(0.0, e))
  ) * scale.x / (2.0 * e);
  let facing = dot(slope, vec2<f32>(0.7071));
  let light = 1.0 + ${SHADING} * facing / (1.0 + abs(facing));
  // Each pixel starts its samples at its own offset, so shadows fade without bands.
  let offset = fract(52.9829189 * fract(dot(floor(screen * scale.z), vec2<f32>(0.06711056, 0.00583715))));
  var shadow = 0.0;
  for (var i = 1; i <= ${SHADOW_STEPS}; i++) {
    let t = (f32(i) - offset) / ${SHADOW_STEPS}.0;
    let over = heightAt(ground - vec2<f32>(0.7071) * scale.x * ${REACH} * t) - here - t;
    shadow = max(shadow, clamp(over * 5.0, 0.0, 1.0) * (1.0 - 0.5 * t));
  }
  let shaded = colour.rgb * mix(1.0, light * (1.0 - ${SHADOW} * shadow), relief.uDown.w);
  let tinted = mix(shaded, vec3<f32>(0.94, 0.73, 0.23) * colour.a, ${TINT} * relief.uView.w * here);
  return vec4<f32>(min(tinted, vec3<f32>(colour.a)), colour.a);
}
`;

/** What's hidden of a map (unseenGround.ts). */
interface Hidden {
  texture: Texture;
  /** Changes whenever the picture does. */
  version: number;
}

/** Set numbers a shader's given; whether any changed. */
function put(into: Float32Array, values: readonly number[]): boolean {
  const old = [...into];
  into.set(values);
  return into.some((v, i) => v !== old[i]);
}

/** How many numbers a vec4 holds. */
const VEC4 = 4;
const vec4 = () => new Float32Array(VEC4);
const asUniform = (value: Float32Array) => ({ value, type: "vec4<f32>" as const });

const gpuProgram = (started: boolean) =>
  GpuProgram.from({
    vertex: { source: wgsl(started), entryPoint: "mainVertex" },
    fragment: { source: wgsl(started), entryPoint: "mainFragment" },
    name: started ? "relief-started" : "relief",
  });

let programs: { glProgram: GlProgram; gpuProgram: GpuProgram; started: GpuProgram } | null = null;

/** Where a map and its heights are on screen. */
export interface ReliefPlace {
  /** From a place on screen (x, y, 1) to how far across the height map it is, 0 to 1, and how far down. */
  across: [number, number, number];
  down: [number, number, number];
  /** The middle of the view, in screen px. */
  middle: { x: number; y: number };
  /** How far the highest ground leans out (leanOf in relief.ts). */
  lean: number;
  /** How far up the screen the highest ground is lifted, in screen px. */
  lift: number;
  /** How high the lowest ground is, as a share of the highest. */
  lowest: number;
  /** How tall the highest ground is, in screen px. */
  peak: number;
  /** How big a height sample is, in screen px. */
  sample: number;
  /** Device px to each screen px. */
  resolution: number;
  /** Whether the heights themselves show, tinted. */
  tinted: boolean;
  /** Whether high ground is lit and casts shade, as a map's does. */
  shaded: boolean;
}

/** A map drawn with its heights: see above. */
export class ReliefFilter extends Filter {
  private readonly heights: BufferImageSource;
  private readonly pixels: Uint8Array;
  /** What the place's uniforms hold, by reference. */
  private readonly at: Record<"across" | "down" | "hides" | "scale" | "view", Float32Array>;
  private readonly place: UniformGroup;
  /** Goes up whenever what it draws changes. */
  version = 0;
  /** Which picture of what's hidden it last drew with. */
  private hidden = 0;
  /** Where the search can start from, once it's been worth finding. */
  private search: GroundSearch | null = null;
  /** Whether that's of the view, and the heights, as they are now. */
  private searched = false;
  /** Px to each screen px that it was last drawn at, which may be fewer than the screen has; 0 before it's drawn. */
  private density = 0;
  private readonly stage: Stage;

  constructor(field: HeightField, stage: Stage) {
    programs ??= {
      glProgram: GlProgram.from({
        vertex: defaultFilterVert,
        fragment: glFragment,
        name: "relief",
      }),
      gpuProgram: gpuProgram(false),
      started: gpuProgram(true),
    };
    const pixels = new Uint8Array(heightPixels(field));
    const heights = new BufferImageSource({
      resource: pixels,
      width: field.width,
      height: field.height,
      format: "rgba8unorm",
      scaleMode: "linear",
      addressMode: "clamp-to-edge",
    });
    const at = { across: vec4(), down: vec4(), view: vec4(), scale: vec4(), hides: vec4() };
    const place = new UniformGroup({
      uAcross: asUniform(at.across),
      uDown: asUniform(at.down),
      uView: asUniform(at.view),
      uScale: asUniform(at.scale),
      uHides: asUniform(at.hides),
    });
    super({
      glProgram: programs.glProgram,
      gpuProgram: programs.gpuProgram,
      resources: {
        relief: place,
        uHeights: heights,
        uHeightsSampler: heights.style,
        uUnseen: Texture.EMPTY.source,
        uUnseenSampler: Texture.EMPTY.source.style,
        uStarts: Texture.EMPTY.source,
      },
      resolution: "inherit",
      antialias: "inherit",
    });
    this.heights = heights;
    this.pixels = pixels;
    this.at = at;
    this.place = place;
    this.stage = stage;
  }

  /** Take on other heights, of the same size as those it was made with. */
  repaint(field: HeightField) {
    this.pixels.set(heightPixels(field));
    this.heights.update();
    this.searched = false;
    this.version++;
  }

  /** Look past what `unseen` hides of the map, if anything. Whether that's changed. */
  private hide(unseen: Hidden | null): boolean {
    const { source } = unseen?.texture ?? Texture.EMPTY;
    const version = unseen?.version ?? 0;
    const changed = this.resources["uUnseen"] !== source || this.hidden !== version;
    this.hidden = version;
    if (this.resources["uUnseen"] !== source) {
      this.resources["uUnseen"] = source;
      this.resources["uUnseenSampler"] = source.style;
    }
    return changed;
  }

  /** Find where the search can start from. */
  private seek() {
    if (!this.search) {
      this.search = new GroundSearch(this.place, this.heights, STEPS);
      this.resources["uStarts"] = this.search.texture.source;
    }
    this.search.draw(this.stage, this.density);
    this.searched = true;
  }

  /** Follow the map to where it is on screen now, and what's hidden of it; `gone` leaves that out altogether, rather than as floor. */
  follow(p: ReliefPlace, unseen: Hidden | null, gone = false) {
    const moved = [
      put(this.at.across, [...p.across, p.lowest]),
      put(this.at.down, [...p.down, p.shaded ? 1 : 0]),
      put(this.at.view, [p.middle.x, p.middle.y, p.lean, p.tinted ? 1 : 0]),
      put(this.at.scale, [p.peak, p.sample, p.resolution, p.lift]),
    ].includes(true);
    const hidden = this.hide(unseen);
    if (moved) this.searched = false;
    // Only worth it once what's hidden changes while the view holds still, as when a player's token moves.
    else if (unseen && hidden && !this.searched && this.density > 0) this.seek();
    const starts = unseen && this.searched ? this.density : 0;
    const hides = put(this.at.hides, [unseen ? 1 : 0, gone ? 1 : 0, starts, 0]);
    if (!moved && !hidden && !hides) return;
    this.version++;
    this.place.update();
    // Room for high ground to move past the map's edge, or onto the screen from under it, as far as it can.
    this.padding = Math.ceil(p.lean * Math.hypot(p.middle.x, p.middle.y) + p.lift);
  }

  override apply(...[system, input, output, clear]: Parameters<Filter["apply"]>) {
    // Over a cover with holes cut in it (clearing.ts), that's not what the screen has.
    const { resolution } = system.renderer.renderTarget.getRenderTarget(output).colorTexture.source;
    if (resolution !== this.density) {
      // Each pixel needs its own start, so any found for other pixels are no use.
      this.density = resolution;
      this.searched = false;
      this.at.hides[2] = 0;
      this.place.update();
    }
    if (programs) this.gpuProgram = this.at.hides[2]! > 0 ? programs.started : programs.gpuProgram;
    super.apply(system, input, output, clear);
  }

  free() {
    // Let go of the textures first, as Pixi has it.
    const { source } = Texture.EMPTY;
    Object.assign(this.resources, {
      uHeights: source,
      uHeightsSampler: source.style,
      uUnseen: source,
      uUnseenSampler: source.style,
      uStarts: source,
    });
    this.search?.free();
    this.destroy();
    this.heights.destroy();
  }
}
