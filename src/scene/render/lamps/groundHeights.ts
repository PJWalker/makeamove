import {
  LinearFilter,
  Mesh,
  NearestFilter,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from "three";
import type { DataTexture, OrthographicCamera, PlaneGeometry, WebGLRenderer } from "three";
import type { HeightField } from "../../../media/heights";
import { toScreen } from "../../camera";
import { MAX_LEAN } from "../../relief";
import type { Ground } from "../elevations";
import { CLEAR_WITHIN, heightTexels, ROUGHLY, STRIDE } from "../heightTexels";
import { onMap } from "../reliefView";
import ResizableTexture, { heightTexture } from "../resizableTexture";
import type { Unseen } from "../unseenGround";
import { FLAT, HIGHER, NUMBER_PAIRS } from "./blending";
import type { Lit } from "./figures";

/** Heights tried between a map's highest ground and its lowest, and halvings that then pin it down. */
const LEAST_STEPS = 32;
const MOST_STEPS = 64;
const REFINES = "4";

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** Finds the ground that shows at each pixel, as the map itself is drawn (reliefFilter.ts). */
const fragmentShader = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uField;
uniform vec2 uSize;
uniform vec2 uMiddle;
uniform vec3 uAcross;
uniform vec3 uDown;
uniform float uSlope;
uniform float uBase;
uniform float uPeak;
uniform float uLift;
uniform float uSteps;
// What's hidden of the ground, where it's solid, and so is looked past; and whether any is.
uniform sampler2D uUnseen;
uniform bool uHides;

vec2 traceBack(vec2 at, float height) {
  return uMiddle + (at + vec2(0.0, height * uLift) - uMiddle) / (1.0 + min(${String(MAX_LEAN)}, height * uSlope));
}

// Whether the ground under p reaches up to a height.
bool reaches(vec2 p, float height) {
  vec2 at = vec2(dot(uAcross, vec3(p, 1.0)), dot(uDown, vec3(p, 1.0)));
  if (at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0) return false;
  if (uHides && textureLod(uUnseen, at, 0.0).a > 0.5) return false;
  return uBase + uPeak * textureLod(uField, at, 0.0).r >= height;
}

// Whether nothing's as tall as the least of the heights along a stretch of the line of sight, so it's clear.
bool clear(vec2 p, vec2 q, float least) {
  vec2 across = vec2(dot(uAcross.xy, q - p), dot(uDown.xy, q - p)) * vec2(textureSize(uField, 0));
  if (0.5 * max(abs(across.x), abs(across.y)) > ${CLEAR_WITHIN.toFixed(1)}) return false;
  vec3 middle = vec3(0.5 * (p + q), 1.0);
  float tallest = textureLod(uField, vec2(dot(uAcross, middle), dot(uDown, middle)), 0.0).g;
  return uBase + uPeak * (tallest + ${String(ROUGHLY)}) < least;
}

float heightOf(int step) {
  return uBase + uPeak * max(0.0, 1.0 - float(step) / uSteps);
}

void main() {
  vec2 screen = vec2(vUv.x, 1.0 - vUv.y) * uSize;
  float above = uBase + uPeak;
  float below = -1.0;
  for (int i = 0; i <= ${String(MOST_STEPS)}; i++) {
    float h = heightOf(i);
    if (i % ${String(STRIDE)} == 0) {
      float least = heightOf(i + ${String(STRIDE - 1)});
      if (clear(traceBack(screen, h), traceBack(screen, least), least)) {
        above = least;
        i += ${String(STRIDE - 1)};
        continue;
      }
    }
    if (reaches(traceBack(screen, h), h)) { below = h; break; }
    above = h;
  }
  if (below < 0.0) discard;
  for (int i = 0; i < ${REFINES}; i++) {
    float h = 0.5 * (above + below);
    if (reaches(traceBack(screen, h), h)) below = h; else above = h;
  }
  gl_FragColor = vec4(below, below, 0.0, 1.0);
}`;

function groundMesh(quad: PlaneGeometry) {
  return new Mesh(
    quad,
    new ShaderMaterial({
      ...FLAT,
      ...HIGHER,
      uniforms: {
        uField: { value: null },
        uSize: { value: new Vector2() },
        uMiddle: { value: new Vector2() },
        uAcross: { value: new Vector3() },
        uDown: { value: new Vector3() },
        uSlope: { value: 0 },
        uBase: { value: 0 },
        uPeak: { value: 0 },
        uLift: { value: 0 },
        uSteps: { value: 1 },
        uUnseen: { value: null },
        uHides: { value: false },
      },
      vertexShader,
      fragmentShader,
    }),
  );
}

/** All that the heights drawn depend on, to tell when they've changed. */
function looksOf({ camera, size, ground }: Lit, pixels: Vector2): unknown[] {
  const { x, y, zoom, tilt } = camera;
  const { maps, unseen, slope, lift, middle, painted } = ground;
  return [
    pixels.x,
    pixels.y,
    size.width,
    size.height,
    x,
    y,
    zoom,
    tilt,
    slope,
    lift,
    middle.x,
    middle.y,
    painted,
    ...maps.flatMap(({ id, field, base, peak, map }) => [
      id,
      field,
      base,
      peak,
      map.x,
      map.y,
      map.w,
      map.h,
      map.rot,
      unseen.of(id)?.version,
    ]),
  ];
}

/**
 * The heights of maps' raised ground, the highest wherever they overlap.
 * Finding what shows at each pixel is slow, so it's only done again when the
 * view, or the ground, has changed.
 */
export default class GroundHeights {
  readonly target = new WebGLRenderTarget(1, 1, {
    ...NUMBER_PAIRS,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
  });
  private readonly scene = new Scene();
  /** What the heights were last drawn of. */
  private drawn: unknown[] = [];
  private readonly quad: PlaneGeometry;
  private readonly meshes: ReturnType<typeof groundMesh>[] = [];
  private readonly textures = new Map<HeightField, DataTexture>();
  /** What's hidden of each map, and which picture of it that was. */
  private readonly unseen = new Map<string, { texture: ResizableTexture; version: number }>();
  private painted = 0;

  constructor(quad: PlaneGeometry) {
    this.quad = quad;
  }

  /** Bring the heights up to date, `pixels` big. */
  draw(renderer: WebGLRenderer, camera: OrthographicCamera, o: { lit: Lit; pixels: Vector2 }) {
    const looks = looksOf(o.lit, o.pixels);
    if (looks.length === this.drawn.length && looks.every((v, i) => v === this.drawn[i])) return;
    this.drawn = looks;
    this.follow(o.lit);
    this.target.setSize(o.pixels.x, o.pixels.y);
    renderer.setClearColor(0x00_00_00, 0);
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, camera);
  }

  private follow({ camera, size, ground }: Lit) {
    if (ground.painted !== this.painted) {
      // Heights being painted change where they are.
      this.painted = ground.painted;
      for (const [field, texture] of this.textures) {
        texture.image.data?.set(heightTexels(field));
        texture.needsUpdate = true;
      }
    }
    const used = new Set(ground.maps.map((map) => map.field));
    for (const [field, texture] of this.textures) {
      if (used.has(field)) continue;
      texture.dispose();
      this.textures.delete(field);
    }
    for (const [id, { texture }] of this.unseen) {
      if (ground.unseen.of(id)) continue;
      texture.dispose();
      this.unseen.delete(id);
    }
    while (this.meshes.length < ground.maps.length) {
      const mesh = groundMesh(this.quad);
      this.meshes.push(mesh);
      this.scene.add(mesh);
    }
    for (const [index, mesh] of this.meshes.entries()) {
      const map = ground.maps[index];
      mesh.visible = map !== undefined;
      if (!map) continue;
      mesh.position.set(size.width / 2, -size.height / 2, 0);
      mesh.scale.set(size.width, size.height, 1);
      const { across, down } = onMap(map.map, camera);
      const middle = toScreen(camera, ground.middle);
      const u = mesh.material.uniforms;
      u["uField"]!.value = this.textureOf(map);
      const unseen = ground.unseen.of(map.id);
      u["uUnseen"]!.value = unseen && this.unseenOf(map.id, unseen);
      u["uHides"]!.value = unseen !== null;
      u["uSize"]!.value = new Vector2(size.width, size.height);
      u["uMiddle"]!.value = new Vector2(middle.x, middle.y);
      u["uAcross"]!.value = new Vector3(...across);
      u["uDown"]!.value = new Vector3(...down);
      u["uSlope"]!.value = ground.slope;
      u["uBase"]!.value = map.base;
      u["uPeak"]!.value = map.peak;
      u["uLift"]!.value = ground.lift;
      // Further up the screen takes a closer look.
      u["uSteps"]!.value = Math.min(MOST_STEPS, Math.max(LEAST_STEPS, map.peak * ground.lift));
    }
  }

  private textureOf({ field }: Ground): DataTexture {
    let texture = this.textures.get(field);
    if (!texture) {
      texture = heightTexture(field);
      this.textures.set(field, texture);
    }
    return texture;
  }

  private unseenOf(id: string, { canvas, version }: Unseen): ResizableTexture {
    let drawn = this.unseen.get(id);
    if (!drawn) {
      const texture = new ResizableTexture(canvas());
      // Down it is down the map, as its heights are.
      texture.flipY = false;
      texture.generateMipmaps = false;
      texture.minFilter = LinearFilter;
      drawn = { texture, version };
      this.unseen.set(id, drawn);
    } else if (drawn.version !== version) {
      drawn.texture.image = canvas();
      drawn.texture.needsUpdate = true;
      drawn.version = version;
    }
    return drawn.texture;
  }

  dispose() {
    this.target.dispose();
    for (const texture of this.textures.values()) texture.dispose();
    for (const { texture } of this.unseen.values()) texture.dispose();
    for (const mesh of this.meshes) mesh.material.dispose();
  }
}
