import { afterEach, expect, it, vi } from "vite-plus/test";
import { Doc } from "yjs";
import { rootOf } from "../../data/schema";
import { campaignShape } from "../schema";

afterEach(() => {
  vi.restoreAllMocks();
});

it("leaves out folders stored without a name, saying so once, and keeps what's stored", () => {
  const warn = vi.spyOn(console, "warn").mockReturnValue(undefined);
  const doc = new Doc();
  const { sceneFolders } = rootOf(doc, campaignShape);
  doc.getMap("sceneFolders").set("bad", {});
  doc.getMap("sceneFolders").set("good", { name: "Crypts" });
  expect(sceneFolders.values()).toEqual([{ name: "Crypts" }]);
  sceneFolders.values();
  expect(warn).toHaveBeenCalledOnce();
  expect(doc.getMap("sceneFolders").has("bad")).toBe(true);
});

it("ignores a canvas colour that isn't one", () => {
  const warn = vi.spyOn(console, "warn").mockReturnValue(undefined);
  const { scenes } = rootOf(new Doc(), campaignShape);
  scenes.set("s", { name: "Crypt" });
  scenes.get("s")!.y.set("canvasColour", "not a colour");
  expect(scenes.get("s")!.get("canvasColour")).toBeUndefined();
  expect(warn).toHaveBeenCalledOnce();
});
