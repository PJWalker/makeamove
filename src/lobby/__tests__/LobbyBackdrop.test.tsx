import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import LobbyBackdrop from "../LobbyBackdrop";
import { buildScene, lightDrift, SCENE_KINDS } from "../backdropScene";
import { paintProgress, PAINT_OUT } from "../slideshow";
import { pack } from "../splat";

describe("the lobby's backdrop", () => {
  it("keeps the canvas decorative and exposes its pause and next controls", () => {
    const markup = renderToStaticMarkup(<LobbyBackdrop />);
    expect(markup).toContain('<canvas class="lobby-backdrop-canvas"');
    expect(markup).toContain('aria-label="Pause background animation"');
    expect(markup).toContain('aria-label="Show another background scene"');
  });

  it("has gone from the old scene once it's unpainted", () => {
    expect(paintProgress(Infinity, PAINT_OUT)).toBe(0);
    expect(paintProgress(Infinity, 0)).toBe(1);
  });
});

describe.each(SCENE_KINDS)("the %s scene", (kind) => {
  const seed = `test ${kind}`;
  const scene = buildScene(kind, seed);

  it("shows a party of four, with what lights they carry lighting the scene", () => {
    expect(scene.party).toHaveLength(4);
    const lit = new Set(
      scene.splats.map((splat) => splat.light).filter((light) => light !== undefined),
    );
    expect(lit.size).toBeGreaterThan(0);
    for (const light of lit) expect(light).toBeLessThan(scene.lights.length);
  });

  it("sends the wisp off to scout now and then, and brings it back", () => {
    const seeds = Array.from({ length: 12 }, (_, index) => `${seed} ${String(index)}`);
    const out = seeds.find((each) =>
      buildScene(kind, each).lights.some((light) => light.scouts.length > 0),
    );
    const wisp = out && buildScene(kind, out).lights.find((light) => light.scouts.length > 0);
    const drift = wisp && out ? lightDrift(wisp, out) : () => [0, 0, 0];
    const seconds = Array.from({ length: 1200 }, (_, index) => index / 10);
    const furthest = Math.max(...seconds.map((at) => Math.hypot(...drift(at))));
    expect(furthest).toBeGreaterThan(5);
    const away = seconds.filter((at) => Math.hypot(...drift(at)) > 1);
    expect(away.length).toBeGreaterThan(0);
    expect(away.length).toBeLessThan(seconds.length / 2);
  });

  it("draws a repeatable picture for a seed, but varies with each seed", () => {
    expect(pack(buildScene(kind, "fixed seed").splats)).toEqual(
      pack(buildScene(kind, "fixed seed").splats),
    );
    expect(pack(buildScene(kind, "first seed").splats)).not.toEqual(
      pack(buildScene(kind, "second seed").splats),
    );
    // Four full scene builds take a couple of seconds alone, more under coverage.
  }, 30_000);
});
