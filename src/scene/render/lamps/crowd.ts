import {
  Color,
  CubeCamera,
  CustomBlending,
  DoubleSide,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  MinEquation,
  OneFactor,
  Scene,
  ShaderMaterial,
  Vector2,
} from "three";
import type { WebGLCubeRenderTarget, WebGLRenderer } from "three";
import { figureHeight } from "../../figure";
import { radiusOf } from "./figures";
import type { Figure, LampPlace } from "./figures";

/** The most figures one lamp shadows. */
const MAX_FIGURES = 256;
/** A figure from the side, as wide and as tall as 1: straight, with a rounded top. */
const PROFILE = [
  { out: 1, up: 0 },
  { out: 1, up: 0.6 },
  { out: 0.94, up: 0.76 },
  { out: 0.78, up: 0.89 },
  { out: 0.5, up: 0.97 },
  { out: 0, up: 1 },
];
/** How many sides a figure has, close enough to round. */
const SIDES = 32;
/** How much nearer than the nearest figure, and further than the lamp's range, its views reach. */
const CLEARANCE = 4;

/** What a lamp's views are drawn from, of and into. */
export interface LampView {
  from: LampPlace;
  range: number;
  nearest: number;
  figures: Figure[];
  into: WebGLCubeRenderTarget;
}

/** The figures, as a lamp's views see them: how far off each one is. */
export default class Crowd {
  private readonly scene = new Scene();
  private readonly uniforms = {
    uFrom: { value: [0, 0, 0] },
    uRange: { value: 1 },
  };
  private readonly mesh = new InstancedMesh(
    new LatheGeometry(
      PROFILE.map(({ out, up }) => new Vector2(out, up)),
      SIDES,
    ).rotateX(Math.PI / 2),
    new ShaderMaterial({
      uniforms: this.uniforms,
      side: DoubleSide,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      // The nearest wins, without a depth buffer for every view.
      blending: CustomBlending,
      blendEquation: MinEquation,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      vertexShader: /* glsl */ `
varying vec3 vPlace;
void main() {
  vec4 place = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vPlace = place.xyz;
  gl_Position = projectionMatrix * viewMatrix * place;
}`,
      fragmentShader: /* glsl */ `
varying vec3 vPlace;
uniform vec3 uFrom;
uniform float uRange;
void main() {
  gl_FragColor = vec4(distance(vPlace, uFrom) / uRange);
}`,
    }),
    MAX_FIGURES,
  );

  constructor() {
    this.mesh.frustumCulled = false;
    // Where there's no figure, it's as far as can be.
    this.scene.background = new Color(1, 1, 1);
    this.scene.add(this.mesh);
  }

  look(renderer: WebGLRenderer, view: LampView, cell: number) {
    const { from, figures } = view;
    this.mesh.count = Math.min(figures.length, MAX_FIGURES);
    for (const [index, f] of figures.slice(0, MAX_FIGURES).entries()) {
      const r = radiusOf(f);
      this.mesh.setMatrixAt(
        index,
        new Matrix4().makeScale(r, r, figureHeight(f.size, cell)).setPosition(f.x, -f.y, f.base),
      );
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.uniforms.uFrom.value = [from.x, -from.y, from.height];
    this.uniforms.uRange.value = view.range;
    const camera = new CubeCamera(view.nearest / CLEARANCE, view.range * CLEARANCE, view.into);
    camera.position.set(from.x, -from.y, from.height);
    camera.update(renderer, this.scene);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
