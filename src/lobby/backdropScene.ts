import { Diorama } from "./diorama/diorama";
import type { Vec3 } from "./diorama/kit";
import castle from "./scenes/castle";
import cave from "./scenes/cave";
import cavern from "./scenes/cavern";
import forest from "./scenes/forest";
import lair from "./scenes/lair";
import mountain from "./scenes/mountain";

/* eslint-disable @typescript-eslint/no-magic-numbers */
/*
 * The lobby's backdrop scenes, as cel-shaded dioramas (diorama/): the
 * adventuring party (diorama/party.ts) seen from behind, making their way
 * through one of several scenes (scenes/), each laid out afresh from a seed.
 */

const RECIPES = { cave, forest, castle, cavern, lair, mountain } satisfies Record<
  string,
  (d: Diorama, seed: string) => void
>;

export type SceneKind = keyof typeof RECIPES;
/** Every kind of scene, in a fixed order, so a kind can be picked by its index. */
export const SCENE_KINDS = Object.keys(RECIPES) as SceneKind[];

/** Where the viewer stands and looks, and their vertical field of view in degrees. */
export const VIEWER = { eye: [0, 2.4, 5.2] as Vec3, target: [0, 2.15, -20] as Vec3, fov: 50 };

/** A seed for a scene no one has seen before. */
export const freshSeed = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

/** Lays out a scene of `kind` from `seed`, ready to draw. */
export function buildScene(kind: SceneKind, seed = freshSeed()) {
  const diorama = new Diorama(seed);
  RECIPES[kind](diorama, seed);
  diorama.finish();
  return { kind, diorama };
}
export type BackdropScene = ReturnType<typeof buildScene>;
