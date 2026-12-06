/* eslint-disable @typescript-eslint/no-magic-numbers */
import { uniform } from "three/tsl";
import {
  AdditiveBlending,
  DirectionalLight,
  Group,
  MeshBasicNodeMaterial,
  PointLight,
} from "three/webgpu";
import type { Light, Material, Mesh, Object3D } from "three/webgpu";
import seededRandom from "../../lib/seededRandom";
import { ambienceUniforms, CelMaterial, CrystalMaterial, GlowMaterial, hazeUniforms } from "./cel";
import type { Haze } from "./cel";
import type { Land } from "./ground";
import { Piece } from "./kit";
import type { Finish, Materials, Vec3 } from "./kit";

/*
 * One diorama: a scene of the lobby's backdrop, laid out from a seed as
 * pieces standing on a ground (kit.ts), lit as a painter would (cel.ts),
 * with a sky behind. It opens like a page of a pop-up book, the
 * ground rising and then each piece standing up, the farthest first, and
 * closes again the other way. Its torches flicker, its trees sway, and its
 * people breathe, while the viewer's eye moves smoothly over them.
 */

/** How near and far pieces stand, for the order they pop up in. */
const DEPTH = { near: 4, far: -45 };
/** Seconds the ground takes to rise, and each piece to stand, and the spread of their starts. */
const OPENING = { ground: 0.7, piece: 0.75, spread: 0.9 };
/** Seconds each piece takes to fold away, and the spread of their starts; then the ground sinks. */
const CLOSING = { piece: 0.5, spread: 0.45, ground: 0.6 };
/** Seconds a diorama takes to open fully, and to close. */
export const OPEN_SECONDS = OPENING.ground + OPENING.spread + OPENING.piece;
export const CLOSE_SECONDS = CLOSING.spread + CLOSING.piece + CLOSING.ground;

/** The light of the sun or moon, which casts hard shadows. */
export interface Sun {
  /** Where the light comes from, as a direction towards it. */
  from: Vec3;
  colour: Vec3;
  strength: number;
}

/** The light everywhere: from the sky above, and bounced off the ground below. */
export interface Ambience {
  sky: Vec3;
  ground: Vec3;
  strength: number;
}

export interface Mood {
  haze: Haze;
  sun?: Sun | undefined;
  ambience: Ambience;
  /** How strong rim lights are, from 0 to 1. */
  rim: number;
}

/** A light that flickers like a flame, flares in bursts, or flashes like lightning. */
export interface Flicker {
  light: DirectionalLight | PointLight;
  strength: number;
  period: number;
  kind?: "burst" | "flame" | "flash" | "steady" | undefined;
}

const easeOutBack = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const easeIn = (t: number) => t * t;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** How brightly a flame burns at a moment: a slow swell with quicker flutters over it. */
function flameAt(seconds: number, period: number, index: number) {
  return (
    1 +
    0.12 * Math.sin((seconds * Math.PI * 2) / period) +
    0.08 * Math.sin(seconds * 11.3 + index * 1.7) +
    0.05 * Math.sin(seconds * 23.1 + index * 4.1)
  );
}

/** A dragon's breath: a burst every eight seconds, smouldering in between. */
export function burstAt(seconds: number) {
  const along = (seconds / 8) % 1;
  const rise = Math.min(1, along / 0.04);
  const fall = clamp01((0.45 - along) / 0.2);
  return 0.08 + 0.92 * Math.min(rise, fall);
}

/** Distant lightning: a sharp double flash every thirteen seconds or so. */
function flashAt(seconds: number) {
  const along = (seconds / 12.7) % 1;
  const first = Math.exp(-(((along - 0.08) / 0.006) ** 2));
  const second = 0.75 * Math.exp(-(((along - 0.105) / 0.008) ** 2));
  return 0.02 + Math.min(1, first + second) * 2.2;
}

function strengthAt(flicker: Flicker, seconds: number, index: number) {
  switch (flicker.kind ?? "flame") {
    case "burst": {
      return burstAt(seconds);
    }
    case "flash": {
      return flashAt(seconds);
    }
    case "steady": {
      return 1;
    }
    default: {
      return flameAt(seconds, flicker.period, index);
    }
  }
}

/** How strong a point light is, how far it reaches, how it flickers, and what it moves with. */
interface LightOptions {
  strength?: number;
  reach?: number;
  period?: number;
  kind?: Flicker["kind"];
  piece?: Object3D | Piece | undefined;
}

const isMesh = (object: Object3D): object is Mesh => "isMesh" in object && object.isMesh === true;
const isLight = (object: Object3D): object is Light =>
  "isLight" in object && object.isLight === true;

export class Diorama {
  readonly root = new Group();
  readonly random: () => number;
  readonly lights: Light[] = [];
  readonly materials: Materials;
  /** The sky's own material, which fades in over the last diorama's, and the light its sun or moon sheds over it. */
  readonly skyMaterial: MeshBasicNodeMaterial;
  readonly skyGlowMaterial: MeshBasicNodeMaterial;
  /** What shows behind everything, in linear RGB. */
  backdrop: Vec3 = [0, 0, 0];
  /** What the scene is framed around: where the party stand, and what lies ahead of them, once they're placed. */
  party: Vec3[] = [];
  feature: Vec3 | undefined;
  /** How high above the party the viewer should be, for a scene that wants looking down into. */
  above: readonly [number, number] | undefined;
  /** How far to one side the viewer stands, and how far towards a third what lies ahead is set, for a scene framed off-centre. */
  aside: readonly [number, number] | undefined;
  third: number | undefined;
  /** The ground everything stands on, once it's laid. */
  land: Land | undefined;
  private readonly presence = uniform(1);
  private readonly pieces: { piece: Piece; order: number }[] = [];
  private readonly flickers: Flicker[] = [];
  private readonly motions: ((seconds: number) => void)[] = [];
  private sun: DirectionalLight | undefined;

  private readonly haze = hazeUniforms({ colour: [0, 0, 0], start: 0, density: 0, most: 0 });
  private readonly rim = uniform(1);
  private readonly ambience = ambienceUniforms();

  constructor(seed: string) {
    this.random = seededRandom(seed);
    const { haze, rim, ambience } = this;
    const lit = (finish: Finish) =>
      new CelMaterial({ lights: this.lights, ambience, haze, rim, finish });
    this.materials = {
      matte: lit("matte"),
      metal: lit("metal"),
      snow: lit("snow"),
      velvet: lit("velvet"),
      glow: new GlowMaterial(haze),
      crystal: new CrystalMaterial(haze),
      additive: new GlowMaterial(haze, { additive: true }),
    };
    this.skyMaterial = new MeshBasicNodeMaterial({
      vertexColors: true,
      fog: false,
      transparent: true,
      depthWrite: false,
    });
    this.skyMaterial.opacityNode = this.presence;
    this.skyGlowMaterial = new MeshBasicNodeMaterial({
      vertexColors: true,
      fog: false,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.skyGlowMaterial.opacityNode = this.presence;
  }

  /** Sets the air and the light everywhere: haze, sky and ground light, and the sun or moon. */
  light(mood: Mood) {
    this.haze.colour.value.set(...mood.haze.colour);
    this.haze.start.value = mood.haze.start;
    this.haze.density.value = mood.haze.density;
    this.haze.most.value = mood.haze.most;
    this.rim.value = mood.rim;
    const { sky, ground, strength } = mood.ambience;
    this.ambience.sky.value.set(...sky).multiplyScalar(strength);
    this.ambience.ground.value.set(...ground).multiplyScalar(strength);
    if (!mood.sun) {
      // The lighting needs a light to work from, even where nothing but torches shine.
      const none = new DirectionalLight(0x00_00_00, 0);
      this.root.add(none);
      this.lights.push(none);
      return;
    }
    const sun = new DirectionalLight(0xff_ff_ff, mood.sun.strength);
    sun.color.setRGB(...mood.sun.colour);
    sun.position
      .set(...mood.sun.from)
      .normalize()
      .multiplyScalar(40);
    sun.target.position.set(0, 0, -14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.04;
    Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 30, bottom: -30, far: 110 });
    sun.shadow.camera.updateProjectionMatrix();
    this.root.add(sun, sun.target);
    this.lights.push(sun);
    this.sun = sun;
  }

  /** A whole number in [0, below). */
  roll(below: number) {
    return Math.floor(this.random() * below);
  }

  /** A number between `low` and `high`. */
  between(low: number, high: number) {
    return low + this.random() * (high - low);
  }

  /** One of `options`. */
  pick<T>(options: readonly T[]): T {
    const option = options[this.roll(options.length)];
    if (option === undefined) throw new RangeError("There's nothing to pick from.");
    return option;
  }

  /** A new piece standing at `at`; ground pieces rise and sink rather than folding. */
  piece(at: Vec3, { ground = false } = {}) {
    return this.stand(new Piece(this, at, { ground }), ground);
  }

  /** A new piece whose light (what it lays over things) can change colour as it plays: it, and that colour. */
  tintedPiece(at: Vec3) {
    const additive = new GlowMaterial(this.haze, { additive: true });
    const piece = this.stand(
      new Piece(this, at, { materials: { ...this.materials, additive } }),
      false,
    );
    return { piece, tint: additive.color };
  }

  private stand(piece: Piece, ground: boolean) {
    const order = ground
      ? 0
      : clamp01((piece.hinge.position.z - DEPTH.far) / (DEPTH.near - DEPTH.far));
    this.pieces.push({ piece, order });
    this.root.add(piece.hinge);
    return piece;
  }

  /** A piece of the sky, drawn behind everything, fading in rather than standing up. */
  skyPiece() {
    const piece = new Piece(this, [0, 0, 0], {
      materials: {
        matte: this.skyMaterial,
        metal: this.skyMaterial,
        snow: this.skyMaterial,
        velvet: this.skyMaterial,
        glow: this.skyMaterial,
        crystal: this.skyMaterial,
        additive: this.skyGlowMaterial,
      },
    });
    this.root.add(piece.hinge);
    return piece;
  }

  /** A light at `at` in `piece` (or the scene), flickering as `flicker` says. */
  pointLight(
    at: Vec3,
    colour: Vec3,
    { strength = 6, reach = 9, period = 3.7, kind = "flame", piece }: LightOptions = {},
  ) {
    const light = new PointLight(0xff_ff_ff, strength, reach, 2);
    light.color.setRGB(...colour);
    light.position.set(...at);
    if (piece instanceof Piece) piece.add(light);
    else (piece ?? this.root).add(light);
    this.lights.push(light);
    this.flickers.push({ light, strength, period, kind });
    return light;
  }

  /** Makes the sun or moon flash, as lightning does. */
  flashSun() {
    if (this.sun)
      this.flickers.push({
        light: this.sun,
        strength: this.sun.intensity,
        period: 1,
        kind: "flash",
      });
  }

  /** Something that moves with time. */
  onPose(motion: (seconds: number) => void) {
    this.motions.push(motion);
  }

  /** Merges every piece's solids, ready to draw. */
  finish() {
    for (const { piece } of this.pieces) piece.finish();
    this.root.traverse((object) => {
      object.matrixAutoUpdate = true;
    });
  }

  /**
   * Poses the diorama at a moment: `opened` seconds after it began opening, and
   * `closing` seconds after it began closing, if it has.
   */
  pose(seconds: number, opened: number, closing?: number) {
    for (const [index, flicker] of this.flickers.entries()) {
      flicker.light.intensity = flicker.strength * strengthAt(flicker, seconds, index);
    }
    for (const motion of this.motions) motion(seconds);
    for (const { piece, order } of this.pieces) {
      if (piece.ground) {
        const rising = easeOutCubic(clamp01(opened / OPENING.ground));
        const sinking =
          closing === undefined
            ? 0
            : easeIn(clamp01((closing - CLOSING.spread - CLOSING.piece) / CLOSING.ground));
        piece.hinge.position.y = -(1 - rising) * 9 - sinking * 12;
        piece.hinge.visible = rising > 0;
        continue;
      }
      const start = OPENING.ground + order * OPENING.spread;
      const standing = clamp01((opened - start) / OPENING.piece);
      const folding =
        closing === undefined
          ? 0
          : easeIn(clamp01((closing - (1 - order) * CLOSING.spread) / CLOSING.piece));
      piece.hinge.visible = standing > 0 && folding < 1;
      piece.hinge.rotation.x =
        (1 - easeOutBack(standing)) * (Math.PI / 2) - folding * (Math.PI / 2);
      if (closing !== undefined) {
        piece.hinge.position.y =
          -easeIn(clamp01((closing - CLOSING.spread - CLOSING.piece) / CLOSING.ground)) * 12;
      }
    }
    this.presence.value = closing === undefined ? clamp01(opened / OPENING.ground) : 1;
  }

  /** Every mesh, so the renderer can ready its shaders. */
  meshes() {
    const meshes: Mesh[] = [];
    this.root.traverse((object) => {
      if (isMesh(object)) meshes.push(object);
    });
    return meshes;
  }

  dispose() {
    this.root.removeFromParent();
    const materials = new Set<Material>();
    this.root.traverse((object) => {
      if (isMesh(object)) {
        object.geometry.dispose();
        for (const material of [object.material].flat()) materials.add(material);
      }
      if (isLight(object)) object.dispose();
    });
    for (const material of materials) material.dispose();
  }
}
