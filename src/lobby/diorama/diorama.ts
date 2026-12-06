/* eslint-disable @typescript-eslint/no-magic-numbers */
import {
  Box,
  Container3D,
  DirectionalLight,
  linearRgbToSrgb,
  Mesh3D,
  PointLight,
  Vector3,
} from "@pixi/3d";
import type { BaseMaterial3D, Light } from "@pixi/3d";
import seededRandom from "../../lib/seededRandom";
import { celMaterial, crystalMaterial, glowMaterial, setAround, setHaze } from "./celBits";
import type { Around, Haze } from "./celBits";
import type { Land } from "./ground";
import { Piece } from "./kit";
import type { Materials, Vec3 } from "./kit";
import { unit } from "./solid";
import { scale } from "./vec";

/*
 * One diorama: a scene of the lobby's backdrop, laid out from a seed as
 * pieces standing on a ground (kit.ts), lit as a painter would (celBits.ts),
 * with a sky behind. It opens like a page of a pop-up book, the
 * ground rising and then each piece standing up, the farthest first, and
 * closes again the other way. Its torches flicker, its trees sway, and its
 * people breathe, while the viewer's eye moves smoothly over them.
 */

/** How near and far pieces stand, for the order they pop up in. */
const DEPTH = { near: 4, far: -45 };
/** Seconds the ground takes to rise, and each piece to stand, and the spread of their starts. */
const OPENING = { ground: 1.25, piece: 1.15, spread: 1.2 };
/** Seconds each piece takes to fold away, and the spread of their starts; then the ground sinks. */
const CLOSING = { piece: 0.95, spread: 0.85, ground: 1.05 };
/** How far a piece leans as it unfurls or settles away, in radians. */
const TILT = 0.46;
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

const easeOutQuart = (t: number) => 1 - (1 - t) ** 4;
const smootherstep = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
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
  piece?: Container3D | Piece | undefined;
}

/** Sets a light's colour from linear RGB, putting any brightness over 1 into how strong it is; how much that was. */
export function colourLight(light: Light, colour: Vec3) {
  const most = Math.max(1, ...colour);
  light.color = linearRgbToSrgb(colour.map((channel) => channel / most));
  return most;
}

/** Where the sun's shadows fall: everything a diorama's eye can see. */
const SHADOWED = new Box(new Vector3(-30, -6, -52), new Vector3(30, 22, 8));

export class Diorama {
  readonly root = new Container3D();
  readonly random: () => number;
  readonly lights: Light[] = [];
  readonly materials: Materials;
  /** The sky's own material, which fades in over the last diorama's, and the light its sun or moon sheds over it. */
  readonly skyMaterial = glowMaterial({ sky: true });
  readonly skyGlowMaterial = glowMaterial({ sky: true, additive: true });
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
  private readonly pieces: { piece: Piece; order: number; baseY: number }[] = [];
  private readonly flickers: Flicker[] = [];
  private readonly motions: ((seconds: number) => void)[] = [];
  private sun: DirectionalLight | undefined;
  private sunStrength = 0;
  private sunFlashes = false;
  /** Every material it made, lit or not, for setting its air and light, and freeing. */
  private readonly made: BaseMaterial3D[] = [];
  /** The air and the light all around, once they're set, for materials made after. */
  private air: { haze: Haze; around: Around; rim: number } | undefined;

  constructor(seed: string) {
    this.random = seededRandom(seed);
    this.materials = {
      matte: this.keep(celMaterial("matte")),
      metal: this.keep(celMaterial("metal")),
      snow: this.keep(celMaterial("snow")),
      velvet: this.keep(celMaterial("velvet")),
      glow: this.keep(glowMaterial()),
      crystal: this.keep(crystalMaterial()),
      additive: this.keep(glowMaterial({ additive: true })),
    };
    this.made.push(this.skyMaterial, this.skyGlowMaterial);
  }

  private keep<T extends BaseMaterial3D>(material: T) {
    this.made.push(material);
    this.dress(material);
    return material;
  }

  /** Gives a material the air and, if it's lit, the light all around. */
  private dress(material: BaseMaterial3D) {
    if (!this.air) return;
    setHaze(material, this.air.haze);
    if (material.lit) setAround(material, this.air.around, this.air.rim);
  }

  /** Sets the air and the light everywhere: haze, sky and ground light, and the sun or moon. */
  light(mood: Mood) {
    const { sky, ground, strength } = mood.ambience;
    const around = {
      sky: scale(sky, strength),
      ground: scale(ground, strength),
    };
    this.air = { haze: mood.haze, around, rim: mood.rim };
    for (const material of this.made) this.dress(material);
    if (!mood.sun) return;
    const sun = new DirectionalLight({
      castShadow: true,
      shadow: { bounds: SHADOWED, bias: 0.001, normalBias: 0.1 },
    });
    sun.intensity = mood.sun.strength * colourLight(sun, mood.sun.colour);
    this.sunStrength = sun.intensity;
    const [x, y, z] = unit(mood.sun.from);
    sun.position.set(x * 40, y * 40, z * 40);
    sun.lookAt({ x: 0, y: 0, z: -14 });
    this.root.addChild(sun);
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

  /** A new piece whose light (what it lays over things) can change colour as it plays: it, and a way to set that colour. */
  tintedPiece(at: Vec3) {
    const additive = this.keep(glowMaterial({ additive: true }));
    const piece = this.stand(
      new Piece(this, at, { materials: { ...this.materials, additive } }),
      false,
    );
    const tint = (colour: Vec3) => {
      additive.baseColor = linearRgbToSrgb([...colour]);
    };
    return { piece, tint };
  }

  private stand(piece: Piece, ground: boolean) {
    const order = ground
      ? 0
      : clamp01((piece.hinge.position.z - DEPTH.far) / (DEPTH.near - DEPTH.far));
    this.pieces.push({ piece, order, baseY: piece.hinge.position.y });
    this.root.addChild(piece.hinge);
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
    this.root.addChild(piece.hinge);
    return piece;
  }

  /** A light at `at` in `piece` (or the scene), flickering as `flicker` says. */
  pointLight(
    at: Vec3,
    colour: Vec3,
    { strength = 6, reach = 9, period = 3.7, kind = "flame", piece }: LightOptions = {},
  ) {
    const light = new PointLight({ range: reach });
    const most = colourLight(light, colour);
    light.intensity = strength * most;
    light.position.set(...at);
    if (piece instanceof Piece) piece.add(light);
    else (piece ?? this.root).addChild(light);
    this.lights.push(light);
    this.flickers.push({ light, strength: strength * most, period, kind });
    return light;
  }

  /** Makes the sun or moon flash, as lightning does. */
  flashSun() {
    if (this.sun) {
      this.sunFlashes = true;
      this.flickers.push({
        light: this.sun,
        strength: this.sun.intensity,
        period: 1,
        kind: "flash",
      });
    }
  }

  /** Something that moves with time. */
  onPose(motion: (seconds: number) => void) {
    this.motions.push(motion);
  }

  /** Merges every piece's solids, ready to draw. */
  finish() {
    for (const { piece } of this.pieces) piece.finish();
  }

  /**
   * Poses the diorama at a moment: `opened` seconds after it began opening, and
   * `closing` seconds after it began closing, if it has.
   */
  pose(seconds: number, opened: number, closing?: number) {
    const fadeIn = smootherstep(clamp01(opened / (OPENING.ground + OPENING.spread * 0.45)));
    const fadeOut =
      closing === undefined
        ? 1
        : 1 - smootherstep(clamp01(closing / (CLOSING.spread + CLOSING.piece)));
    const presence = fadeIn * fadeOut;
    if (this.sun && !this.sunFlashes) this.sun.intensity = this.sunStrength * presence;
    for (const [index, flicker] of this.flickers.entries()) {
      flicker.light.intensity = flicker.strength * strengthAt(flicker, seconds, index) * presence;
    }
    for (const motion of this.motions) motion(seconds);
    const groundSink =
      closing === undefined
        ? 0
        : smootherstep(
            clamp01((closing - CLOSING.spread * 0.6) / (CLOSING.piece + CLOSING.ground)),
          );
    for (const { piece, order, baseY } of this.pieces) {
      if (piece.ground) {
        const rising = easeOutQuart(clamp01(opened / OPENING.ground));
        piece.hinge.position.y = baseY - (1 - rising) * 3.2 - groundSink * 4.2;
        piece.hinge.visible = rising > 0 && groundSink < 1;
        continue;
      }
      const start = OPENING.ground * 0.55 + order * OPENING.spread;
      const standing = clamp01((opened - start) / OPENING.piece);
      const folding =
        closing === undefined
          ? 0
          : clamp01((closing - (1 - order) * CLOSING.spread) / CLOSING.piece);
      const easedOpen = easeOutQuart(standing);
      const easedClose = smootherstep(folding);
      piece.hinge.visible = standing > 0 && folding < 1;
      piece.hinge.rotation.x = (1 - easedOpen) * TILT - easedClose * TILT * 0.85;
      piece.hinge.position.y = baseY - (1 - easedOpen) * 1.1 - easedClose * 1.4 - groundSink * 4.2;
      const settle = (0.82 + 0.18 * easedOpen) * (1 - 0.22 * easedClose);
      piece.hinge.scale.set(1, settle, 1);
    }
    this.skyMaterial.alpha = presence;
    this.skyGlowMaterial.alpha = presence;
  }

  /** Every mesh, so the renderer can ready its shaders. */
  meshes() {
    const meshes: Mesh3D[] = [];
    this.root.traverse((object) => {
      if (object instanceof Mesh3D) meshes.push(object);
    });
    return meshes;
  }

  dispose() {
    this.root.removeFromParent();
    for (const mesh of this.meshes()) mesh.geometry.destroy();
    this.root.destroy({ children: true });
    for (const material of this.made) material.destroy();
  }
}
