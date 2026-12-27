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
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  Vector2,
} from "three";
import type { WebGLCubeRenderTarget, WebGLRenderer } from "three";
import mayShow from "../../cubeFaces";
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
  /** What each of its views, one for each side of a cube, was last drawn of; null before they're drawn. */
  drawn: readonly string[] | null;
}

/** The sides of a cube, in the order of its views: which way is along each, across, up the map, then up. */
const SIDES_OF_CUBE = [0, 1, 2].flatMap((axis) => [
  { axis, way: 1 },
  { axis, way: -1 },
]);
/** How much more room figures are given in deciding which views they may be in, for rounding. */
const ROOM = 1.01;

/** What each of a lamp's views of `figures` is drawn of; empty where there's nothing in it. */
function contentsOf(figures: readonly Figure[], view: LampView, cell: number): string[] {
  const { from, range } = view;
  const boxes = figures.map((f) => {
    const half = figureHeight(f.size, cell) / 2;
    const r = radiusOf(f) * ROOM;
    return {
      middle: [f.x - from.x, from.y - f.y, f.base + half - from.height],
      reach: [r, r, half * ROOM],
      key: [f.x, f.y, f.size, f.base].join(":"),
    };
  });
  return SIDES_OF_CUBE.map(({ axis, way }) => {
    const inView = boxes.filter(({ middle, reach }) =>
      middle.every(
        (across, other) =>
          other === axis || mayShow(middle[axis]! * way + reach[axis]!, across, reach[other]!),
      ),
    );
    if (inView.length === 0) return "";
    return [from.x, from.y, from.height, range, cell, ...inView.map((box) => box.key)].join("|");
  });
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

  /** Draw a lamp's views, but for those that look as they did. What each is drawn of. */
  look(renderer: WebGLRenderer, view: LampView, cell: number): string[] {
    const { from, drawn, into } = view;
    const figures = view.figures.slice(0, MAX_FIGURES);
    this.mesh.count = figures.length;
    for (const [index, f] of figures.entries()) {
      const r = radiusOf(f);
      this.mesh.setMatrixAt(
        index,
        new Matrix4().makeScale(r, r, figureHeight(f.size, cell)).setPosition(f.x, -f.y, f.base),
      );
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.uniforms.uFrom.value = [from.x, -from.y, from.height];
    this.uniforms.uRange.value = view.range;
    const camera = new CubeCamera(view.nearest / CLEARANCE, view.range * CLEARANCE, into);
    camera.position.set(from.x, -from.y, from.height);
    camera.updateMatrixWorld();
    camera.coordinateSystem = renderer.coordinateSystem;
    camera.updateCoordinateSystem();
    const contents = contentsOf(figures, view, cell);
    for (const [side, one] of camera.children.entries()) {
      if (!(one instanceof PerspectiveCamera)) continue;
      if (drawn?.[side] === contents[side]) continue;
      renderer.setRenderTarget(into, side);
      renderer.render(this.scene, one);
    }
    return contents;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
