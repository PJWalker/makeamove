/* eslint-disable @typescript-eslint/no-magic-numbers */
import {
  Box,
  Container3D,
  DirectionalLight,
  linearRgbToSrgb,
  Mesh3D,
  PointLight,
  SpotLight,
  Vector3,
} from "@pixi/3d";
import type { BaseMaterial3D, Light } from "@pixi/3d";
import seededRandom from "../../lib/seededRandom";
import { celMaterial, crystalMaterial, glowMaterial, setAround, setHaze } from "./celBits";
import type { Around, Haze } from "./celBits";
import { flowMaterial, setFlowTime } from "./flow";
import type { FlowOptions } from "./flow";
import { geometryOf, Piece, SHADOWED as SHADOWED_BATCHES } from "./kit";
import { shiftMood } from "./skyMoods";
import type { Mood } from "./skyMoods";
import type {
  Batch,
  FlickerKind,
  Land,
  LightOptions,
  Materials,
  SpotLightOptions,
  Vec3,
} from "./kit";
import { setFlutter } from "./wind";
import { unit } from "./solid";
import type { Solid } from "./solid";
import { scale } from "./vec";

export type { Mood } from "./skyMoods";

/*
 * One diorama: a scene of the lobby's backdrop, laid out from a seed as
 * pieces standing on a ground (kit.ts), lit as a painter would (celBits.ts),
 * with a sky behind. It opens like a page of a pop-up book, the
 * ground rising and then each piece standing up, the farthest first, and
 * closes again the other way. Its torches flicker, its trees sway, and its
 * people breathe, while the viewer's eye moves smoothly over them.
 */

/** A light that flickers like a flame or flashes like lightning. */
export interface Flicker {
  light: DirectionalLight | PointLight | SpotLight;
  strength: number;
  period: number;
  kind?: FlickerKind | undefined;
}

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
export function flashAt(seconds: number) {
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
  /** Where the light that streams through the scene's air comes from: the sun or moon, or something burning in it. */
  lightAt: Vec3 | undefined;
  /** How strongly it streams, and whether it's a thing in the scene rather than the open sky. */
  beams = { strength: 1, within: false };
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
  /** How far down the lower half of the picture the party's feet stand (0 to 1). */
  low: readonly [number, number] | undefined;
  /** How far behind the party the eye stands, for wide landscape-focused shots. */
  pullback: readonly [number, number] | undefined;
  /** Keep the camera pointed at `feature` even while the eye drifts. */
  lockTarget = false;
  /** Optional camera move style hint for framing.ts; omitted to let framing choose. */
  cameraStyle: "arc" | "crane" | "push" | "wide" | undefined;
  /** Live world position drawing the party's attention (the scouting wisp). */
  gazeTarget: Vec3 | undefined;
  /** The ground everything stands on, once it's laid. */
  land: Land | undefined;
  private readonly pieces: Piece[] = [];
  private readonly flickers: Flicker[] = [];
  private readonly motions: ((seconds: number) => void)[] = [];
  private sun: DirectionalLight | undefined;
  /** Every material it made, lit or not, for setting its air and light, and freeing. */
  private readonly made: BaseMaterial3D[] = [];
  /** The air and the light all around, once they're set, for materials made after. */
  private air: { haze: Haze; around: Around; rim: number } | undefined;
  private baseMood: Mood | undefined;
  private nextMood: Mood | undefined;
  private readonly timeShifts: ((t: number) => void)[] = [];
  private lastTimeShift = -1;

  constructor(seed: string) {
    this.random = seededRandom(seed);
    this.materials = {
      bark: this.keep(celMaterial("bark")),
      basalt: this.keep(celMaterial("basalt")),
      earth: this.keep(celMaterial("earth")),
      foliage: this.keep(celMaterial("foliage")),
      limestone: this.keep(celMaterial("limestone")),
      masonry: this.keep(celMaterial("masonry")),
      matte: this.keep(celMaterial("matte")),
      metal: this.keep(celMaterial("metal")),
      satin: this.keep(celMaterial("satin")),
      scales: this.keep(celMaterial("scales")),
      shale: this.keep(celMaterial("shale")),
      snow: this.keep(celMaterial("snow")),
      stone: this.keep(celMaterial("stone")),
      velvet: this.keep(celMaterial("velvet")),
      glow: this.keep(glowMaterial()),
      crystal: this.keep(crystalMaterial()),
      additive: this.keep(glowMaterial({ additive: true })),
    };
    this.made.push(this.skyMaterial, this.skyGlowMaterial);
    setFlutter(this.materials.foliage, 0);
  }

  private keep<T extends BaseMaterial3D>(material: T) {
    this.made.push(material);
    this.dress(material);
    return material;
  }

  /** Registers a custom material so it gets the scene's haze and is freed on dispose. */
  adopt<T extends BaseMaterial3D>(material: T): T {
    return this.keep(material);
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
    this.baseMood = mood;
    this.air = { haze: mood.haze, around, rim: mood.rim };
    for (const material of this.made) this.dress(material);
    if (!mood.sun) return;
    const sun = new DirectionalLight({
      castShadow: true,
      shadow: { bounds: SHADOWED, bias: 0.001, normalBias: 0.1 },
    });
    sun.intensity = mood.sun.strength * colourLight(sun, mood.sun.colour);
    const [x, y, z] = unit(mood.sun.from);
    sun.position.set(x * 40, y * 40, z * 40);
    sun.lookAt({ x: 0, y: 0, z: -14 });
    this.root.addChild(sun);
    this.lights.push(sun);
    this.sun = sun;
  }

  /** Registers the mood the scene smoothly transitions toward halfway through its stay. */
  setNextMood(mood: Mood) {
    this.nextMood = mood;
  }

  /** Registers a listener invoked with the smooth [0..1] halfway time-of-day transition factor. */
  onTimeShift(listener: (t: number) => void) {
    this.timeShifts.push(listener);
  }

  /** Advances the scene's time-of-day mood smoothly halfway through the stay (fraction in [0..1]). */
  setTimeProgress(fraction: number) {
    const raw = Math.min(1, Math.max(0, (fraction - 0.42) / 0.22));
    const t = raw * raw * (3 - 2 * raw);
    if (Math.abs(t - this.lastTimeShift) < 0.002) return;
    this.lastTimeShift = t;
    for (const listener of this.timeShifts) listener(t);
    if (!this.baseMood) return;
    const shifted = shiftMood(this.baseMood, this.nextMood, t);
    this.air = { haze: shifted.haze, around: shifted.around, rim: shifted.rim };
    for (const material of this.made) this.dress(material);
    if (this.sun && shifted.sun) {
      this.sun.intensity = shifted.sun.strength * colourLight(this.sun, shifted.sun.colour);
      const [x, y, z] = unit(shifted.sun.from);
      this.sun.position.set(x * 40, y * 40, z * 40);
      this.sun.lookAt({ x: 0, y: 0, z: -14 });
    }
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

  /** A new piece standing at `at`. */
  piece(
    at: Vec3,
    { ground = false, materials }: { ground?: boolean; materials?: Partial<Materials> } = {},
  ) {
    return this.stand(
      new Piece(this, at, {
        ground,
        ...(materials ? { materials: { ...this.materials, ...materials } } : {}),
      }),
    );
  }

  /** A piece whose `glow` batch draws an animated flowing water or lava surface. */
  flowingPiece(at: Vec3, options: FlowOptions = {}, { ground = true } = {}) {
    const flow = this.adopt(flowMaterial(options));
    this.onPose((seconds) => {
      setFlowTime(flow, seconds);
    });
    return this.piece(at, { ground, materials: { glow: flow } });
  }

  /** A new piece whose light (what it lays over things) can change colour as it plays: it, and a way to set that colour. */
  tintedPiece(at: Vec3) {
    const additive = this.keep(glowMaterial({ additive: true }));
    const piece = this.stand(new Piece(this, at, { materials: { ...this.materials, additive } }));
    const tint = (colour: Vec3) => {
      additive.baseColor = linearRgbToSrgb([...colour]);
    };
    return { piece, tint };
  }

  private stand(piece: Piece) {
    this.pieces.push(piece);
    this.root.addChild(piece.hinge);
    return piece;
  }

  /** A piece of the sky, drawn behind everything. */
  skyPiece() {
    const piece = new Piece(this, [0, 0, 0], {
      materials: {
        bark: this.skyMaterial,
        basalt: this.skyMaterial,
        earth: this.skyMaterial,
        foliage: this.skyMaterial,
        limestone: this.skyMaterial,
        masonry: this.skyMaterial,
        matte: this.skyMaterial,
        metal: this.skyMaterial,
        satin: this.skyMaterial,
        scales: this.skyMaterial,
        shale: this.skyMaterial,
        snow: this.skyMaterial,
        stone: this.skyMaterial,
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
    return this.placeLight(light, { at, colour, strength, period, kind, piece });
  }

  /** A spot light at `at` in `piece` (or the scene), shining along its local -z. */
  spotLight(
    at: Vec3,
    colour: Vec3,
    {
      strength = 6,
      reach = 9,
      period = 3.7,
      kind = "flame",
      piece,
      coneAngle = 60,
      penumbra = 0.4,
      radius = 0.1,
      castShadow = false,
      shadow,
    }: SpotLightOptions = {},
  ) {
    const light = new SpotLight({
      range: reach,
      coneAngle,
      penumbra,
      radius,
      castShadow,
      ...(shadow ? { shadow } : {}),
    });
    return this.placeLight(light, { at, colour, strength, period, kind, piece });
  }

  private placeLight<T extends PointLight | SpotLight>(
    light: T,
    {
      at,
      colour,
      strength,
      period,
      kind,
      piece,
    }: {
      at: Vec3;
      colour: Vec3;
      strength: number;
      period: number;
      kind: Flicker["kind"];
      piece: Container3D | Piece | undefined;
    },
  ) {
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

  /** Merges every static piece's solids by material into shared meshes, and finishes animated pieces. */
  finish() {
    const worldBatches = new Map<Batch, Solid[]>();
    for (const piece of this.pieces) {
      if (piece.collectStatic(worldBatches)) {
        piece.hinge.removeFromParent();
      }
    }
    for (const [kind, solids] of worldBatches) {
      if (solids.length === 0) continue;
      const shadows = SHADOWED_BATCHES.has(kind);
      this.root.addChild(
        new Mesh3D({
          geometry: geometryOf(solids),
          material: this.materials[kind],
          castShadow: shadows,
          receiveShadow: shadows,
        }),
      );
    }
  }

  /** Poses the diorama at a moment: flickering lights and swaying/breathing motion. */
  pose(seconds: number) {
    for (const [index, flicker] of this.flickers.entries()) {
      flicker.light.intensity = flicker.strength * strengthAt(flicker, seconds, index);
    }
    setFlutter(this.materials.foliage, seconds);
    for (const motion of this.motions) motion(seconds);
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
