import { renderToStaticMarkup } from "react-dom/server";
import { PointLight, SpotLight } from "@pixi/3d";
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
  return diorama.meshes().flatMap((mesh) => Array.from(mesh.geometry.positions, Number));
}

/** Where each of a scene's point lights is, seconds into it. */
function lightsAt(kind: SceneKind, seed: string, times: readonly number[]) {
  const { diorama } = buildScene(kind, seed);
  const lights = diorama.lights.filter((light) => light instanceof PointLight);
  return times.map((seconds) => {
    diorama.pose(seconds);
    return lights.map((light) => light.getGlobalPosition());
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
    // Pick the furthest point with enough runway left in the 120s window for the wisp to return home.
    const window = (wisp ?? []).slice(0, 520);
    const furthest = window.indexOf(Math.max(...window));
    expect((wisp ?? []).slice(furthest).some((distance) => distance < 0.5)).toBe(true);
  }, 60_000);

  it("draws a repeatable picture for a seed, but varies with each seed", () => {
    expect(picture(kind, "fixed seed")).toEqual(picture(kind, "fixed seed"));
    expect(picture(kind, "first seed")).not.toEqual(picture(kind, "second seed"));
    // Four full scene builds take a couple of seconds alone, more under coverage.
  }, 120_000);
});

describe("the lair's dragon breath shadows", () => {
  it("casts shadows from a SpotLight covering the party during a roar", () => {
    const { diorama } = buildScene("lair", "breath shadow test");
    const breathSpot = diorama.lights.find((light) => light instanceof SpotLight);
    expect(breathSpot).toBeDefined();
    expect(breathSpot?.canCastShadow).toBe(true);
    expect(breathSpot?.coneAngle).toBeLessThan(90);

    // Mid-roar (breathPhase peaks around 1–2.5s into the 8s cycle).
    diorama.pose(1.5);
    expect(breathSpot?.intensity ?? 0).toBeGreaterThan(0);

    const world = breathSpot!.getGlobalTransform();
    const { elements } = world;
    const origin = { x: elements[12] ?? 0, y: elements[13] ?? 0, z: elements[14] ?? 0 };
    // SpotLight shines along its local -Z axis.
    const rawDir: [number, number, number] = [
      -(elements[8] ?? 0),
      -(elements[9] ?? 0),
      -(elements[10] ?? 0),
    ];
    const dirLen = Math.hypot(...rawDir);
    const dir: [number, number, number] = [
      rawDir[0] / dirLen,
      rawDir[1] / dirLen,
      rawDir[2] / dirLen,
    ];
    expect(dir[2]).toBeGreaterThan(0);

    const coneCos = Math.cos((breathSpot!.coneAngle * Math.PI) / 180);
    const covered = diorama.party.filter(([px, py, pz]) => {
      const dx = px - origin.x;
      const dy = py + 1 - origin.y;
      const dz = pz - origin.z;
      const dist = Math.hypot(dx, dy, dz);
      const cosAngle = (dx * dir[0] + dy * dir[1] + dz * dir[2]) / dist;
      return dist < breathSpot!.range && cosAngle > coneCos;
    });
    expect(covered.length).toBeGreaterThan(0);
  });
});
