import { GLSL3, Mesh, ShaderMaterial, Vector2 } from "three";
import type { PlaneGeometry, Texture } from "three";
import { toScreen } from "../../camera";
import { MAX_LEAN } from "../../relief";
import { FLAT, OVER } from "./blending";
import type { Lit } from "./figures";

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragmentShader = /* glsl */ `
layout(location = 0) out vec4 light;
layout(location = 1) out vec4 wash;
varying vec2 vUv;
uniform sampler2D map;
// How high what's at each pixel is drawn as being (heightMap.ts).
uniform sampler2D uHeights;
uniform vec2 uPixels;
uniform vec2 uSize;
uniform vec2 uMiddle;
uniform float uSlope;
uniform float uLift;

void main() {
  float height = texture2D(uHeights, gl_FragCoord.xy / uPixels).g;
  vec2 screen = vec2(vUv.x, 1.0 - vUv.y) * uSize;
  // Where what's drawn here really is (traceBack in relief.ts).
  vec2 at = uMiddle + (screen + vec2(0.0, height * uLift) - uMiddle) / (1.0 + min(${String(MAX_LEAN)}, height * uSlope));
  light = vec4(texture2D(map, vec2(at.x / uSize.x, 1.0 - at.y / uSize.y)).a);
  wash = vec4(0.0);
}`;

/**
 * What's lit whatever the lamps do, added to their light. It's drawn as if
 * it were all on the floor, so what's higher up is lit by where it really is,
 * not by where it shows.
 */
export default class LitCut {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;

  constructor(quad: PlaneGeometry) {
    this.mesh = new Mesh(
      quad,
      new ShaderMaterial({
        ...FLAT,
        ...OVER,
        glslVersion: GLSL3,
        uniforms: {
          map: { value: null },
          uHeights: { value: null },
          uPixels: { value: new Vector2() },
          uSize: { value: new Vector2() },
          uMiddle: { value: new Vector2() },
          uSlope: { value: 0 },
          uLift: { value: 0 },
        },
        vertexShader,
        fragmentShader,
      }),
    );
  }

  /** Lay it over the view, by the heights drawn in `heights`. */
  follow({ lit, size, camera, ground }: Lit, heights: { texture: Texture; pixels: Vector2 }) {
    this.mesh.visible = lit !== null;
    if (!lit) return;
    const middle = toScreen(camera, ground.middle);
    const u = this.mesh.material.uniforms;
    u["map"]!.value = lit;
    u["uHeights"]!.value = heights.texture;
    u["uPixels"]!.value = heights.pixels;
    u["uSize"]!.value = new Vector2(size.width, size.height);
    u["uMiddle"]!.value = new Vector2(middle.x, middle.y);
    u["uSlope"]!.value = ground.slope;
    u["uLift"]!.value = ground.lift;
  }

  dispose() {
    this.mesh.material.dispose();
  }
}
