import { describe, expect, it, vi } from "vite-plus/test";
import * as Y from "yjs";
import { rootOf } from "../../data/schema";
import { sceneShape } from "../schema";

/** An element stored as a scene holds it, as the scene reads it back. */
function readElement(_id: string, fields: Record<string, unknown>) {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const doc = new Y.Doc();
  doc.getMap("elements").set("e", new Y.Map(Object.entries(fields)));
  return rootOf(doc, sceneShape).elements.view("e") ?? null;
}
const stored = (fields: Record<string, unknown>) => fields;

const base = {
  layer: "over",
  z: "a",
  locked: false,
  createdBy: "gm",
  x: 0,
  y: 0,
  w: 10,
  h: 10,
  rot: 0,
};

describe("reading scene elements", () => {
  it("reads token elevation without changing its map position", () => {
    expect(readElement("e", { ...base, type: "token", elevation: 12.5 })).toMatchObject({
      x: 0,
      y: 0,
      elevation: 12.5,
    });
    expect(readElement("e", { ...base, type: "token" })?.type).toBe("token");
  });

  it("skips tokens with invalid elevation while retaining their stored data", () => {
    for (const elevation of [-1, Infinity, Number.NaN, "high"]) {
      vi.restoreAllMocks();
      const doc = new Y.Doc();
      const item = new Y.Map(Object.entries({ ...base, type: "token", elevation }));
      doc.getMap("elements").set("bad", item);
      doc.getMap("elements").set("good", new Y.Map(Object.entries({ ...base, type: "token" })));
      const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const { elements } = rootOf(doc, sceneShape);
      expect(elements.view("bad")).toBeUndefined();
      expect(elements.view("bad")).toBeUndefined();
      expect(elements.view("good")?.type).toBe("token");
      expect(item.get("elevation")).toEqual(elevation);
      expect(warning).toHaveBeenCalledTimes(1);
      warning.mockRestore();
    }
  });

  it("reads a polygon shape with its corners", () => {
    const m = stored({
      ...base,
      type: "shape",
      shape: "polygon",
      points: [0, 0, 5, 0, 0, 5],
      bw: 10,
      bh: 10,
    });
    expect(readElement("e", m)?.type).toBe("shape");
  });

  it("skips a polygon without its corners, rather than failing to draw the scene", () => {
    expect(readElement("e", stored({ ...base, type: "shape", shape: "polygon" }))).toBeNull();
    expect(
      readElement(
        "e",
        stored({
          ...base,
          type: "effect",
          effect: "fog",
          shape: "polygon",
          points: [0, 0],
          bw: 10,
          bh: 10,
        }),
      ),
    ).toBeNull();
  });

  it("reads shapes that have no corners of their own", () => {
    expect(readElement("e", stored({ ...base, type: "shape", shape: "circle" }))?.type).toBe(
      "shape",
    );
  });

  it("reads text in the plain sans, bold, upright, when it has no style of its own", () => {
    expect(readElement("e", stored({ ...base, type: "text", text: "Here" }))).toMatchObject({
      font: "sans",
      bold: true,
      italic: false,
    });
  });

  it("reads text in its own font, weight and slant", () => {
    const el = { ...base, type: "text", text: "Here", font: "hand", bold: false, italic: true };
    expect(readElement("e", stored(el))).toMatchObject({ font: "hand", bold: false, italic: true });
  });

  it("skips a map whose tiles don't fit its image, rather than failing to draw it", () => {
    const image = { hash: "h", mime: "image/webp", width: 3000, height: 1000 };
    const map = (tiles: unknown) =>
      readElement("e", stored({ ...base, type: "map", image: { ...image, tiles } }));
    // 3000 × 1000 in 1024 px tiles: 3 × 1, then 2 × 1, then 1.
    expect(map({ levels: [["a", "b", "c"], ["d", "e"], ["f"]] })?.type).toBe("map");
    expect(map({ levels: [["a", "b"], ["d", "e"], ["f"]] })).toBeNull();
    expect(
      map({
        levels: [
          ["a", "b", "c"],
          ["d", "e"],
        ],
      }),
    ).toBeNull();
  });
});
