/* eslint-disable @typescript-eslint/no-magic-numbers */
import { figure, XZ } from "../figure";
import type { Figure } from "../figure";
import { torch } from "../fire";
import { BRONZE, DARK_LEATHER, LEATHER, WOOD } from "../sculpt";
import type { Sculptor } from "../sculpt";
import { add, hex, MOTION, scale } from "../splat";
import type { Vec3 } from "../splat";
import { boots } from "./shared";
import type { Hold, Pose } from "./shared";

/** The ranger's recurve longbow, either slung across the back or drawn. */
function rangerBow(fig: Figure, drawn: boolean, hand: Vec3) {
  const points: Vec3[] = [];
  if (drawn) {
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      points.push(
        add(hand, [
          0,
          (t - 0.5) * 1.15,
          Math.sin(t * Math.PI) * -0.15 + Math.sin(t * Math.PI * 3) * 0.022,
        ]),
      );
    }
    fig.limb({ points, radii: [0.018, 0.018], colour: WOOD, around: 1, segments: 9, vary: 0.08 });
    fig.limb({
      points: [add(hand, [0.02, 0, 0.32]), add(hand, [0.01, 0, -0.22])],
      radii: [0.006, 0.006],
      colour: WOOD,
      around: 1,
      segments: 4,
    });
    return;
  }
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    points.push([
      -0.24 + Math.sin(t * Math.PI) * 0.16 - Math.sin(t * Math.PI * 3) * 0.02,
      0.72 + t * 1.2,
      0.25,
    ]);
  }
  fig.limb({ points, radii: [0.018, 0.018], colour: WOOD, around: 1, segments: 10, vary: 0.08 });
  fig.dab({
    at: [-0.1, 1.32, 0.26],
    normal: [0, 0, 1],
    along: [0, 1, 0],
    size: [0.055, 0.022],
    colour: DARK_LEATHER,
  });
  fig.limb({
    points: [
      [-0.24, 0.73, 0.255],
      [-0.24, 1.91, 0.255],
    ],
    radii: [0.005, 0.005],
    colour: hex("#d2cab2"),
    around: 1,
    segments: 5,
    opacity: 0.85,
  });
}

/** Banded oiled-leather quiver, baldric strap & fanned fletched arrows. */
function rangerQuiver(fig: Figure) {
  fig.limb({
    points: [
      [0.2, 1.56, 0.18],
      [-0.14, 0.86, 0.2],
    ],
    radii: [0.056, 0.044],
    colour: hex("#523620"),
    around: 3,
    segments: 5,
    vary: 0.12,
  });
  fig.limb({
    points: [
      [-0.22, 1.46, 0.16],
      [0.2, 0.9, 0.22],
    ],
    radii: [0.02, 0.02],
    colour: DARK_LEATHER,
    around: 1,
    segments: 5,
  });
  for (const t of [0.14, 0.82]) {
    fig.dab({
      at: [0.2 - 0.34 * t, 1.56 - 0.7 * t, 0.235 + 0.02 * t],
      normal: [0, 0, 1],
      along: [0.9, -0.4, 0],
      size: [0.06, 0.016],
      colour: BRONZE,
    });
  }
  for (let i = 0; i < 6; i++) {
    const base: Vec3 = [0.15 + i * 0.022, 1.56, 0.18 + (i % 2) * 0.016];
    const tip = add(base, [0.03 + (i - 2.5) * 0.012, 0.15, -0.01]);
    fig.limb({
      points: [base, tip],
      radii: [0.0055, 0.0055],
      colour: WOOD,
      around: 1,
      segments: 2,
    });
    fig.dotMark({
      at: tip,
      size: [0.013, 0.032, 0.008],
      colour: i % 2 === 0 ? hex("#b82820") : hex("#dfd8cc"),
      opacity: 0.92,
      lit: true,
    });
  }
}

/* The ranger: deep forest hooded cloak, recurve bow, banded quiver with fletched arrows & field gear. */
export default function ranger(
  sculpt: Sculptor,
  { at: origin, facing, hold, light }: Pose,
): Vec3 | undefined {
  const fig = figure(sculpt, { origin, facing, idlePhase: 0.6 });
  const cloak = hex("#26462e");
  const cloakTrim = hex("#3b6442");
  const trousers = hex("#3d3124");

  boots(fig, { apart: 0.105, size: 0.95, stride: 0.05 });
  for (const side of [-1, 1] as const) {
    fig.limb({
      points: [
        [side * 0.105, 0.15, side * 0.05],
        [side * 0.1, 0.9, 0],
      ],
      radii: [0.068, 0.088],
      colour: trousers,
      around: 3,
      segments: 5,
      vary: 0.12,
    });
  }
  fig.drape({
    from: [0, 1.5, 0.02],
    to: [0, 0.16, 0.07],
    radii: [0.22, 0.36],
    colour: cloak,
    folds: 7,
    depth: 0.76,
    arc: [-0.15 * Math.PI, 1.15 * Math.PI],
    rings: 9,
    columns: 11,
    twist: 1.1,
    scallop: 0.045,
    motion: MOTION.idle,
    gradient: [1.12, 0.74],
  });
  fig.drape({
    from: [0, 1.52, 0.01],
    to: [0, 1.24, 0.04],
    radii: [0.19, 0.3],
    colour: cloakTrim,
    folds: 6,
    depth: 0.78,
    rings: 3,
    columns: 9,
    motion: MOTION.idle,
    gradient: [1.14, 0.9],
  });

  // Utility belt, buckle, hip pouch, map case & deep pointed hood.
  fig.arc({
    centre: [0, 0.9, 0.03],
    plane: XZ,
    radius: 0.24,
    thickness: 0.032,
    colour: DARK_LEATHER,
    count: 8,
    span: [0.05 * Math.PI, 0.95 * Math.PI],
  });
  fig.dab({
    at: [0, 0.9, 0.25],
    normal: [0, 0, 1],
    along: [1, 0, 0],
    size: [0.048, 0.038],
    colour: BRONZE,
  });
  fig.dome({
    centre: [-0.26, 0.91, 0.09],
    radii: [0.06, 0.075, 0.048],
    colour: LEATHER,
    rows: 3,
    cols: 4,
    minZ: -0.2,
  });
  fig.limb({
    points: [
      [0.25, 0.86, 0.09],
      [0.29, 0.68, 0.15],
    ],
    radii: [0.05, 0.046],
    colour: LEATHER,
    around: 3,
    segments: 3,
  });
  fig.dab({
    at: [0.29, 0.67, 0.16],
    normal: [0, -0.4, 1],
    along: [1, 0, 0],
    size: [0.05, 0.022],
    colour: DARK_LEATHER,
  });
  fig.dome({
    centre: [0, 1.67, 0],
    radii: [0.14, 0.17, 0.15],
    colour: cloak,
    wrap: "lon",
    rows: 5,
    cols: 7,
    gradient: [1.18, 0.84],
  });
  fig.arc({
    centre: [0, 1.54, 0.02],
    plane: XZ,
    radius: 0.17,
    thickness: 0.034,
    colour: cloakTrim,
    count: 7,
    span: [0, Math.PI],
  });
  fig.limb({
    points: [
      [0, 1.78, 0.05],
      [0, 1.71, 0.14],
      [0, 1.6, 0.22],
    ],
    radii: [0.055, 0.012],
    colour: cloak,
    around: 2,
    segments: 4,
  });

  rangerQuiver(fig);

  fig.limb({
    points: [
      [0.24, 1.42, 0],
      [0.28, 0.94, 0.02],
    ],
    radii: [0.064, 0.052],
    colour: cloak,
    around: 3,
    segments: 4,
  });
  fig.dome({
    centre: [0.285, 0.9, 0.02],
    radii: [0.044, 0.048, 0.044],
    colour: DARK_LEATHER,
    rows: 2,
    cols: 4,
    minZ: -0.4,
  });
  const hand = (
    {
      torch: [-0.4, 1.97, -0.08],
      weapon: [-0.3, 1.45, -0.62],
      none: [-0.3, 0.9, 0.02],
    } satisfies Record<Hold, Vec3>
  )[hold];
  const elbow = add(scale(add([-0.24, 1.42, 0], hand), 0.5), [-0.1, -0.04, 0]);
  fig.limb({
    points: [[-0.24, 1.42, 0], elbow, hand],
    radii: [0.064, 0.05],
    colour: cloak,
    around: 4,
    segments: 5,
  });
  fig.dome({
    centre: hand,
    radii: [0.044, 0.048, 0.044],
    colour: DARK_LEATHER,
    rows: 2,
    cols: 4,
    minZ: -0.4,
  });

  rangerBow(fig, hold === "weapon", hand);
  return hold === "torch" ? torch(sculpt, fig.worldAt([-0.4, 2, -0.08]), light, 1.05) : undefined;
}
