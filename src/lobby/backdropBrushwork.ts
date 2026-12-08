/* eslint-disable import/avoid-importing-barrel-files */
import { FullscreenPass } from "@pixi/3d";
import type { ColorHandle, EffectFragment, EffectIO, RenderGraph } from "@pixi/3d";

/*
 * Half-resolution Di Zenzo colour structure tensor and tangent flow field for
 * contour-following anisotropic oil brushwork (backdropPainterly.ts):
 *   1. Di Zenzo colour structure tensor on perceptually compressed RGB, so
 *      chromatic edges guide brush direction just as well as luminance edges.
 *   2. Separable Gaussian blur of the tensor at half resolution, solving the
 *      2x2 eigenproblem on the vertical pass to yield a smooth tangent flow
 *      field (cosPhi, sinPhi), local anisotropy, and edge strength.
 */

const TENSOR: EffectFragment = {
  gpu: /* wgsl */ `
fn compress(c: vec3<f32>) -> vec3<f32> {
  let clamped = max(c, vec3<f32>(0.0));
  return clamped / (vec3<f32>(1.0) + clamped);
}

fn effect(uv: vec2<f32>) -> vec4<f32> {
  let step = inputTexel();
  let c00 = compress(sampleColor(uv + vec2<f32>(-step.x, -step.y)).rgb);
  let c10 = compress(sampleColor(uv + vec2<f32>(0.0, -step.y)).rgb);
  let c20 = compress(sampleColor(uv + vec2<f32>(step.x, -step.y)).rgb);
  let c01 = compress(sampleColor(uv + vec2<f32>(-step.x, 0.0)).rgb);
  let c21 = compress(sampleColor(uv + vec2<f32>(step.x, 0.0)).rgb);
  let c02 = compress(sampleColor(uv + vec2<f32>(-step.x, step.y)).rgb);
  let c12 = compress(sampleColor(uv + vec2<f32>(0.0, step.y)).rgb);
  let c22 = compress(sampleColor(uv + vec2<f32>(step.x, step.y)).rgb);

  let gx = (c20 + 2.0 * c21 + c22 - c00 - 2.0 * c01 - c02) * 0.25;
  let gy = (c02 + 2.0 * c12 + c22 - c00 - 2.0 * c10 - c20) * 0.25;

  return vec4<f32>(dot(gx, gx), dot(gy, gy), dot(gx, gy), 1.0);
}
`,
  gl: /* glsl */ `
vec3 compress(vec3 c) {
  vec3 clamped = max(c, vec3(0.0));
  return clamped / (vec3(1.0) + clamped);
}

vec4 effect(vec2 uv) {
  vec2 step = inputTexel();
  vec3 c00 = compress(sampleColor(uv + vec2(-step.x, -step.y)).rgb);
  vec3 c10 = compress(sampleColor(uv + vec2(0.0, -step.y)).rgb);
  vec3 c20 = compress(sampleColor(uv + vec2(step.x, -step.y)).rgb);
  vec3 c01 = compress(sampleColor(uv + vec2(-step.x, 0.0)).rgb);
  vec3 c21 = compress(sampleColor(uv + vec2(step.x, 0.0)).rgb);
  vec3 c02 = compress(sampleColor(uv + vec2(-step.x, step.y)).rgb);
  vec3 c12 = compress(sampleColor(uv + vec2(0.0, step.y)).rgb);
  vec3 c22 = compress(sampleColor(uv + vec2(step.x, step.y)).rgb);

  vec3 gx = (c20 + 2.0 * c21 + c22 - c00 - 2.0 * c01 - c02) * 0.25;
  vec3 gy = (c02 + 2.0 * c12 + c22 - c00 - 2.0 * c10 - c20) * 0.25;

  return vec4(dot(gx, gx), dot(gy, gy), dot(gx, gy), 1.0);
}
`,
};

const TENSOR_BLUR_X: EffectFragment = {
  gpu: /* wgsl */ `
const GAUSS = array<f32, 4>(0.2146, 0.1899, 0.1315, 0.0713);

fn effect(uv: vec2<f32>) -> vec4<f32> {
  let step = vec2<f32>(texel().x * 1.5, 0.0);
  var sum = sampleColor(uv).rgb * GAUSS[0];
  for (var i = 1; i < 4; i++) {
    let off = step * f32(i);
    sum += (sampleColor(uv + off).rgb + sampleColor(uv - off).rgb) * GAUSS[i];
  }
  return vec4<f32>(sum, 1.0);
}
`,
  gl: /* glsl */ `
const float GAUSS[4] = float[4](0.2146, 0.1899, 0.1315, 0.0713);

vec4 effect(vec2 uv) {
  vec2 step = vec2(texel().x * 1.5, 0.0);
  vec3 sum = sampleColor(uv).rgb * GAUSS[0];
  for (int i = 1; i < 4; i++) {
    vec2 off = step * float(i);
    sum += (sampleColor(uv + off).rgb + sampleColor(uv - off).rgb) * GAUSS[i];
  }
  return vec4(sum, 1.0);
}
`,
};

const TENSOR_FLOW_Y: EffectFragment = {
  gpu: /* wgsl */ `
const GAUSS = array<f32, 4>(0.2146, 0.1899, 0.1315, 0.0713);

fn effect(uv: vec2<f32>) -> vec4<f32> {
  let step = vec2<f32>(0.0, texel().y * 1.5);
  var t = sampleColor(uv).rgb * GAUSS[0];
  for (var i = 1; i < 4; i++) {
    let off = step * f32(i);
    t += (sampleColor(uv + off).rgb + sampleColor(uv - off).rgb) * GAUSS[i];
  }
  let e = t.x;
  let g = t.y;
  let f = t.z;
  let diff = e - g;
  let disc = sqrt(diff * diff + 4.0 * f * f);
  let l1 = 0.5 * (e + g + disc);
  let l2 = 0.5 * (e + g - disc);
  // Tangent vector runs along the edge (perpendicular to the gradient).
  var tangent = vec2<f32>(0.866, 0.5);
  if (disc > 1e-6) {
    let gradAngle = 0.5 * atan2(2.0 * f, diff);
    tangent = vec2<f32>(-sin(gradAngle), cos(gradAngle));
  }
  let anisotropy = clamp((l1 - l2) / (l1 + l2 + 0.0002), 0.0, 1.0);
  let edge = clamp(sqrt(max(l1, 0.0)) * 4.0, 0.0, 1.0);
  return vec4<f32>(tangent.x, tangent.y, anisotropy, edge);
}
`,
  gl: /* glsl */ `
const float GAUSS[4] = float[4](0.2146, 0.1899, 0.1315, 0.0713);

vec4 effect(vec2 uv) {
  vec2 step = vec2(0.0, texel().y * 1.5);
  vec3 t = sampleColor(uv).rgb * GAUSS[0];
  for (int i = 1; i < 4; i++) {
    vec2 off = step * float(i);
    t += (sampleColor(uv + off).rgb + sampleColor(uv - off).rgb) * GAUSS[i];
  }
  float e = t.x;
  float g = t.y;
  float f = t.z;
  float diff = e - g;
  float disc = sqrt(diff * diff + 4.0 * f * f);
  float l1 = 0.5 * (e + g + disc);
  float l2 = 0.5 * (e + g - disc);
  vec2 tangent = vec2(0.866, 0.5);
  if (disc > 1e-6) {
    float gradAngle = 0.5 * atan(2.0 * f, diff);
    tangent = vec2(-sin(gradAngle), cos(gradAngle));
  }
  float anisotropy = clamp((l1 - l2) / (l1 + l2 + 0.0002), 0.0, 1.0);
  float edge = clamp(sqrt(max(l1, 0.0)) * 4.0, 0.0, 1.0);
  return vec4(tangent.x, tangent.y, anisotropy, edge);
}
`,
};

/** Adds the half-resolution structure tensor & eigen-tangent flow passes, returning the flow texture handle. */
export default function addStructureFlowPasses(graph: RenderGraph, io: EffectIO): ColorHandle {
  const tensor = graph.createColor({
    resolution: 0.5,
    format: "rgba16float",
    label: "brushwork:tensor",
  });
  const blurred = graph.createColor({
    resolution: 0.5,
    format: "rgba16float",
    label: "brushwork:blurX",
  });
  const flow = graph.createColor({
    resolution: 0.5,
    format: "rgba16float",
    label: "brushwork:flow",
  });

  graph.addPass(
    new FullscreenPass({
      renderer: io.renderer,
      label: "brushwork:tensor",
      fragment: TENSOR,
      reads: { color: io.input },
      writes: tensor,
    }),
  );
  graph.addPass(
    new FullscreenPass({
      renderer: io.renderer,
      label: "brushwork:blurX",
      fragment: TENSOR_BLUR_X,
      reads: { color: tensor },
      writes: blurred,
    }),
  );
  graph.addPass(
    new FullscreenPass({
      renderer: io.renderer,
      label: "brushwork:flow",
      fragment: TENSOR_FLOW_Y,
      reads: { color: blurred },
      writes: flow,
    }),
  );
  return flow;
}
