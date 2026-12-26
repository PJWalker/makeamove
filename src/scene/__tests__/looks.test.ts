import { AlphaFilter, Container, Graphics, Mesh, MeshGeometry, Sprite, Texture } from "pixi.js";
import { describe, expect, it } from "vitest";
import { looksOf, sameLooks } from "../render/looks";

/** A drawing deep in a stage, and whether it looks the same after a change. */
function stage() {
  const world = new Container();
  const layer = new Container();
  const root = new Container();
  const drawing = new Graphics().rect(0, 0, 10, 10).fill(0xff_00_00);
  world.addChild(layer);
  layer.addChild(root);
  root.addChild(drawing);
  const same = (change?: () => void) => {
    const before = looksOf([layer]);
    change?.();
    return sameLooks(before, looksOf([layer]));
  };
  return { world, layer, root, drawing, same };
}

describe("whether a drawing has changed", () => {
  it("is the same when nothing happens, or it's put where it was", () => {
    const { root, drawing, same } = stage();
    root.position.set(5, 6);
    expect(same()).toBe(true);
    expect(
      same(() => {
        root.position.set(5, 6);
        root.alpha = 1;
        drawing.visible = true;
      }),
    ).toBe(true);
  });

  it("changes with anything in it, or the view it's in", () => {
    const { world, root, drawing, same } = stage();
    const sprite = new Sprite();
    const changes: (() => void)[] = [
      () => root.position.set(1, 2),
      () => (root.rotation = 1),
      () => (drawing.alpha = 0.5),
      () => (drawing.tint = 0x00_ff_00),
      () => (drawing.visible = false),
      () => (drawing.visible = true),
      () => drawing.clear().circle(0, 0, 4).fill(0x00_00_ff),
      () => root.addChild(sprite),
      () => (sprite.texture = Texture.WHITE),
      () => {
        root.setChildIndex(sprite, 0);
      },
      () => root.removeChildren(0, 1),
      () => world.scale.set(2),
    ];
    for (const change of changes) expect(same(change), String(change)).toBe(false);
  });

  it("doesn't mind what's hidden changing until it's shown", () => {
    const { root, drawing, same } = stage();
    root.visible = false;
    expect(same(() => (drawing.alpha = 0.2))).toBe(true);
    expect(same(() => (root.visible = true))).toBe(false);
  });

  it("can't tell with drawings and filters that change uncounted", () => {
    const { root, same } = stage();
    const mesh = new Mesh({ geometry: new MeshGeometry({}), texture: Texture.WHITE });
    root.addChild(mesh);
    expect(same()).toBe(false);
    mesh.visible = false;
    expect(same()).toBe(true);
    root.filters = [new AlphaFilter()];
    expect(same()).toBe(false);
  });
});
