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
 * Uses an 8-tap Vogel disk rotated by interleaved gradient noise to eliminate
 * discrete-sample ringing, with subtle highlight-weighted bokeh so fireflies,
 * sparks, and distant lanterns bloom into luminous circular discs.
 *
 * `uDof` is (focusDistance, focusRange, maxBlurCssPx, devicePixelRatio).
 */

const DOF: EffectFragment = {
  gpu: /* wgsl */ `
const DOF_TAPS = array<vec2<f32>, 8>(
  vec2<f32>(0.2500, 0.0000),
  vec2<f32>(-0.3195, 0.2924),
  vec2<f32>(0.0489, -0.5569),
  vec2<f32>(0.4283, 0.5042),
  vec2<f32>(-0.7455, -0.0823),
  vec2<f32>(0.6507, -0.5135),
  vec2<f32>(-0.1780, 0.8836),
  vec2<f32>(-0.5172, -0.8185)
);

fn dofIgn(px: vec2<f32>) -> f32 {
  return fract(52.9829189 * fract(dot(px, vec2<f32>(0.06711056, 0.00583715))));
}

fn dofCoc(depth: f32, focus: f32, span: f32) -> f32 {
  let farBlur = smoothstep(span, span + 22.0, depth - focus);
  let nearBlur = smoothstep(span * 0.45, span * 1.15, focus - depth) * 0.8;
  return max(farBlur, nearBlur);
}

fn effect(uv: vec2<f32>) -> vec4<f32> {
  let maxBlur = fx.uDof.z * fx.uDof.w;
  let center = sampleColor(uv);
  if (maxBlur < 0.35) {
    return center;
  }
  let focus = fx.uDof.x;
  let span = fx.uDof.y;
  let centerDepth = linearDepth(sampleDepth(uv));
  let coc = dofCoc(centerDepth, focus, span);
  let radius = coc * maxBlur;
  if (radius < 0.35) {
    return center;
  }
  let tex = viewTexel();
  let step = tex * radius;
  let rot = dofIgn(uv / tex) * 6.2831853;
  let ca = cos(rot);
  let sa = sin(rot);
  let luma = vec3<f32>(0.2126, 0.7152, 0.0722);
  let centerW = 1.0 + min(dot(center.rgb, luma), 4.0) * 0.18 * coc;
  var acc = center.rgb * centerW;
  var weightSum = centerW;
  for (var i = 0; i < 8; i++) {
    let t = DOF_TAPS[i];
    let rt = vec2<f32>(t.x * ca - t.y * sa, t.x * sa + t.y * ca);
    let tapUv = clamp(uv + rt * step, vec2<f32>(0.0), vec2<f32>(1.0));
    let tapDepth = linearDepth(sampleDepth(tapUv));
    let tapCoc = dofCoc(tapDepth, focus, span);
    let tapCol = sampleColor(tapUv).rgb;
    let depthW = select(tapCoc, 1.0, tapDepth >= centerDepth - 0.8);
    let bokehW = 1.0 + min(dot(tapCol, luma), 4.0) * 0.22 * tapCoc;
    let w = depthW * bokehW;
    acc += tapCol * w;
    weightSum += w;
  }
  return vec4<f32>(acc / weightSum, center.a);
}
`,
  gl: /* glsl */ `
const vec2 DOF_TAPS[8] = vec2[8](
  vec2(0.2500, 0.0000),
  vec2(-0.3195, 0.2924),
  vec2(0.0489, -0.5569),
  vec2(0.4283, 0.5042),
  vec2(-0.7455, -0.0823),
  vec2(0.6507, -0.5135),
  vec2(-0.1780, 0.8836),
  vec2(-0.5172, -0.8185)
);

float dofIgn(vec2 px) {
  return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715))));
}

float dofCoc(float depth, float focus, float span) {
  float farBlur = smoothstep(span, span + 22.0, depth - focus);
  float nearBlur = smoothstep(span * 0.45, span * 1.15, focus - depth) * 0.8;
  return max(farBlur, nearBlur);
}

vec4 effect(vec2 uv) {
  float maxBlur = uDof.z * uDof.w;
  vec4 center = sampleColor(uv);
  if (maxBlur < 0.35) {
    return center;
  }
  float focus = uDof.x;
  float span = uDof.y;
  float centerDepth = linearDepth(sampleDepth(uv));
  float coc = dofCoc(centerDepth, focus, span);
  float radius = coc * maxBlur;
  if (radius < 0.35) {
    return center;
  }
  vec2 tex = viewTexel();
  vec2 step = tex * radius;
  float rot = dofIgn(uv / tex) * 6.2831853;
  float ca = cos(rot);
  float sa = sin(rot);
  vec3 luma = vec3(0.2126, 0.7152, 0.0722);
  float centerW = 1.0 + min(dot(center.rgb, luma), 4.0) * 0.18 * coc;
  vec3 acc = center.rgb * centerW;
  float weightSum = centerW;
  for (int i = 0; i < 8; i++) {
    vec2 t = DOF_TAPS[i];
    vec2 rt = vec2(t.x * ca - t.y * sa, t.x * sa + t.y * ca);
    vec2 tapUv = clamp(uv + rt * step, vec2(0.0), vec2(1.0));
    float tapDepth = linearDepth(sampleDepth(tapUv));
    float tapCoc = dofCoc(tapDepth, focus, span);
    vec3 tapCol = sampleColor(tapUv).rgb;
    float depthW = tapDepth >= centerDepth - 0.8 ? 1.0 : tapCoc;
    float bokehW = 1.0 + min(dot(tapCol, luma), 4.0) * 0.22 * tapCoc;
    float w = depthW * bokehW;
    acc += tapCol * w;
    weightSum += w;
  }
  return vec4(acc / weightSum, center.a);
}
`,
};

/** Depth-aware painterly bokeh blur focused on the adventuring party. */
export default class DepthOfFieldEffect extends PostEffect {
  protected override readonly fragment = DOF;
  protected override readonly uniforms = new UniformGroup({
    uDof: { value: new Float32Array([8.5, 4.8, 0, 1]), type: "vec4<f32>" },
  });

  /** Sets the focal distance in metres (typically the camera's distance to the party). */
  setFocus(distance: number) {
    this.writeLane(this.uniforms, "uDof", 0, Math.max(2, distance));
  }

  /** Sets the depth-of-field sharp focus range in metres (default 4.8). */
  setRange(range: number) {
    this.writeLane(this.uniforms, "uDof", 1, Math.max(0.5, range));
  }

  /** Sets the maximum bokeh blur radius in CSS pixels (0 disables blur; default 4.5). */
  setBlur(blurCssPx: number) {
    this.writeLane(this.uniforms, "uDof", 2, Math.max(0, blurCssPx));
  }

  /** Sets the device pixels per CSS pixel so bokeh radius stays consistent across displays. */
  setPixelRatio(ratio: number) {
    this.writeLane(this.uniforms, "uDof", 3, ratio);
  }
}
