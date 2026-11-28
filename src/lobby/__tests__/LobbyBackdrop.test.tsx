import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import LobbyBackdrop from "../LobbyBackdrop";
import { buildScene, lightDrift, SCENE_KINDS } from "../backdropScene";
import { paintProgress, PAINT_OUT } from "../slideshow";
import { MOTION, pack } from "../splat";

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

  it("shows a party of four with two torches and the wizard's wisp", () => {
    expect(scene.party).toHaveLength(4);
    const flames = new Set(
      scene.splats.filter((splat) => splat.motion === MOTION.flame).map((splat) => splat.light),
    );
    expect(flames.has(0) && flames.has(1)).toBe(true);
    expect(scene.splats.some((splat) => splat.light === 2 && splat.glow)).toBe(true);
  });

  it("sends the wisp off to scout now and then, and brings it back", () => {
    const wisp = scene.lights.find((light) => light.scouts.length > 0);
    const drift = wisp ? lightDrift(wisp, seed) : () => [0, 0, 0];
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
  });
});
