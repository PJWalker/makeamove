import { renderToStaticMarkup } from "react-dom/server";
import { PointLight, Vector3 } from "three/webgpu";
import type { Mesh } from "three/webgpu";
import { describe, expect, it } from "vite-plus/test";
import LobbyBackdrop from "../LobbyBackdrop";
import { buildScene, SCENE_KINDS } from "../backdropScene";
import type { SceneKind } from "../backdropScene";

describe("the lobby's backdrop", () => {
  it("keeps the canvas decorative and exposes its pause and next controls", () => {
    const markup = renderToStaticMarkup(<LobbyBackdrop />);
    expect(markup).toContain('<canvas class="lobby-backdrop-canvas"');
    expect(markup).toContain('aria-label="Pause background animation"');
    expect(markup).toContain('aria-label="Show another background scene"');
  });
});

/** Every vertex of a scene, in order, so two layouts can be compared. */
function picture(kind: SceneKind, seed: string) {
  const { diorama } = buildScene(kind, seed);
  return diorama
    .meshes()
    .flatMap((mesh: Mesh) => Array.from(mesh.geometry.getAttribute("position").array, Number));
}

/** Where each of a scene's point lights is, seconds into it. */
function lightsAt(kind: SceneKind, seed: string, times: readonly number[]) {
  const { diorama } = buildScene(kind, seed);
  const lights = diorama.lights.filter((light) => light instanceof PointLight);
  return times.map((seconds) => {
    diorama.pose(seconds, Infinity);
    diorama.root.updateMatrixWorld(true);
    return lights.map((light) => light.getWorldPosition(new Vector3()));
  });
}

describe.each(SCENE_KINDS)("the %s scene", (kind) => {
  const seed = `test ${kind}`;

  it("sends the wisp off to scout now and then, and brings it back", () => {
    const seconds = Array.from({ length: 600 }, (_, index) => index / 5);
    /** How far the light that wanders furthest (the wisp, when the wizard carries one) is from where it began, at each moment. */
    const wandering = (each: string) => {
      const tracks = lightsAt(kind, each, seconds);
      const first = tracks[0] ?? [];
      const distances = first.map((start, light) =>
        tracks.map((at) => at[light]?.distanceTo(start) ?? 0),
      );
      return distances.toSorted((one, other) => Math.max(...other) - Math.max(...one))[0] ?? [];
    };
    const seeds = Array.from({ length: 12 }, (_, index) => `${seed} ${String(index)}`);
    const wisp = seeds
      .values()
      .map((each) => wandering(each))
      .find((track) => Math.max(0, ...track) > 5);
    expect(wisp).toBeDefined();
    const furthest = (wisp ?? []).indexOf(Math.max(...(wisp ?? [])));
    expect((wisp ?? []).slice(furthest).some((distance) => distance < 0.5)).toBe(true);
  }, 60_000);

  it("draws a repeatable picture for a seed, but varies with each seed", () => {
    expect(picture(kind, "fixed seed")).toEqual(picture(kind, "fixed seed"));
    expect(picture(kind, "first seed")).not.toEqual(picture(kind, "second seed"));
    // Four full scene builds take a couple of seconds alone, more under coverage.
  }, 30_000);
});
