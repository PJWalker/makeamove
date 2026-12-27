import { GLSL3, Mesh, ShaderMaterial, Vector2, Vector4, WebGLCubeRenderTarget } from "three";
import type { PlaneGeometry, Texture } from "three";
import { lampHeight } from "../../figure";
import { floorMatrix } from "../../floor";
import { leanOf } from "../../relief";
import { lightReach } from "../../vision";
import type { LampLight } from "../lighting";
import { packWalls, WALL_NUMBERS } from "../wallShade";
import { FLAT, NUMBERS, OVER } from "./blending";
import type { LampView } from "./crowd";
import { furthest, gap, radiusOf, topOf } from "./figures";
import type { Lit } from "./figures";
import { lampFragment, MAX_KNOWN, quadVertex } from "./lampShader";

/** The size of each of a lamp's six views, in px. */
const VIEW_SIZE = 512;
/** How many numbers a figure is to the shader, and how many hold all it's told of. */
const FIGURE_SIZE = 4;
const FIGURE_NUMBERS = MAX_KNOWN * FIGURE_SIZE;
/** How see-through a token can be before it stops casting shadows. */
const SOLID = 0.5;

/** One lamp: its light, and its views of the figures round it. */
export default class Lamp {
  private readonly uniforms = {
    uBox: { value: new Vector4() },
    uLamp: { value: new Vector4() },
    uFalloff: { value: [0, 0, 1] },
    uColour: { value: [1, 1, 1] as LampLight["colour"] },
    uWalls: { value: new Float32Array(WALL_NUMBERS) },
    uWallCount: { value: 0 },
    uDistances: { value: null as Texture | null },
    uRange: { value: 1 },
    uNearest: { value: 0 },
    uFigures: { value: new Float32Array(FIGURE_NUMBERS) },
    uFigureCount: { value: 0 },
    uHeights: { value: null as Texture | null },
    uPixels: { value: new Vector2(1, 1) },
    uMiddle: { value: new Vector2() },
    uSlope: { value: 0 },
    uRise: { value: new Vector2() },
  };
  /** Its light and its colour, wherever it reaches. */
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  private views: WebGLCubeRenderTarget | null = null;
  /** What its views were last drawn of. */
  private viewed = "";
  /** What each of them was. */
  private contents: string[] | null = null;

  constructor(quad: PlaneGeometry) {
    this.mesh = new Mesh(
      quad,
      new ShaderMaterial({
        ...FLAT,
        ...OVER,
        glslVersion: GLSL3,
        uniforms: this.uniforms,
        vertexShader: quadVertex,
        fragmentShader: lampFragment,
      }),
    );
    this.mesh.matrixAutoUpdate = false;
  }

  update(
    lamp: LampLight,
    scene: Lit,
    o: { heights: Texture; pixels: Vector2; look: (from: LampView) => string[] },
  ) {
    const u = this.uniforms;
    const { at, bright, dim } = lamp;
    const reach = lightReach(bright, dim);
    // A lamp on a token is carried, unless it's been put above or below them: it's as high over
    // the token's feet as others are over the ground, and shines round whoever carries it.
    const carriers = new Set(
      scene.figures.filter(
        (f) =>
          Math.hypot(f.x - at.x, f.y - at.y) <= radiusOf(f) &&
          (lamp.hangs || (lamp.height >= f.base && lamp.height <= topOf(f, scene.cell))),
      ),
    );
    const height = lamp.hangs
      ? Math.max(lamp.height, ...[...carriers].map((f) => f.base + lampHeight(scene.cell)))
      : lamp.height;
    const range = Math.hypot(reach, height);
    const near = scene.figures.filter(
      (f) =>
        !carriers.has(f) &&
        f.alpha >= SOLID &&
        Math.hypot(f.x - at.x, f.y - at.y) - radiusOf(f) < reach,
    );
    const from = { x: at.x, y: at.y, height };
    // Room for what's lit to lean out and lift on high ground, as far as it can.
    const { middle, slope, rise, tallest } = scene.ground;
    const top = Math.max(tallest, ...scene.figures.map((f) => f.plane));
    const most = leanOf(top, slope);
    const span = reach + most * (Math.hypot(at.x - middle.x, at.y - middle.y) + reach * 2);
    // Up the screen is never right or down across the floor.
    const box = {
      x: at.x - span + top * rise.x,
      y: at.y - span + top * rise.y,
      w: span * 2 - top * rise.x,
      h: span * 2 - top * rise.y,
    };
    u.uBox.value.set(box.x, box.y, box.w, box.h);
    u.uMiddle.value.set(middle.x, middle.y);
    u.uSlope.value = slope;
    u.uRise.value.set(rise.x, rise.y);
    u.uLamp.value.set(at.x, at.y, height, lamp.radius);
    u.uFalloff.value = [bright, dim, lamp.level];
    u.uColour.value = lamp.colour;
    u.uWallCount.value = packWalls(u.uWalls.value, at, lamp.walls);
    u.uRange.value = range;
    u.uNearest.value =
      near.length > 0 ? Math.max(1, Math.min(...near.map((f) => gap(from, f, scene.cell)))) : 0;
    u.uFigureCount.value = near.length;
    for (const [index, f] of near.slice(0, MAX_KNOWN).entries())
      u.uFigures.value.set(
        [f.x - at.x, at.y - f.y, radiusOf(f), furthest(from, f, scene.cell)],
        index * FIGURE_SIZE,
      );
    u.uHeights.value = o.heights;
    u.uPixels.value.copy(o.pixels);
    if (near.length > 0) {
      const key = [
        at.x,
        at.y,
        height,
        range,
        scene.cell,
        ...near.flatMap((f) => [f.x, f.y, f.size, f.base]),
      ].join(":");
      this.views ??= new WebGLCubeRenderTarget(VIEW_SIZE, NUMBERS);
      if (key !== this.viewed)
        this.contents = o.look({
          from,
          range,
          nearest: u.uNearest.value,
          figures: near,
          into: this.views,
          drawn: this.contents,
        });
      this.viewed = key;
    }
    u.uDistances.value = this.views?.texture ?? null;
    // The box as it lies on the floor; up is up in Three.js, but down on screen.
    const { a, b, c, d, tx, ty } = floorMatrix(scene.camera);
    const middleX = box.x + box.w / 2;
    const middleY = box.y + box.h / 2;
    const x = a * middleX + c * middleY + tx;
    const y = b * middleX + d * middleY + ty;
    // prettier-ignore
    this.mesh.matrix.set(
      a * box.w, -c * box.h, 0, x,
      -b * box.w, d * box.h, 0, -y,
      0, 0, 1, 0,
      0, 0, 0, 1,
    );
    this.mesh.matrixWorldNeedsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.material.dispose();
    this.views?.dispose();
  }
}
