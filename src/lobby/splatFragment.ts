/* eslint-disable @typescript-eslint/no-magic-numbers, new-cap */
import {
  clamp,
  Discard,
  dot,
  exp,
  float,
  Fn,
  If,
  mix,
  smoothstep,
  texture,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import type { DataTexture } from "three/webgpu";
import { BRUSHES } from "./brushAtlas";
import { passed } from "./splatShaders";

/*
 * Fragment stage for the splat cloud (splatCloud.ts): soft Gaussian glows,
 * and RGBA loaded-brush strokes carrying two subtly shifted pigments side by
 * side (optical mixing) plus raised impasto ridge catchlights.
 */

/** The colour of a point on a splat's quad, premultiplied: a glow adds light, a stroke covers. */
function splatFragment(brushes: DataTexture) {
  return Fn(() => {
    // While it's being painted in, the stroke's tip sweeps along it.
    const painted = float(1).toVar();
    If(passed.stroke.lessThan(1), () => {
      const tip = passed.stroke.mul(2.3).sub(1.15);
      painted.assign(float(1).sub(smoothstep(tip.sub(0.12), tip.add(0.12), passed.major)));
    });
    const result = vec4(0).toVar();
    If(passed.glow.greaterThan(0.5), () => {
      const alpha = passed.colour.a
        .mul(exp(dot(passed.offset, passed.offset).mul(-0.5)))
        .mul(painted);
      Discard(alpha.lessThan(1 / 255));
      result.assign(vec4(passed.colour.rgb.mul(alpha), 0));
    }).Else(() => {
      const cell = passed.offset.mul(0.5).add(0.5);
      const uv = vec2(passed.brush.add(clamp(cell.x, 0, 1)).div(BRUSHES), cell.y);
      const sampled = texture(brushes, uv);
      const alpha = passed.colour.a.mul(sampled.r).mul(painted);
      Discard(alpha.lessThan(1 / 255));
      // Two-pigment loaded brush: subtle warm/cool partner hue streaked along bristles.
      const base = passed.colour.rgb;
      const warmPartner = vec3(
        base.r.mul(1.07).add(base.g.mul(0.03)),
        base.g.mul(1.01),
        base.b.mul(0.93).add(base.r.mul(0.02)),
      );
      const coolPartner = vec3(
        base.r.mul(0.93),
        base.g.mul(0.99).add(base.b.mul(0.03)),
        base.b.mul(1.08),
      );
      const broken = mix(coolPartner, warmPartner, sampled.g);
      // Impasto ridge catchlight along raised paint grooves.
      const impasto = float(1).add(sampled.b.sub(0.5).mul(0.24));
      result.assign(vec4(broken.mul(impasto).mul(alpha), alpha));
    });
    return result;
  })();
}

export default splatFragment;
