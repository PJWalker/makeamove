import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, test } from "./browser-test";
import { createCampaign, settled } from "./e2e-helpers";
import ErrorBoundary from "../src/ui/ErrorBoundary";

test("a part that breaks is replaced, leaves the rest alone, and can be tried again", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host, { onCaughtError: () => undefined });
  let broken = true;
  function Fragile() {
    if (broken) throw new Error("bad record");
    return createElement("p", null, "mended");
  }
  await act(() =>
    root.render([
      createElement(ErrorBoundary, {
        key: "a",
        what: "The chat",
        children: createElement(Fragile),
      }),
      createElement("p", { key: "b" }, "neighbour"),
    ]),
  );
  expect(host.textContent).toContain("The chat hit a problem.");
  expect(host.textContent).toContain("neighbour");
  broken = false;
  await act(() => host.querySelector("button")!.click());
  expect(host.textContent).toContain("mended");
  expect(host.textContent).not.toContain("hit a problem");
  await act(() => root.unmount());
  host.remove();
});

test("the map starts again after the graphics card drops it", async ({ page }) => {
  await createCampaign(page, "Graphics reset");
  await settled(page);
  const shown = () => document.querySelector<HTMLCanvasElement>(".scene-canvas canvas");
  await expect.poll(shown).not.toBeNull();
  const lost = shown()!;
  lost.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext();
  await expect.poll(() => shown() !== null && shown() !== lost).toBe(true);
});
