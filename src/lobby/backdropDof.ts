/* eslint-disable @typescript-eslint/no-magic-numbers, import/avoid-importing-barrel-files */
import { PostEffect } from "@pixi/3d";
import type { EffectFragment } from "@pixi/3d";
import { UniformGroup } from "pixi.js";

/*
 * Shallow depth of field for the lobby dioramas: keeps the adventuring party
 * crisp in the focal plane while softly melting distant backgrounds and very
 * near foreground elements into painterly circular bokeh, in linear HDR light
 * before bloom and the oil-paint finish.
 *
 * `uDof` is (focusDistance, focusRange, maxBlurCssPx, devicePixelRatio).
 */

const DOF: EffectFragment = {
  gpu: /* wgsl */ `
fn dofCoc(depth: f32, focus: f32, span: f32) -> f32 {
  let farBlur = smoothstep(span, span + 22.0, depth - focus);
  let nearBlur = smoothstep(span * 0.45, span * 1.15, focus - depth) * 0.8;
  return max(farBlur, nearBlur);
}

fn effect(uv: vec2<f32>) -> vec4<f32> {
  let focus = fx.uDof.x;
  let span = fx.uDof.y;
  let maxBlur = fx.uDof.z * fx.uDof.w;
  let centerDepth = linearDepth(sampleDepth(uv));
  let coc = dofCoc(centerDepth, focus, span);
  let radius = coc * maxBlur;
  let center = sampleColor(uv);
  if (radius < 0.35) {
    return center;
  }
  let texel = viewTexel();
  var acc = center.rgb;
  var weightSum = 1.0;
  for (var i = 0; i < 12; i++) {
    let fi = f32(i);
    let angle = fi * 2.3999632;
    let dist = sqrt((fi + 0.5) / 12.0) * radius;
    let offset = vec2<f32>(cos(angle), sin(angle)) * dist * texel;
    let tapUv = clamp(uv + offset, vec2<f32>(0.0), vec2<f32>(1.0));
    let tapDepth = linearDepth(sampleDepth(tapUv));
    let tapCoc = dofCoc(tapDepth, focus, span);
    let w = select(tapCoc, 1.0, tapDepth >= centerDepth - 0.8);
    acc += sampleColor(tapUv).rgb * w;
    weightSum += w;
  }
  return vec4<f32>(acc / weightSum, center.a);
}
`,
  gl: /* glsl */ `
float dofCoc(float depth, float focus, float span) {
  float farBlur = smoothstep(span, span + 22.0, depth - focus);
  float nearBlur = smoothstep(span * 0.45, span * 1.15, focus - depth) * 0.8;
  return max(farBlur, nearBlur);
}

vec4 effect(vec2 uv) {
  float focus = uDof.x;
  float span = uDof.y;
  float maxBlur = uDof.z * uDof.w;
  float centerDepth = linearDepth(sampleDepth(uv));
  float coc = dofCoc(centerDepth, focus, span);
  float radius = coc * maxBlur;
  vec4 center = sampleColor(uv);
  if (radius < 0.35) {
    return center;
  }
  vec2 texel = viewTexel();
  vec3 acc = center.rgb;
  float weightSum = 1.0;
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float angle = fi * 2.3999632;
    float dist = sqrt((fi + 0.5) / 12.0) * radius;
    vec2 offset = vec2(cos(angle), sin(angle)) * dist * texel;
    vec2 tapUv = clamp(uv + offset, vec2(0.0), vec2(1.0));
    float tapDepth = linearDepth(sampleDepth(tapUv));
    float tapCoc = dofCoc(tapDepth, focus, span);
    float w = tapDepth >= centerDepth - 0.8 ? 1.0 : tapCoc;
    acc += sampleColor(tapUv).rgb * w;
    weightSum += w;
  }
  return vec4(acc / weightSum, center.a);
}
`,
};

/** Depth-aware bokeh blur focused on the adventuring party. */
export default class DepthOfFieldEffect extends PostEffect {
  protected override readonly fragment = DOF;
  protected override readonly uniforms = new UniformGroup({
    uDof: { value: new Float32Array([8.5, 4.8, 4.5, 1]), type: "vec4<f32>" },
  });

  /** Sets the focal distance in metres (typically the camera's distance to the party). */
  setFocus(distance: number) {
    this.writeLane(this.uniforms, "uDof", 0, Math.max(2, distance));
  }

  /** Sets the device pixels per CSS pixel so bokeh radius stays consistent across displays. */
  setPixelRatio(ratio: number) {
    this.writeLane(this.uniforms, "uDof", 3, ratio);
  }
}
