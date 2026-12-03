/* eslint-disable @typescript-eslint/no-magic-numbers */
import { uniform, uniformArray } from "three/tsl";
import { Matrix3, Matrix4, Vector2, Vector3 } from "three/webgpu";
import { VIEWER } from "./sceneRecipe";
import type { Vec3 } from "./splat";

/*
 * The values the splat shaders (splatShaders.ts) take from the stage, and
 * the lights they're lit by.
 */

export interface SplatLight {
  at: Vector3;
  /** How far it has wandered from where it started, which the splats that belong to it follow. */
  moved: Vector3;
  colour: Vector3;
  /** What its own glowing splats are tinted by: white, unless its colour is changing. */
  tint: Vector3;
  reach: number;
}

/** The values the shaders take from the stage, updated each frame. */
export function splatUniforms(lights: readonly SplatLight[], partyAt: readonly Vec3[] = []) {
  const paddedParty = Array.from({ length: 4 }, (_, index) => {
    const pos = partyAt[index];
    return pos ? new Vector3(...pos) : new Vector3(0, -100, 0);
  });
  return {
    viewport: uniform(new Vector2(1, 1)),
    /** The projection's scale along each screen axis. */
    focal: uniform(new Vector2(1, 1)),
    /** The camera's rotation, from its own axes into the world's. */
    cameraTurn: uniform(new Matrix3()),
    /** Camera position in world space, for grazing Fresnel rim lighting. */
    cameraPos: uniform(new Vector3(...VIEWER.eye)),
    /** View and projection matrices for compute-stage splat projection. */
    viewMatrix: uniform(new Matrix4()),
    projMatrix: uniform(new Matrix4()),
    time: uniform(0),
    drawProgress: uniform(1),
    /** Current painterly rack-focus distance (metres from camera). */
    focusDepth: uniform(8),
    /** Current world position of the scouting wisp (or far below if none), for reactive dungeon glows. */
    wispAt: uniform(new Vector3(0, -100, 0)),
    /** Four party torso centres for analytical soft shadows on walls and floor. */
    partyAt: uniformArray<"vec3">(paddedParty, "vec3"),
    lightAt: uniformArray<"vec3">(
      lights.map((light) => light.at),
      "vec3",
    ),
    lightMoved: uniformArray<"vec3">(
      lights.map((light) => light.moved),
      "vec3",
    ),
    lightColour: uniformArray<"vec3">(
      lights.map((light) => light.colour),
      "vec3",
    ),
    lightReach: uniformArray<"float">(
      lights.map((light) => light.reach),
      "float",
    ),
    flicker: uniformArray<"float">(
      lights.map(() => 1),
      "float",
    ),
    /** How each light's own glowing splats are tinted now, for a light that changes colour. */
    lightTint: uniformArray<"vec3">(
      lights.map((light) => light.tint),
      "vec3",
    ),
    ambient: uniform(new Vector3()),
    haze: uniform(new Vector3()),
    /** How thick the air is: 1 for a cave's, less for clear air. */
    fog: uniform(1),
    /** How hard the wind blows, 0 to 1: it carries snow and leaves, and stirs cloth. */
    wind: uniform(0.3),
  };
}
export type SplatUniforms = ReturnType<typeof splatUniforms>;
