/* eslint-disable @typescript-eslint/no-magic-numbers, new-cap */
import {
  abs,
  atan,
  clamp,
  dot,
  float,
  If,
  length,
  Loop,
  max,
  mix,
  normalize,
  pow,
  sin,
  smoothstep,
  vec3,
} from "three/tsl";
import type { Node } from "three/webgpu";
import type { SplatUniforms } from "./splatUniforms";

/*
 * Painterly 3D lighting for splats:
 *   - wrap lighting with analytical soft shadows cast by the 4 party members
 *   - chromatic terminators (warm light shifts shadow edge cool; cool light shifts warm)
 *   - grazing Fresnel rim light so silhouettes pop against dark caves
 *   - light-warped Van Gogh flow-field swirl near strong lights
 *   - reactive brightening on environmental glows when the scouting wisp passes near
 */

export interface ShadeSplatSpec {
  at: Node<"vec3">;
  facing: Node<"vec3">;
  tint: Node<"vec3">;
  glow: Node<"float">;
  light: Node<"int">;
  brightness: Node<"float">;
  lights: number;
  u: SplatUniforms;
}

/** Computes linear lit colour and local flow-field swirl deflection for one splat. */
export function shadeSplat({
  at,
  facing,
  tint,
  glow,
  light,
  brightness,
  lights,
  u,
}: ShadeSplatSpec) {
  const shade = vec3(0).toVar();
  const flowBend = float(0).toVar();

  If(glow.greaterThan(0.5), () => {
    shade.assign(tint.mul(brightness));
    If(light.greaterThanEqual(0), () => {
      shade.mulAssign(u.lightTint.element(light));
    }).Else(() => {
      // Environmental glows (mushrooms, crystals, fireflies) softly brighten when the wisp passes near.
      const nearWisp = smoothstep(5.5, 0.8, length(u.wispAt.sub(at)));
      shade.mulAssign(float(1).add(nearWisp.mul(0.55)));
    });
  }).Else(() => {
    const normal = normalize(facing);
    const lit = vec3(u.ambient).toVar();
    Loop(lights, ({ i }) => {
      const toLight = u.lightAt.element(i).sub(at);
      const distance = max(length(toLight), 0.001);
      const lightDir = toLight.div(distance);
      const wrap = max(0, dot(normal, lightDir).add(0.45).div(1.45));
      const falloff = max(0, float(1).sub(distance.div(u.lightReach.element(i))));
      const atten = pow(falloff, 2.2);

      // Analytical soft shadow cast by the four party members onto walls and floor.
      const shadow = float(1).toVar();
      Loop(4, ({ i: member }) => {
        const toParty = u.partyAt.element(member).sub(at);
        const along = dot(toParty, lightDir);
        If(along.greaterThan(0.35).and(along.lessThan(distance.sub(0.35))), () => {
          const perp = length(toParty.sub(lightDir.mul(along)));
          shadow.mulAssign(mix(0.28, 1, smoothstep(0.26, 0.68, perp)));
        });
      });

      const lightCol = u.lightColour.element(i).mul(u.flicker.element(i));
      // Chromatic terminator: warm torchlight cools shadow edges toward violet; cool light warms them.
      const luma = max(dot(lightCol, vec3(0.3, 0.59, 0.11)), 0.01);
      const warmth = clamp(lightCol.r.sub(lightCol.b).div(luma), -1, 1);
      const terminator = smoothstep(0, 0.42, wrap).mul(smoothstep(0.9, 0.32, wrap));
      const chroma = vec3(warmth.mul(-0.07), warmth.mul(-0.03), warmth.mul(0.14))
        .mul(terminator)
        .mul(luma);

      lit.addAssign(lightCol.mul(wrap).add(chroma).mul(atten).mul(shadow));
      // Light-warped Van Gogh swirl around nearby lights.
      flowBend.addAssign(
        atten.mul(0.35).mul(sin(atan(toLight.y, toLight.x).add(u.time.mul(0.45)))),
      );
    });

    // Grazing Fresnel rim light so character and rock silhouettes catch backlight cleanly.
    const viewDir = normalize(u.cameraPos.sub(at));
    const rim = pow(clamp(float(1).sub(abs(dot(normal, viewDir))), 0, 1), 3);
    shade.assign(tint.mul(lit).mul(float(1).add(rim.mul(0.55))));
  });

  return { shade, flowBend };
}
