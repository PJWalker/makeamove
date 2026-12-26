import { Color, Container, Graphics, Matrix, Sprite } from "pixi.js";
import type { ColorSource } from "pixi.js";
import { doorLeaves } from "../doorSwing";
import { shapeOutline } from "../geometry";
import { strokeOutline, hasRealPressure } from "../stroke";
import { AREA_COLOURS, FOG_COLOURS, isPlainToken } from "../types";
import type { SceneElement, ShapeGeometry, ShapePaint, TextStyle } from "../types";
import type { PeerBlobs } from "../../media/images";
import EffectView from "./effects";
import { SdfText } from "./sdfText";
import type { SdfTextOptions } from "./sdfText";
import { ACCENT, cabin, flat, fraunces, INK, textFont } from "./style";
import { iconTextureFor, textureFor } from "./textures";
import { buildMapView } from "./mapView";
import { standUp } from "./view";
import type { View } from "./view";

/**
 * A map pin, drawn PIN.size px across about its centre and scaled: a teardrop
 * in the accent, its point (near the bottom, newElements.ts puts it on the
 * spot) over a soft shadow, and its name under it.
 */
const PIN = { size: 100, labelTop: 56, labelSize: 26, labelOutline: 6, labelWeight: 800 };
const PIN_SVG = `<svg xmlns="http://www.w3.org/2000/svg">
  <ellipse cx="0" cy="46" rx="22" ry="8" fill="#14161c" fill-opacity="0.35"/>
  <path d="M0 46C-18 22-34 6-34-14a34 34 0 0 1 68 0c0 20-16 36-34 60z" fill="#f0bb3b" stroke="#14161c" stroke-width="5" stroke-linejoin="round"/>
  <circle cx="0" cy="-14" r="12" fill="#14161c"/>
</svg>`;

/** What an element's view is drawn from, apart from its transform: a change means a rebuild. */
export function contentKey(element: SceneElement): string {
  switch (element.type) {
    case "map": {
      return `map:${element.image.hash}`;
    }
    case "token": {
      return `token:${element.graphic?.kind === "image" ? element.graphic.image.hash : ""}:${element.graphic?.kind === "icon" ? element.graphic.name : ""}:${element.name}:${element.colour}:${isPlainToken(element) ? "plain" : "disc"}`;
    }
    case "drawing": {
      return `drawing:${element.points.length}:${element.points[0]}:${element.points[1]}:${element.colour}:${element.width}:${element.bw}:${element.bh}`;
    }
    case "shape": {
      return `shape:${element.shape}:${element.shape === "polygon" ? `${element.points.join(",")}:${element.bw}:${element.bh}` : ""}:${element.stroke}:${element.fill}:${element.width}`;
    }
    case "text": {
      return `text:${element.text}:${element.colour}:${element.size}:${element.font}:${element.bold}:${element.italic}:${element.bw}:${element.bh}`;
    }
    case "wall": {
      return `wall:${!!element.door}`;
    }
    case "light": {
      return `light:${element.bright}:${element.dim}:${element.colour}`;
    }
    case "area": {
      return `area:${element.tone}:${element.points.join(",")}:${element.bw}:${element.bh}`;
    }
    case "fog": {
      return `fog:${element.force}:${element.shape}:${element.shape === "polygon" ? `${element.points.join(",")}:${element.bw}:${element.bh}` : ""}`;
    }
    case "pin": {
      return "pin";
    }
    case "effect": {
      return `effect:${element.effect}:${element.colour}:${element.shape}:${element.shape === "polygon" ? `${element.points.join(",")}:${element.bw}:${element.bh}` : ""}`;
    }
  }
}

/** A door's colours: its planks, their edges, its handle, and the shade under it. */
const DOOR = { plank: 0x8a_5a_2b, edge: 0x3b_24_10, iron: 0xd9_b0_60, shade: 0x00_00_00 };

/** A door's leaves from above, swung `open` (0 to 1), in the door's own frame. */
function drawDoor(g: Graphics, w: number, cell: number, open: number) {
  g.clear();
  const thick = Math.max(5, cell * 0.11);
  for (const { hinge, tip } of doorLeaves(w, cell, open)) {
    const at = (p: number) => ({
      x: hinge.x + (tip.x - hinge.x) * p,
      y: hinge.y + (tip.y - hinge.y) * p,
    });
    const line = (from: number, to: number, colour: number, width: number, alpha = 1) => {
      const a = at(from);
      const b = at(to);
      g.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ color: colour, width, alpha, cap: "butt" });
    };
    line(0, 1, DOOR.shade, thick * 1.9, 0.22);
    line(0, 1, DOOR.edge, thick + 3);
    line(0.03, 0.97, DOOR.plank, thick);
    // Iron bands, and a ring to pull.
    for (const band of [0.18, 0.62]) line(band, band + 0.05, DOOR.edge, thick);
    const ring = at(0.86);
    g.circle(ring.x, ring.y, thick * 0.3).fill(DOOR.iron);
    g.circle(hinge.x, hinge.y, thick * 0.55).fill(DOOR.edge);
  }
}

/** A shape's outline and inside, painted and drawn in its own frame at its size. */
export function drawShape(
  g: Graphics,
  geo: ShapeGeometry,
  w: number,
  h: number,
  paint: ShapePaint,
  width: number,
) {
  const pts = shapeOutline(geo, w, h).flatMap((p) => [p.x, p.y]);
  g.clear()
    .poly(pts)
    .fill({ color: paint.fill })
    .stroke({ color: paint.stroke, width, join: "round" });
}

/** The width of the dark outline that keeps text on the map readable over any map, at its size. */
export const mapTextOutline = (size: number) => Math.max(2, size / 8);

/** Text on the map: a dark outline keeps it readable over any map. */
export const mapText = (
  look: TextStyle & { size: number },
  colour: ColorSource,
): SdfTextOptions => ({
  font: textFont(look),
  size: look.size,
  fill: colour,
  outline: { color: INK, width: mapTextOutline(look.size) },
  align: "center",
});

/**
 * Build an element's view. `invalidate` asks for a redraw once an image
 * loads; `highlighted` is the token showing as a drop target, if any;
 * `peers` supplies images this device lacks.
 */
export function buildView(
  element: SceneElement,
  key: string,
  invalidate: () => void,
  highlighted: string | null,
  peers: PeerBlobs | null,
): View {
  const root = new Container({ cullable: true });
  switch (element.type) {
    case "map": {
      return buildMapView(element, root, key, invalidate, peers);
    }

    case "token": {
      // The body is drawn 100 px across and scaled; the label stays upright.
      const body = new Container();
      const image = element.graphic?.kind === "image" ? element.graphic.image : undefined;
      const iconName = element.graphic?.kind === "icon" ? element.graphic.name : undefined;
      if (isPlainToken(element)) {
        // The image as it is, fitted inside the token's square.
        void textureFor(image!.hash, peers).then((tex) => {
          if (root.destroyed) return;
          if (!tex) {
            // Missing image: fall back to a plain disc so the token can be found.
            body.addChild(
              new Graphics().circle(0, 0, 50).fill({ color: element.colour, alpha: 0.6 }),
            );
            invalidate();
            return;
          }
          const sprite = new Sprite({ texture: tex, anchor: 0.5 });
          sprite.scale.set(100 / Math.max(tex.width, tex.height));
          body.addChild(sprite);
          invalidate();
        });
      } else {
        // A disc: coloured background, the image or an initial, and a ring.
        // The background stops at the ring, so a see-through colour doesn't show darker under it.
        const ring = new Graphics().circle(0, 0, 48).stroke({ color: element.colour, width: 5 });
        body.addChild(new Graphics().circle(0, 0, 45.5).fill({ color: element.colour }), ring);
        const initial = new SdfText({
          text: (element.name.trim()[0] ?? "").toUpperCase(),
          font: fraunces(600),
          size: 52,
          fill: 0xff_ff_ff,
          anchor: 0.5,
        });
        body.addChildAt(initial, 1);
        if (iconName)
          void iconTextureFor(iconName).then((tex) => {
            if (!tex || root.destroyed) return;
            initial.visible = false;
            const icon = new Sprite({ texture: tex, anchor: 0.5, width: 64, height: 64 });
            body.addChildAt(icon, 1);
            invalidate();
          });
        if (image) {
          // The initial stands in until the image loads, or if it's missing.
          void textureFor(image.hash, peers).then((tex) => {
            if (!tex || root.destroyed) return;
            initial.visible = false;
            // Fill a circle with the image, cropping its longer side. A
            // texture fill avoids a stencil mask per token.
            const k = 92 / Math.min(tex.width, tex.height);
            const matrix = new Matrix()
              .scale(k, k)
              .translate((-tex.width * k) / 2, (-tex.height * k) / 2);
            const portrait = new Graphics()
              .circle(0, 0, 46)
              .fill({ texture: tex, matrix, textureSpace: "global" });
            body.addChildAt(portrait, 1);
            invalidate();
          });
        }
      }
      const dropHighlight = new Graphics()
        .circle(0, 0, 49)
        .stroke({ color: 0xff_ff_ff, width: 3 })
        .circle(0, 0, 45)
        .stroke({ color: ACCENT, width: 4 });
      dropHighlight.visible = element.id === highlighted;
      const dropFlash = new Graphics().circle(0, 0, 50).stroke({ color: 0xff_ff_ff, width: 10 });
      dropFlash.visible = false;
      body.addChild(dropHighlight, dropFlash);
      const pose = new Container();
      pose.addChild(body);
      root.addChild(pose);

      return {
        root,
        key,
        dropHighlight,
        dropFlash,
        pose,
        apply: (t) => {
          root.position.set(t.x, t.y);
          body.rotation = t.rot;
          body.scale.set(t.w / 100, t.h / 100);
        },
      };
    }

    case "drawing": {
      const g = new Graphics()
        .poly(strokeOutline(element.points, element.width, hasRealPressure(element.points)))
        .fill({ color: element.colour });
      root.addChild(g);
      return {
        root,
        key,
        apply: (t) => {
          root.position.set(t.x, t.y);
          root.rotation = t.rot;
          g.scale.set(t.w / element.bw, t.h / element.bh);
        },
      };
    }

    case "shape": {
      // Redrawn at its size, so the outline keeps its width when resized.
      const g = new Graphics();
      root.addChild(g);
      let size = "";
      return {
        root,
        key,
        apply: (t) => {
          root.position.set(t.x, t.y);
          root.rotation = t.rot;
          const next = `${t.w}x${t.h}`;
          if (next !== size) {
            size = next;
            drawShape(g, element, t.w, t.h, element, element.width);
          }
        },
      };
    }

    case "wall": {
      // Walls and lights are the GM's: players see only their effect, and the doors they know of.
      const g = new Graphics();
      const leaves = element.door ? new Graphics() : undefined;
      if (leaves) root.addChild(leaves);
      root.addChild(g);
      let size = "";
      let width = element.w;
      let drawnDoor = "";
      return {
        root,
        key,
        helper: g,
        ...(leaves && {
          door: leaves,
          swing: (open: number, cell: number) => {
            const next = `${String(width)}:${String(open)}:${String(cell)}`;
            if (next === drawnDoor) return;
            drawnDoor = next;
            g.alpha = 1 - 0.55 * open;
            drawDoor(leaves, width, cell, open);
          },
        }),
        apply: (t) => {
          root.position.set(t.x, t.y);
          root.rotation = t.rot;
          width = t.w;
          const next = `${t.w}`;
          if (next === size) return;
          size = next;
          const colour = element.door ? 0xe0_a3_3b : 0xd8_e0_ff;
          g.clear()
            .moveTo(-t.w / 2, 0)
            .lineTo(t.w / 2, 0)
            .stroke({
              color: colour,
              width: element.door ? 8 : 5,
              alpha: 0.9,
              cap: "round",
            })
            .circle(-t.w / 2, 0, 4)
            .circle(t.w / 2, 0, 4)
            .fill({ color: colour });
        },
      };
    }

    case "light": {
      const g = new Graphics();
      let look = "";
      root.addChild(g);
      return {
        root,
        key,
        helper: g,
        apply: (t) => {
          root.position.set(t.x, t.y);
          const r = Math.min(t.w, t.h) / 2;
          // A drag on its reach handles, or picking its colour, previews the whole light, not just its transform.
          const { bright, dim, colour } = { ...element, ...t } as typeof element;
          const next = [r, bright, dim, colour].join(":");
          if (next === look) return;
          look = next;
          g.clear()
            .circle(0, 0, dim)
            .stroke({ color: colour, width: 1.5, alpha: 0.35 })
            .circle(0, 0, bright)
            .stroke({ color: colour, width: 1.5, alpha: 0.6 })
            .circle(0, 0, r)
            .fill({ color: colour })
            .stroke({ color: INK, width: 2 });
        },
      };
    }

    case "area": {
      const g = new Graphics();
      const colour = AREA_COLOURS[element.tone];
      const pts = element.points;
      root.addChild(g);
      return {
        root,
        key,
        helper: g,
        apply: (t) => {
          root.position.set(t.x, t.y);
          root.rotation = t.rot;
          const sx = t.w / element.bw;
          const sy = t.h / element.bh;
          g.clear()
            .poly(pts.map((v, index) => v * (index % 2 ? sy : sx)))
            .fill({ color: colour, alpha: 0.12 })
            .stroke({ color: colour, width: 2, alpha: 0.8 });
        },
      };
    }

    case "fog": {
      // Only its outline, which only the GM sees; the fog itself is drawn with sight (render/lighting.ts).
      const g = new Graphics();
      const colour = FOG_COLOURS[element.force];
      root.addChild(g);
      return {
        root,
        key,
        helper: g,
        apply: (t) => {
          root.position.set(t.x, t.y);
          root.rotation = t.rot;
          g.clear()
            .poly(flat(shapeOutline(element, t.w, t.h)))
            .fill({ color: colour, alpha: 0.08 })
            .stroke({ color: colour, width: 2, alpha: 0.8 });
        },
      };
    }
    case "pin": {
      const marker = new Graphics().svg(PIN_SVG);
      const label = new SdfText({
        font: cabin(PIN.labelWeight),
        size: PIN.labelSize,
        fill: 0xff_ff_ff,
        outline: { color: INK, width: PIN.labelOutline },
        anchor: { x: 0.5, y: 0 },
      });
      label.y = PIN.labelTop;
      const body = new Container();
      body.addChild(marker, label);
      // Upright on screen, whatever the floor does.
      const stand = new Container();
      stand.addChild(body);
      root.addChild(stand);
      return {
        root,
        key,
        pinLabel: label,
        apply: (t) => {
          root.position.set(t.x, t.y);
          marker.rotation = t.rot;
          body.scale.set(t.w / PIN.size, t.h / PIN.size);
        },
        track: ({ camera }) => {
          standUp(stand, camera);
        },
      };
    }

    case "effect": {
      const view = new EffectView(element);
      return {
        root: view.root,
        key,
        helper: view.outline,
        apply: (t) => {
          view.apply(t);
        },
        animate: (time) => {
          view.animate(time);
        },
      };
    }

    case "text": {
      // A see-through colour fades the text and its outline together.
      const colour = new Color(element.colour);
      const text = new SdfText({
        ...mapText(element, colour.toNumber()),
        text: element.text,
        anchor: 0.5,
      });
      text.alpha = colour.alpha;
      root.addChild(text);
      return {
        root,
        key,
        apply: (t) => {
          root.position.set(t.x, t.y);
          root.rotation = t.rot;
          text.scale.set(t.w / element.bw, t.h / element.bh);
        },
      };
    }
  }
}
