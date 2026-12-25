import { Mesh, NearestFilter, Scene, ShaderMaterial, WebGLRenderTarget } from "three";
import type { OrthographicCamera, PlaneGeometry, WebGLRenderer } from "three";
import { figureHeight } from "../../figure";
import { FLAT, NUMBERS, OVER } from "./blending";
import type { Lit } from "./figures";

/** How high what's drawn at each pixel stands: the floor, or the top of a token's figure. */
export default class HeightMap {
  readonly target = new WebGLRenderTarget(1, 1, {
    ...NUMBERS,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
  });
  private readonly scene = new Scene();
  private readonly meshes: Mesh<PlaneGeometry, ShaderMaterial>[] = [];

  private readonly quad: PlaneGeometry;

  constructor(quad: PlaneGeometry) {
    this.quad = quad;
  }

  draw(renderer: WebGLRenderer, camera: OrthographicCamera, { figures, cell }: Lit) {
    while (this.meshes.length < figures.length) {
      const mesh = new Mesh(
        this.quad,
        new ShaderMaterial({
          ...FLAT,
          ...OVER,
          uniforms: { map: { value: null }, uHeight: { value: 0 } },
          vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
          fragmentShader: /* glsl */ `
varying vec2 vUv;
uniform sampler2D map;
uniform float uHeight;
void main() {
  float a = texture2D(map, vUv).a;
  gl_FragColor = vec4(uHeight * a, 0.0, 0.0, a);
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
      mesh.position.set(picture.mesh.position.x, picture.mesh.position.y, 0);
      mesh.rotation.copy(picture.mesh.rotation);
      mesh.scale.copy(picture.mesh.scale);
      mesh.renderOrder = index;
      mesh.material.uniforms["map"]!.value = picture.texture;
      mesh.material.uniforms["uHeight"]!.value = figure.base + figureHeight(figure.size, cell);
    }
    renderer.setClearColor(0x00_00_00, 0);
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, camera);
  }

  dispose() {
    this.target.dispose();
    for (const mesh of this.meshes) mesh.material.dispose();
  }
}
