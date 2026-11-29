/* eslint-disable @typescript-eslint/no-magic-numbers */
import { Scene, Vector3 } from "three/webgpu";
import type { PerspectiveCamera, WebGPURenderer } from "three/webgpu";
import { lightDrift } from "./backdropScene";
import type { SceneKind } from "./backdropScene";
import type { SceneResult } from "./sceneWorker";
import { hex } from "./splat";
import splatCloud from "./splatCloud";

/*
 * One backdrop scene, built off the main thread (sceneWorker.ts), ready to
 * draw: its splat cloud and its lights, which flicker and wander.
 */

/** How brightly a light burns at a moment: a slow swell with quicker flutters over it. */
const flickerAt = (seconds: number, period: number, index: number) =>
  1 +
  0.09 * Math.sin((seconds * Math.PI * 2) / period) +
  0.06 * Math.sin(seconds * 11.3 + index * 1.7) +
  0.04 * Math.sin(seconds * 23.1 + index * 4.1);

export type SceneView = ReturnType<typeof sceneView>;

/** Sets a scene up, its far dark fading into its sky, or `dark` (a CSS colour); its lights' motion is timed from when it was made. */
export function sceneView(
  kind: SceneKind,
  seed: string,
  { splats, brushes, lights: built, ambient, fog, sky, wind }: SceneResult,
  dark: string,
) {
  const lights = built.map((light) => ({
    ...light,
    start: new Vector3(...light.at),
    at: new Vector3(...light.at),
    moved: new Vector3(),
    colour: new Vector3(...light.colour),
    drift: lightDrift(light, seed),
  }));
  const cloud = splatCloud(splats, brushes, lights);
  const { uniforms } = cloud;
  uniforms.ambient.value.set(...ambient);
  uniforms.fog.value = fog;
  uniforms.wind.value = wind;
  // The sky behind, or the clear colour, in linear light, so the far dark meets it seamlessly.
  const behind = sky ?? hex(dark);
  uniforms.haze.value.set(...behind);
  return {
    kind,
    /** What shows behind it, in linear light. */
    sky: behind,
    cloud,
    /** Its splats, packed, for the next scene's strokes to fly in from. */
    data: splats,
    /** Draws nothing until the renderer has the shaders ready. */
    compile: (renderer: WebGPURenderer, camera: PerspectiveCamera) => {
      const alone = new Scene();
      alone.add(cloud.mesh);
      return renderer.compileAsync(alone, camera);
    },
    /** Sets the lights and motion for a moment, `since` seconds after the scene first showed. */
    at(seconds: number, since: number) {
      uniforms.time.value = seconds;
      for (const [index, light] of lights.entries()) {
        light.moved.set(...light.drift(Math.max(0, since)));
        light.at.copy(light.start).add(light.moved);
        uniforms.flicker.array[index] = flickerAt(seconds, light.period, index);
      }
    },
    dispose: () => {
      cloud.mesh.removeFromParent();
      cloud.dispose();
    },
  };
}
