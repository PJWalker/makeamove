/* eslint-disable @typescript-eslint/no-magic-numbers */
import { Scene, Vector3 } from "three/webgpu";
import type { PerspectiveCamera, WebGPURenderer } from "three/webgpu";
import { lightDrift } from "./backdropScene";
import type { SceneKind } from "./backdropScene";
import type { SceneResult } from "./sceneWorker";
import { hex } from "./splat";
import type { Vec3 } from "./splat";
import splatCloud from "./splatCloud";
import { BURST } from "./splatShaders";

/*
 * One backdrop scene, built off the main thread (sceneWorker.ts), ready to
 * draw: its splat cloud and its lights, which flicker and wander.
 */

/** The colour a changing light was made in, and the others it passes through, slowly, in turn. */
const MADE_IN: Vec3 = [0.42, 0.68, 1];
const HUES: Vec3[] = [MADE_IN, [0.72, 0.45, 1], [0.38, 1, 0.62], [1, 0.72, 0.32], [1, 0.42, 0.68]];
/** Seconds a changing light takes to move from one colour to the next. */
const HUE_SECONDS = 7;

/** A changing light's colour at a moment, relative to the colour it was made in. */
function hueAt(seconds: number, index: number): Vec3 {
  const along = seconds / HUE_SECONDS + index * 1.7;
  const step = Math.floor(along);
  const blend = (1 - Math.cos((along - step) * Math.PI)) / 2;
  const from = HUES[step % HUES.length] ?? MADE_IN;
  const to = HUES[(step + 1) % HUES.length] ?? MADE_IN;
  const channel = (at: 0 | 1 | 2) => (from[at] + (to[at] - from[at]) * blend) / MADE_IN[at];
  return [channel(0), channel(1), channel(2)];
}

/** How strongly a light that comes in bursts burns at a moment, in step with the breath's splats (splatShaders.ts). */
function burstAt(seconds: number) {
  const along = (seconds / BURST.every) % 1;
  const rise = Math.min(1, along / 0.04);
  const fall = Math.min(1, Math.max(0, (BURST.lasts + 0.25 - along) / 0.2));
  return 0.08 + 0.92 * Math.min(rise, fall);
}

/** Distant thunderstorm lightning: a sharp double-flash every ~12 s, dark in between. */
function lightningAt(seconds: number) {
  const along = (seconds / 12.7) % 1;
  const first = Math.exp(-(((along - 0.08) / 0.006) ** 2));
  const second = 0.75 * Math.exp(-(((along - 0.105) / 0.008) ** 2));
  return 0.02 + Math.min(1, first + second) * 2.2;
}

/** How brightly a light burns at a moment: a slow swell with quicker flutters over it. */
const flickerAt = (seconds: number, period: number, index: number) =>
  1 +
  0.09 * Math.sin((seconds * Math.PI * 2) / period) +
  0.06 * Math.sin(seconds * 11.3 + index * 1.7) +
  0.04 * Math.sin(seconds * 23.1 + index * 4.1);

export type SceneView = ReturnType<typeof sceneView>;

export interface SceneViewSpec {
  kind: SceneKind;
  seed: string;
  built: SceneResult;
  dark: string;
  useCompute: boolean;
}

/** Sets a scene up, its far dark fading into its sky, or `dark` (a CSS colour); its lights' motion is timed from when it was made. */
export function sceneView({ kind, seed, built, dark, useCompute }: SceneViewSpec) {
  const { splats, brushes, lights: rawLights, partyAt, ambient, fog, sky, wind } = built;
  const lights = rawLights.map((light) => ({
    ...light,
    start: new Vector3(...light.at),
    at: new Vector3(...light.at),
    moved: new Vector3(),
    colour: new Vector3(...light.colour),
    made: new Vector3(...light.colour),
    tint: new Vector3(1, 1, 1),
    drift: lightDrift(light, seed),
  }));
  const cloud = splatCloud({ data: splats, brushes, lights, partyAt, useCompute });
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
    /** Draws nothing until the renderer has the shaders ready. */
    compile: (renderer: WebGPURenderer, camera: PerspectiveCamera) => {
      const alone = new Scene();
      alone.add(cloud.mesh);
      return renderer.compileAsync(alone, camera);
    },
    /** Sets the lights and motion for a moment, `since` seconds after the scene first showed. */
    at(seconds: number, since: number) {
      uniforms.time.value = seconds;
      let focusTarget = 8;
      let foundWisp = false;
      for (const [index, light] of lights.entries()) {
        light.moved.set(...light.drift(Math.max(0, since)));
        light.at.copy(light.start).add(light.moved);
        const burst = light.bursting ? burstAt(seconds) : 1;
        const flash = light.lightning ? lightningAt(seconds) : 1;
        uniforms.flicker.array[index] = light.lightning
          ? flash
          : flickerAt(seconds, light.period, index) * burst;
        if (light.shifting) {
          light.tint.set(...hueAt(seconds, index));
          light.colour.copy(light.made).multiply(light.tint);
        }
        if (light.scouts.length > 0 && !foundWisp) {
          foundWisp = true;
          uniforms.wispAt.value.copy(light.at);
          // Gently rack-focus deeper into the scene as the scouting wisp flies out.
          const wispDepth = Math.max(4, 5.2 - light.at.z);
          focusTarget = 8 + (wispDepth - 8) * 0.6;
        }
      }
      uniforms.focusDepth.value += (focusTarget - uniforms.focusDepth.value) * 0.06;
    },
    dispose: () => {
      cloud.mesh.removeFromParent();
      cloud.dispose();
    },
  };
}
