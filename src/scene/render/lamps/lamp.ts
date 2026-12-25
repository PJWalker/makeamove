import { Mesh, ShaderMaterial, Vector2, Vector4, WebGLCubeRenderTarget } from "three";
import type { PlaneGeometry, Texture } from "three";
import { lampHeight } from "../../figure";
import { lightReach } from "../../vision";
import type { LampLight } from "../lighting";
import { packWalls, WALL_NUMBERS } from "../wallShade";
import { CUT, FLAT, NUMBERS, OVER } from "./blending";
import type { LampView } from "./crowd";
import { gap, radiusOf } from "./figures";
import type { Lit } from "./figures";
import { lampFragment, quadVertex } from "./lampShader";

/** The size of each of a lamp's six views, in px. */
const VIEW_SIZE = 512;
/** How see-through a token can be before it stops casting shadows. */
const SOLID = 0.5;

/** One lamp: its light, cut from the dark and washed over the map, and its views of the figures round it. */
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
    uHeights: { value: null as Texture | null },
    uPixels: { value: new Vector2(1, 1) },
  };
  readonly cut: Mesh<PlaneGeometry, ShaderMaterial>;
  readonly wash: Mesh<PlaneGeometry, ShaderMaterial>;
  private views: WebGLCubeRenderTarget | null = null;
  /** What its views were last drawn of. */
  private viewed = "";

  constructor(quad: PlaneGeometry) {
    const program = {
      ...FLAT,
      uniforms: this.uniforms,
      vertexShader: quadVertex,
      fragmentShader: lampFragment,
    };
    this.cut = new Mesh(quad, new ShaderMaterial({ ...program, ...CUT }));
    this.wash = new Mesh(quad, new ShaderMaterial({ ...program, ...OVER, defines: { WASH: "" } }));
  }

  update(
    lamp: LampLight,
    scene: Lit,
    o: { heights: Texture; pixels: Vector2; look: (from: LampView) => void },
  ) {
    const u = this.uniforms;
    const { x: cx, y: cy, zoom } = scene.camera;
    const { at, bright, dim } = lamp;
    const reach = lightReach(bright, dim);
    // A lamp on a token is carried: it's as high over the token's feet as others are over the
    // floor, and shines round whoever carries it.
    const carriers = new Set(
      scene.figures.filter((f) => Math.hypot(f.x - at.x, f.y - at.y) <= radiusOf(f)),
    );
    const height =
      lampHeight(scene.cell) + Math.max(0, ...[...carriers].map((figure) => figure.base));
    const range = Math.hypot(reach, height);
    const near = scene.figures.filter(
      (f) =>
        !carriers.has(f) &&
        f.alpha >= SOLID &&
        Math.hypot(f.x - at.x, f.y - at.y) - radiusOf(f) < reach,
    );
    const from = { x: at.x, y: at.y, height };
    u.uBox.value.set(at.x - reach, at.y - reach, reach * 2, reach * 2);
    u.uLamp.value.set(at.x, at.y, height, lamp.radius);
    u.uFalloff.value = [bright, dim, lamp.level];
    u.uColour.value = lamp.colour;
    u.uWallCount.value = packWalls(u.uWalls.value, at, lamp.walls);
    u.uRange.value = range;
    u.uNearest.value =
      near.length > 0 ? Math.max(1, Math.min(...near.map((f) => gap(from, f, scene.cell)))) : 0;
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
        o.look({ from, range, nearest: u.uNearest.value, figures: near, into: this.views });
      this.viewed = key;
    }
    u.uDistances.value = this.views?.texture ?? null;
    for (const mesh of [this.cut, this.wash]) {
      mesh.position.set(at.x * zoom + cx, -(at.y * zoom + cy), 0);
      mesh.scale.set(reach * 2 * zoom, reach * 2 * zoom, 1);
    }
  }

  dispose() {
    for (const mesh of [this.cut, this.wash]) {
      mesh.removeFromParent();
      mesh.material.dispose();
    }
    this.views?.dispose();
  }
}
