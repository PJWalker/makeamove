/* eslint-disable @typescript-eslint/no-magic-numbers */
import seededRandom from "../lib/seededRandom";
import { PARTY } from "./party";
import cave from "./scenes/cave";
import castle from "./scenes/castle";
import cavern from "./scenes/cavern";
import forest from "./scenes/forest";
import lair from "./scenes/lair";
import mountain from "./scenes/mountain";
import type { Built, Light, SceneRecipe } from "./sceneRecipe";
import { add, sub } from "./splat";
import type { Splat, Vec3 } from "./splat";
import flightPlan from "./wispFlight";

/*
 * The lobby's backdrop, as a cloud of Gaussian splats: the adventuring party
 * (party.ts) seen from behind, making their way through one of several
 * scenes (scenes/), each laid out afresh from a seed.
 */

const RECIPES = { cave, forest, castle, cavern, lair, mountain } satisfies Record<
  string,
  SceneRecipe
>;

export type SceneKind = keyof typeof RECIPES;
/** Every kind of scene, in a fixed order, so a kind can be picked by its index. */
export const SCENE_KINDS = Object.keys(RECIPES) as SceneKind[];

export interface BackdropScene {
  kind: SceneKind;
  splats: Splat[];
  /** The warrior's torch, the ranger's torch, the wizard's wisp, then the scene's own. */
  lights: Light[];
  /** Torso centres of the party members, for analytical soft shadows. */
  partyAt: Vec3[];
  ambient: Vec3;
  fog: number;
  sky: Vec3 | undefined;
  wind: number;
  party: string[];
}

/** A seed for a scene no one has seen before. */
export const freshSeed = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

export function buildScene(kind: SceneKind, seed = freshSeed()): BackdropScene {
  const splats: Splat[] = [];
  const built: Built = RECIPES[kind](seededRandom(seed), splats);
  const { lights, partyAt = [], ambient, fog = 1, sky, wind = 0.3 } = built;
  return { kind, splats, lights, partyAt, ambient, fog, sky, wind, party: PARTY };
}

/** The wisp bobs about the wizard's hand, and now and then flies off to scout one of `places`. */
function wispDrift(home: Vec3, places: readonly Vec3[], seed: string) {
  const flight = flightPlan(`${seed}:scouting`, (random) =>
    sub(places[Math.floor(random() * places.length)] ?? home, home),
  );
  return (seconds: number): Vec3 =>
    add(flight(seconds), [
      Math.sin(seconds * 0.7) * 0.09,
      Math.sin(seconds * 1.13) * 0.09,
      Math.cos(seconds * 0.61) * 0.06,
    ]);
}

/** Where a light of the scene built from `seed` has moved to at a moment, from where it started. */
export function lightDrift(light: Light, seed: string): (seconds: number) => Vec3 {
  return light.scouts.length > 0 ? wispDrift(light.at, light.scouts, seed) : () => [0, 0, 0];
}
