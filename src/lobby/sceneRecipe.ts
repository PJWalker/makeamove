import type { Splat, Vec3 } from "./splat";

/*
 * What a backdrop scene (scenes/) is made of: its splats, the lights that
 * fall on them, and the faint light that reaches everywhere else.
 */

export interface Light {
  at: Vec3;
  /** Linear RGB, scaled by how bright the light is. */
  colour: Vec3;
  /** How far its light reaches. */
  reach: number;
  /** Seconds for the slowest swell of its flicker. */
  period: number;
  /** Places it flies off to scout now and then, as the wisp does; see `lightDrift`. */
  scouts: Vec3[];
  /** Whether it slowly changes colour, as the wizard's light does. */
  shifting?: boolean;
  /** Whether it blazes only in bursts, as a dragon's breath does. */
  bursting?: boolean;
  /** Whether it flashes briefly like distant thunderstorm lightning. */
  lightning?: boolean;
}

export interface Built {
  /** The party's lights come first (party.ts), then the scene's own. */
  lights: Light[];
  /** Torso centres of the four party members, for analytical soft shadows on walls and floor. */
  partyAt?: Vec3[] | undefined;
  /** Linear RGB light that falls everywhere, however far from the lights. */
  ambient: Vec3;
  /** How thick the air is, 1 for a cave's; less lets far things show more clearly. */
  fog?: number;
  /** The colour of the open sky and the far haze, in linear RGB; the lobby's dark if there's none. */
  sky?: Vec3 | undefined;
  /** How hard the wind blows, from 0 for still air to 1 for a gale. */
  wind?: number;
}

/** Lays a scene's splats into `splats`, from one stream of random numbers. */
export type SceneRecipe = (random: () => number, splats: Splat[]) => Built;

/** Some places in a scene for the wisp to scout, each from `place`. */
export const scouting = (place: () => Vec3, count = 12) => Array.from({ length: count }, place);

/** Where the viewer stands and looks, and their vertical field of view in degrees. */
export const VIEWER = { eye: [0, 2.4, 5.2] as Vec3, target: [0, 2.15, -20] as Vec3, fov: 50 };
