import {
  DataTexture,
  Group,
  LinearFilter,
  Mesh,
  RedFormat,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  Vector3,
} from "three";
import type { PlaneGeometry } from "three";
import type { HeightField } from "../../../media/heights";
import { toScreen } from "../../camera";
import { MAX_LEAN } from "../../relief";
import type { Ground } from "../elevations";
import { onMap } from "../reliefView";
import { FLAT, HIGHER } from "./blending";
import type { Lit } from "./figures";

/** Heights tried between a map's highest ground and its lowest, and halvings that then pin it down. */
const STEPS = "32";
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

vec2 traceBack(vec2 at, float height) {
  return uMiddle + (at - uMiddle) / (1.0 + min(${String(MAX_LEAN)}, height * uSlope));
}

// Whether the ground under p reaches up to a height.
bool reaches(vec2 p, float height) {
  vec2 at = vec2(dot(uAcross, vec3(p, 1.0)), dot(uDown, vec3(p, 1.0)));
  if (at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0) return false;
  return uBase + uPeak * textureLod(uField, at, 0.0).r >= height;
}

void main() {
  vec2 screen = vec2(vUv.x, 1.0 - vUv.y) * uSize;
  float above = uBase + uPeak;
  float below = -1.0;
  for (int i = 0; i <= ${STEPS}; i++) {
    float h = uBase + uPeak * (1.0 - float(i) / ${STEPS}.0);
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
      },
      vertexShader,
      fragmentShader,
    }),
  );
}

function fieldTexture({ data, width, height }: HeightField): DataTexture {
  const texture = new DataTexture(data, width, height, RedFormat, UnsignedByteType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** The heights of maps' raised ground, the highest wherever they overlap. */
export default class GroundHeights {
  readonly group = new Group();
  private readonly quad: PlaneGeometry;
  private readonly meshes: ReturnType<typeof groundMesh>[] = [];
  private readonly textures = new Map<HeightField, DataTexture>();
  /** What a map lifted whole has for heights. */
  private readonly level = fieldTexture({ data: new Uint8Array(1), width: 1, height: 1 });
  private painted = 0;

  constructor(quad: PlaneGeometry) {
    this.quad = quad;
    // Under the figures, which are drawn over it in order.
    this.group.renderOrder = -1;
  }

  follow({ camera, size, ground }: Lit) {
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
    while (this.meshes.length < ground.maps.length) {
      const mesh = groundMesh(this.quad);
      this.meshes.push(mesh);
      this.group.add(mesh);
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
      u["uSize"]!.value.set(size.width, size.height);
      u["uMiddle"]!.value.set(middle.x, middle.y);
      u["uAcross"]!.value.set(...across);
      u["uDown"]!.value.set(...down);
      u["uSlope"]!.value = ground.slope;
      u["uBase"]!.value = map.base;
      u["uPeak"]!.value = map.peak;
    }
  }

  private textureOf({ field }: Ground): DataTexture {
    if (!field) return this.level;
    let texture = this.textures.get(field);
    if (!texture) {
      texture = fieldTexture(field);
      this.textures.set(field, texture);
    }
    return texture;
  }

  dispose() {
    for (const texture of this.textures.values()) texture.dispose();
    this.level.dispose();
    for (const mesh of this.meshes) mesh.material.dispose();
  }
}
