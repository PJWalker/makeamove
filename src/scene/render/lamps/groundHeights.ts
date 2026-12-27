import {
  LinearFilter,
  Mesh,
  NearestFilter,
  RedFormat,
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
import { BYTE, SLACK } from "../groundSearch";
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

/** What's told of the ground, and where on it a place on screen is. */
const GROUND = /* glsl */ `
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
// Which step to start from (below), if that's known, as it is with STARTED.
uniform sampler2D uStarts;

vec2 traceBack(vec2 at, float height) {
  return uMiddle + (at + vec2(0.0, height * uLift) - uMiddle) / (1.0 + min(${String(MAX_LEAN)}, height * uSlope));
}`;

/** Finds the ground that shows at each pixel, as the map itself is drawn (reliefFilter.ts). */
const fragmentShader = /* glsl */ `
${GROUND}

// Whether the ground under p reaches up to a height.
bool reaches(vec2 p, float height) {
  vec2 at = vec2(dot(uAcross, vec3(p, 1.0)), dot(uDown, vec3(p, 1.0)));
  if (at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0) return false;
  if (uHides && textureLod(uUnseen, at, 0.0).a > 0.5) return false;
  return uBase + uPeak * textureLod(uField, at, 0.0).r >= height;
}

void main() {
  vec2 screen = vec2(vUv.x, 1.0 - vUv.y) * uSize;
#ifdef STARTED
  int first = int(texelFetch(uStarts, ivec2(gl_FragCoord.xy), 0).r * ${BYTE} + 0.5);
  float above = uBase + uPeak * (first > 0 ? max(0.0, 1.0 - float(first - 1) / uSteps) : 1.0);
#else
  const int first = 0;
  float above = uBase + uPeak;
#endif
  float below = -1.0;
  for (int i = first; i <= ${String(MOST_STEPS)}; i++) {
    float h = uBase + uPeak * max(0.0, 1.0 - float(i) / uSteps);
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

/**
 * Finds which step that can start from: hiding ground only ever takes it away,
 * so none shows any higher than it would with nothing hidden (groundSearch.ts).
 */
const startsShader = /* glsl */ `
${GROUND}

bool mayReach(vec2 p, float height) {
  vec2 at = vec2(dot(uAcross, vec3(p, 1.0)), dot(uDown, vec3(p, 1.0)));
  vec2 on = clamp(at, 0.0, 1.0);
  if (any(greaterThan(abs(at - on), vec2(${SLACK.place})))) return false;
  return uBase + uPeak * (textureLod(uField, on, 0.0).r + ${SLACK.height}) >= height;
}

void main() {
  vec2 screen = vec2(vUv.x, 1.0 - vUv.y) * uSize;
  int found = 0;
  for (int i = 0; i <= ${String(MOST_STEPS)}; i++) {
    float h = uBase + uPeak * max(0.0, 1.0 - float(i) / uSteps);
    found = i;
    if (mayReach(traceBack(screen, h), h)) break;
  }
  gl_FragColor = vec4(float(max(0, found - 1)) / ${BYTE}, 0.0, 0.0, 1.0);
}`;

/** Draws which step to start from, for the ground drawn by `mesh`. */
function startsOf(mesh: ReturnType<typeof groundMesh>) {
  const target = new WebGLRenderTarget(1, 1, {
    format: RedFormat,
    depthBuffer: false,
    generateMipmaps: false,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
  });
  const { uStarts, ...uniforms } = mesh.material.uniforms;
  uStarts!.value = target.texture;
  const material = new ShaderMaterial({
    ...FLAT,
    // Its own, as a picture can't be drawn from itself.
    uniforms: { ...uniforms, uStarts: { value: null } },
    vertexShader,
    fragmentShader: startsShader,
  });
  const scene = new Scene();
  const over = new Mesh(mesh.geometry, material);
  scene.add(over);
  // Apart from the one that starts at the top, as only having the code for it slows down a moving view.
  const started = new ShaderMaterial({
    ...FLAT,
    ...HIGHER,
    defines: { STARTED: "" },
    uniforms: mesh.material.uniforms,
    vertexShader,
    fragmentShader,
  });
  return { target, material, scene, over, plain: mesh.material, started };
}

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
        uStarts: { value: null },
      },
      vertexShader,
      fragmentShader,
    }),
  );
}

/** Where the heights are on screen, to tell when that's changed. */
function placeOf({ camera, size, ground }: Lit, pixels: Vector2): unknown[] {
  const { x, y, zoom, tilt, turn } = camera;
  const { maps, slope, lift, middle, painted } = ground;
  return [
    pixels.x,
    pixels.y,
    size.width,
    size.height,
    x,
    y,
    zoom,
    tilt,
    turn.cos,
    turn.sin,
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
    ]),
  ];
}

const same = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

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
  /** Where the heights were last drawn, and which pictures of what's hidden with. */
  private place: unknown[] = [];
  private hidden: unknown[] = [];
  /** Which step each map's search can start from, and whether they're of the place it was last drawn. */
  private readonly starts: ReturnType<typeof startsOf>[] = [];
  private started = false;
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
    const { maps, unseen } = o.lit.ground;
    const place = placeOf(o.lit, o.pixels);
    const hidden = maps.map(({ id }) => unseen.of(id)?.version);
    const moved = !same(place, this.place);
    if (!moved && same(hidden, this.hidden)) return;
    this.place = place;
    this.hidden = hidden;
    this.follow(o.lit);
    this.target.setSize(o.pixels.x, o.pixels.y);
    renderer.setClearColor(0x00_00_00, 0);
    if (moved) this.started = false;
    // What's hidden changed while the view held still, as when a player's token moves, so it's worth it.
    else if (!this.started) this.start(renderer, camera, o.pixels);
    for (const [index, starts] of this.starts.entries())
      this.meshes[index]!.material = this.started ? starts.started : starts.plain;
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, camera);
  }

  /** Find which step each map's search can start from. */
  private start(renderer: WebGLRenderer, camera: OrthographicCamera, pixels: Vector2) {
    for (const [index, mesh] of this.meshes.entries()) {
      if (!mesh.visible) continue;
      const starts = this.starts[index] ?? startsOf(mesh);
      this.starts[index] = starts;
      starts.over.position.copy(mesh.position);
      starts.over.scale.copy(mesh.scale);
      starts.target.setSize(pixels.x, pixels.y);
      renderer.setRenderTarget(starts.target);
      renderer.render(starts.scene, camera);
    }
    this.started = true;
  }

  private follow({ camera, size, ground }: Lit) {
    if (ground.painted !== this.painted) {
      // Heights being painted change where they are.
      this.painted = ground.painted;
      for (const texture of this.textures.values()) texture.needsUpdate = true;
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
    for (const { target, material, plain, started } of this.starts) {
      target.dispose();
      for (const m of [material, plain, started]) m.dispose();
    }
  }
}
