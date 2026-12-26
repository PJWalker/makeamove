import { Mesh, NearestFilter, Scene, ShaderMaterial, Vector2, WebGLRenderTarget } from "three";
import type { OrthographicCamera, PlaneGeometry, WebGLRenderer } from "three";
import { FLAT, NUMBER_PAIRS, OVER } from "./blending";
import { topOf } from "./figures";
import type { Lit } from "./figures";
import GroundHeights from "./groundHeights";

/**
 * How high what's drawn at each pixel stands: the ground, or the top of a
 * token's figure. And how high it's drawn as being, which for a token is
 * where its feet are.
 */
export default class HeightMap {
  readonly target = new WebGLRenderTarget(1, 1, {
    ...NUMBER_PAIRS,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
  });
  private readonly scene = new Scene();
  private readonly grounds: GroundHeights;
  private readonly ground: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly meshes: Mesh<PlaneGeometry, ShaderMaterial>[] = [];

  private readonly quad: PlaneGeometry;

  constructor(quad: PlaneGeometry) {
    this.quad = quad;
    this.grounds = new GroundHeights(quad);
    this.ground = new Mesh(
      quad,
      new ShaderMaterial({
        ...FLAT,
        ...OVER,
        uniforms: { map: { value: this.grounds.target.texture } },
        vertexShader: /* glsl */ `
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
        fragmentShader: /* glsl */ `
uniform sampler2D map;
void main() {
  gl_FragColor = texelFetch(map, ivec2(gl_FragCoord.xy), 0);
}`,
      }),
    );
    // Under the figures, which are drawn over it in order.
    this.ground.renderOrder = -1;
    this.scene.add(this.ground);
  }

  draw(renderer: WebGLRenderer, camera: OrthographicCamera, o: { lit: Lit; pixels: Vector2 }) {
    const { figures, cell, size, ground } = o.lit;
    this.grounds.draw(renderer, camera, o);
    this.ground.visible = ground.maps.length > 0;
    this.ground.position.set(size.width / 2, -size.height / 2, 0);
    this.ground.scale.set(size.width, size.height, 1);
    this.target.setSize(o.pixels.x, o.pixels.y);
    while (this.meshes.length < figures.length) {
      const mesh = new Mesh(
        this.quad,
        new ShaderMaterial({
          ...FLAT,
          ...OVER,
          uniforms: { map: { value: null }, uHeights: { value: new Vector2() } },
          vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
          fragmentShader: /* glsl */ `
varying vec2 vUv;
uniform sampler2D map;
uniform vec2 uHeights;
void main() {
  float a = texture2D(map, vUv).a;
  gl_FragColor = vec4(uHeights * a, 0.0, a);
}`,
        }),
      );
      this.meshes.push(mesh);
      this.scene.add(mesh);
    }
    for (const [index, mesh] of this.meshes.entries()) {
      const figure = figures[index];
      mesh.visible = figure !== undefined;
      if (!figure) continue;
      const { picture } = figure;
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(picture.mesh.matrixWorld);
      mesh.renderOrder = index;
      mesh.material.uniforms["map"]!.value = picture.texture;
      mesh.material.uniforms["uHeights"]!.value = new Vector2(topOf(figure, cell), figure.plane);
    }
    renderer.setClearColor(0x00_00_00, 0);
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, camera);
  }

  dispose() {
    this.target.dispose();
    this.grounds.dispose();
    this.ground.material.dispose();
    for (const mesh of this.meshes) mesh.material.dispose();
  }
}
