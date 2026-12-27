/* eslint-disable import/avoid-importing-barrel-files */
import { FullscreenPass, PostEffect } from "@pixi/3d";
import type { EffectFragment, EffectIO, RenderGraph } from "@pixi/3d";
import { UniformGroup } from "pixi.js";

/*
 * Shafts of light streaming through the scene's air, from the sun or moon past
 * whatever stands in front of it, or from a fire. At quarter resolution:
 *
 *   1. Keep only the light near its source: open sky, or for a source within
 *      the scene, whatever burns brightly there, held down so that a flame's
 *      few fierce spots don't draw hard streaks.
 *   2. Draw that out away from the source, twice over: once in strides that
 *      shorten towards it, then again evenly between them, so that sixteen
 *      reads apiece come to 256.
 *   3. Lay it over the picture, fainter over the sky, whose own glow is already painted.
 *
 * `uBeam` is (source across, source down, strength, 1 for a source within the scene).
 * WebGL's pictures run upwards, so there the source is found from the bottom.
 */

const TAPS = 16;
const DIGITS = 5;
const READS = String(TAPS);
/** Sixteen of these come to a thirteenth of the way out. */
const STRIDE = 0.852;
const FADE = 0.8;

const KEEP: EffectFragment = {
  gpu: /* wgsl */ `
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let far = linearDepth(sampleDepth(uv));
  let seen = min(sampleColor(uv).rgb, vec3<f32>(mix(9.0, 3.0, fx.uBeam.w)));
  let screen = texel();
  let apart = length((uv - fx.uBeam.xy) * vec2<f32>(screen.y / screen.x, 1.0));
  let bright = dot(seen, vec3<f32>(0.2126, 0.7152, 0.0722));
  let open = smoothstep(58.0, 70.0, far) * smoothstep(0.75, 0.0, apart);
  let burning = smoothstep(0.7, 2.2, bright) * smoothstep(0.24, 0.04, apart);
  return vec4<f32>(seen * mix(open, burning, fx.uBeam.w), 1.0);
}
`,
  gl: /* glsl */ `
vec4 effect(vec2 uv) {
  float far = linearDepth(sampleDepth(uv));
  vec3 seen = min(sampleColor(uv).rgb, vec3(mix(9.0, 3.0, uBeam.w)));
  vec2 screen = texel();
  float apart = length((uv - vec2(uBeam.x, 1.0 - uBeam.y)) * vec2(screen.y / screen.x, 1.0));
  float bright = dot(seen, vec3(0.2126, 0.7152, 0.0722));
  float open = smoothstep(58.0, 70.0, far) * smoothstep(0.75, 0.0, apart);
  float burning = smoothstep(0.7, 2.2, bright) * smoothstep(0.24, 0.04, apart);
  return vec4(seen * mix(open, burning, uBeam.w), 1.0);
}
`,
};

/**
 * Draws the light out from its source: from each place, sixteen reads, each `stride` of the way out the last was,
 * and the last of them `fade` fainter than the first.
 */
const draw = (stride: number, fade: number): EffectFragment => ({
  gpu: /* wgsl */ `
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let away = uv - fx.uBeam.xy;
  var far = 1.0;
  var total = vec3<f32>(0.0);
  var weight = 0.0;
  for (var tap = 0; tap < ${READS}; tap++) {
    let share = 1.0 - f32(tap) * ${(fade / TAPS).toFixed(DIGITS)};
    total += sampleColor(clamp(fx.uBeam.xy + away * far, vec2<f32>(0.001), vec2<f32>(0.999))).rgb * share;
    weight += share;
    far *= ${stride.toFixed(DIGITS)};
  }
  return vec4<f32>(total / weight, 1.0);
}
`,
  gl: /* glsl */ `
vec4 effect(vec2 uv) {
  vec2 source = vec2(uBeam.x, 1.0 - uBeam.y);
  vec2 away = uv - source;
  float far = 1.0;
  vec3 total = vec3(0.0);
  float weight = 0.0;
  for (int tap = 0; tap < ${READS}; tap++) {
    float share = 1.0 - float(tap) * ${(fade / TAPS).toFixed(DIGITS)};
    total += sampleColor(clamp(source + away * far, vec2(0.001), vec2(0.999))).rgb * share;
    weight += share;
    far *= ${stride.toFixed(DIGITS)};
  }
  return vec4(total / weight, 1.0);
}
`,
});

const LAY: EffectFragment = {
  gpu: /* wgsl */ `
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let seen = sampleColor(uv);
  let air = mix(1.0, 0.3, smoothstep(58.0, 70.0, linearDepth(sampleDepth(uv))));
  return vec4<f32>(seen.rgb + sampleColor2(uv).rgb * fx.uBeam.z * air, seen.a);
}
`,
  gl: /* glsl */ `
vec4 effect(vec2 uv) {
  vec4 seen = sampleColor(uv);
  float air = mix(1.0, 0.3, smoothstep(58.0, 70.0, linearDepth(sampleDepth(uv))));
  return vec4(seen.rgb + sampleColor2(uv).rgb * uBeam.z * air, seen.a);
}
`,
};

const QUARTER = 0.25;
/** How far off the picture's edge the source may be, as a share of the picture, before its shafts are gone. */
const OFF_EDGE = 0.35;

/** Light streaming out from a source, past what stands in front of it. */
export default class ShaftsEffect extends PostEffect {
  protected override readonly uniforms = new UniformGroup({
    uBeam: { value: new Float32Array([0, 0, 0, 0]), type: "vec4<f32>" },
  });

  /** Sets where on the picture the light comes from, how strongly it streams, and whether it's a thing within the scene. */
  setSource(
    [across, down]: readonly [number, number],
    { strength, within }: { strength: number; within: boolean },
  ) {
    const off = Math.max(-across, across - 1, -down, down - 1, 0);
    const lanes = [across, down, strength * Math.max(0, 1 - off / OFF_EDGE), within ? 1 : 0];
    for (const [lane, value] of lanes.entries())
      this.writeLane(this.uniforms, "uBeam", lane, value);
  }

  public override build(graph: RenderGraph, io: EffectIO): void {
    const quarter = (label: string) =>
      graph.createColor({ resolution: QUARTER, format: "rgba16float", label });
    const [kept, strides, filled] = [
      quarter("shafts:kept"),
      quarter("shafts:strides"),
      quarter("shafts:filled"),
    ];
    const { renderer } = io;
    const { uniforms } = this;
    graph.addPass(
      new FullscreenPass({
        renderer,
        label: "shafts:keep",
        fragment: KEEP,
        uniforms,
        reads: { color: io.input, depth: graph.sceneDepth },
        writes: kept,
      }),
    );
    graph.addPass(
      new FullscreenPass({
        renderer,
        label: "shafts:strides",
        fragment: draw(STRIDE, FADE),
        uniforms,
        reads: { color: kept },
        writes: strides,
      }),
    );
    graph.addPass(
      new FullscreenPass({
        renderer,
        label: "shafts:fill",
        fragment: draw(STRIDE ** (1 / TAPS), 0),
        uniforms,
        reads: { color: strides },
        writes: filled,
      }),
    );
    graph.addPass(
      new FullscreenPass({
        renderer,
        label: "shafts:lay",
        fragment: LAY,
        uniforms,
        reads: { color: io.input, color2: filled, depth: graph.sceneDepth },
        writes: io.output,
      }),
    );
  }
}
