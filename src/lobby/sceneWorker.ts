import { workerClient } from "../lib/workerRpc";
import type { SceneKind } from "./backdropScene";
import type { Light } from "./sceneRecipe";
import type { Vec3 } from "./splat";

/*
 * Builds a backdrop scene (backdropScene.ts) off the main thread, so the
 * lobby can respond while its hundred thousand splats are laid down and
 * packed.
 */

export interface SceneTask {
  type: "build";
  kind: SceneKind;
  seed: string;
}

export interface SceneResult {
  type: "build";
  /** The splats, packed (splat.ts). */
  splats: Float32Array;
  lights: Light[];
  /** Torso centres of the four party members, for analytical soft shadows. */
  partyAt: Vec3[];
  ambient: Vec3;
  fog: number;
  /** The open sky's colour, if it has one (sceneRecipe.ts). */
  sky: Vec3 | undefined;
  wind: number;
  /** The brush strokes the splats are painted with (brushAtlas.ts). */
  brushes: Uint8Array;
}

/** Builds a scene in the scene worker (scene.worker.ts). */
export const buildSceneOffThread = workerClient<SceneTask, SceneResult>(
  () => new Worker(new URL("scene.worker.ts", import.meta.url), { type: "module" }),
  "Backdrop scene worker",
);
