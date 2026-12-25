import { HeightStroke, fillShape } from "../heightField";
import type { Point } from "../grid";
import { byteOf } from "../relief";
import { placeShape } from "./shape";
import { coalesced } from "./types";
import type { ToolContext, ToolPress } from "./types";

const LOOK = { stroke: "#ffd27aff", fill: "#ffd27a30", width: 2, layer: "over" } as const;

/** The brush's radius, in world px. */
const brushRadius = (c: ToolContext) => (c.tools.heightTool.value.size * c.heights.cell) / 2;

/** Ring the part of the map the brush covers at `at`. */
export function showBrush(c: ToolContext, at: Point) {
  const size = 2 * brushRadius(c);
  c.renderer.draft = {
    kind: "shape",
    shape: "circle",
    t: { ...at, w: size, h: size, rot: 0 },
    paint: { stroke: LOOK.stroke, fill: "#00000000" },
    width: LOOK.width,
    layer: LOOK.layer,
  };
  c.renderer.invalidate("overlay");
}

/**
 * The Height tool (the GM's): paint how high the map under the pointer is,
 * with a brush or by drawing a shape to fill. What's painted is set to the
 * height chosen, so 0 brings it back down to the ground.
 */
export const height: ToolPress = (c, e, world) => {
  if (!c.gm) return null;
  const { level, paint, soft } = c.tools.heightTool.value;
  const target = byteOf(level);
  if (paint !== "brush")
    return placeShape(c, e, world, paint, {
      key: "height",
      style: LOOK,
      place: (shape) => {
        const map = c.heights.mapAt(shape);
        const field = map && c.heights.fieldOf(map);
        if (field) void c.heights.commit(map.id, fillShape({ field, map }, shape, target));
      },
    });
  const map = c.heights.mapAt(world);
  const base = map && c.heights.fieldOf(map);
  if (!base) return null;
  const stroke = new HeightStroke({ field: base, map }, { radius: brushRadius(c), soft }, target);
  const to = (p: Point) => {
    stroke.to(p);
    showBrush(c, p);
    c.heights.show(map.id, stroke.field);
  };
  to(world);
  return {
    kind: "height",
    move(event) {
      for (const [, p] of coalesced(c, event)) to(p);
    },
    end() {
      void c.heights.commit(map.id, stroke.field);
    },
    cancel() {
      c.heights.show(map.id, null);
    },
  };
};
