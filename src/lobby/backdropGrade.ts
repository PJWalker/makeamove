import { PostEffect } from "@pixi/3d";
import type { EffectFragment } from "@pixi/3d";
import { BloomEffect } from "@pixi/3d/extras";
import PainterlyEffect from "./backdropPainterly";

/*
 * The finish on the backdrop's picture, as post effects on the view, working
 * on the colours as lit (linear light), so every scene, a sunlit forest or a
 * cave lit by one torch, ends up painted in the same range:
 *   - an exposure, from how bright the picture is overall, that brings dim
 *     scenes up and bright ones down part of the way, as a painter keys a
 *     picture without making night look like day;
 *   - light spilling from the brightest things into the air round them;
 *   - paint's colour, and the card it's printed on (backdropPainterly.ts).
 * The view then only encodes the result for the screen.
 */

/*
 * The exposure, from the average of the picture's log brightness below the
 * title (6 × 6 places), keyed to 0.2, brought 65% of the way there, and kept
 * between 0.6 and 1.5; nothing brighter than 12, even a surface a light all
 * but touches. `uv` runs down the picture, from the title at the top.
 */
const EXPOSURE: EffectFragment = {
  gpu: /* wgsl */ `
fn effect(uv: vec2<f32>) -> vec4<f32> {
  var total = 0.0;
  for (var across = 0; across < 6; across++) {
    for (var down = 0; down < 6; down++) {
      let at = vec2<f32>((f32(across) + 0.5) / 6.0, 0.3 + (f32(down) + 0.5) / 6.0 * 0.65);
      let seen = min(sampleColor(at).rgb, vec3<f32>(12.0));
      total += log(dot(seen, vec3<f32>(0.2126, 0.7152, 0.0722)) + 0.001);
    }
  }
  let average = exp(total / 36.0);
  let exposure = clamp(pow(0.2 / average, 0.65), 0.6, 1.5);
  return vec4<f32>(min(sampleColor(uv).rgb, vec3<f32>(12.0)) * exposure, 1.0);
}
`,
  gl: /* glsl */ `
vec4 effect(vec2 uv) {
  float total = 0.0;
  for (int across = 0; across < 6; across++) {
    for (int down = 0; down < 6; down++) {
      vec2 at = vec2((float(across) + 0.5) / 6.0, 0.3 + (float(down) + 0.5) / 6.0 * 0.65);
      vec3 seen = min(sampleColor(at).rgb, vec3(12.0));
      total += log(dot(seen, vec3(0.2126, 0.7152, 0.0722)) + 0.001);
    }
  }
  float average = exp(total / 36.0);
  float exposure = clamp(pow(0.2 / average, 0.65), 0.6, 1.5);
  return vec4(min(sampleColor(uv).rgb, vec3(12.0)) * exposure, 1.0);
}
`,
};

/** Brings the picture to its exposure, before the light spills. */
class ExposureEffect extends PostEffect {
  protected override readonly fragment = EXPOSURE;
}

/** The passes that finish the backdrop's picture, in order, and the last, to set as the canvas changes. */
export default function backdropGrade() {
  const painterly = new PainterlyEffect();
  return {
    passes: [
      new ExposureEffect(),
      new BloomEffect({ threshold: 0.9, intensity: 1, radius: 0.85 }),
      painterly,
    ],
    painterly,
  };
}
