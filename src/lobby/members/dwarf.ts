/* eslint-disable @typescript-eslint/no-magic-numbers */
import { figure, XZ, YZ } from "../figure";
import type { Figure } from "../figure";
import { torch } from "../fire";
import {
  BONE,
  BRONZE,
  CHAIN,
  DARK_LEATHER,
  DARK_STEEL,
  GOLD,
  LEATHER,
  SKIN,
  STEEL,
  WOOD,
} from "../sculpt";
import type { Sculptor } from "../sculpt";
import { add, hex, MOTION, scale, sub } from "../splat";
import type { Vec3 } from "../splat";
import { boots, BRIGHT_STEEL } from "./shared";
import type { Hold, Pose } from "./shared";

/** The dwarf's laden adventurer's pack: flap, bedroll, straps, rope & skillet. */
function dwarfPack(fig: Figure) {
  fig.dome({
    centre: [0, 0.86, 0.23],
    radii: [0.28, 0.3, 0.16],
    colour: LEATHER,
    wrap: "lon",
    rows: 5,
    cols: 8,
    minZ: -0.1,
    vary: 0.16,
    gradient: [1.14, 0.82],
  });
  fig.dome({
    centre: [0, 1.04, 0.28],
    radii: [0.27, 0.085, 0.13],
    colour: DARK_LEATHER,
    wrap: "lat",
    rows: 3,
    cols: 7,
    minZ: -0.1,
  });
  fig.dab({
    at: [0, 0.96, 0.41],
    normal: [0, 0, 1],
    along: [1, 0, 0],
    size: [0.038, 0.032],
    colour: GOLD,
  });
  for (const side of [-1, 1] as const) {
    fig.limb({
      points: [
        [side * 0.16, 1.08, 0.14],
        [side * 0.16, 1.02, 0.38],
        [side * 0.16, 0.64, 0.38],
      ],
      radii: [0.022, 0.022],
      colour: DARK_LEATHER,
      around: 1,
      segments: 5,
    });
    fig.dab({
      at: [side * 0.16, 0.78, 0.39],
      normal: [0, 0, 1],
      along: [1, 0, 0],
      size: [0.024, 0.02],
      colour: BRONZE,
    });
  }
  fig.limb({
    points: [
      [-0.33, 1.12, 0.25],
      [0.33, 1.12, 0.25],
    ],
    radii: [0.088, 0.088],
    colour: hex("#5c5e3a"),
    around: 4,
    segments: 6,
    vary: 0.14,
  });
  for (const side of [-1, 1] as const) {
    fig.arc({
      centre: [side * 0.2, 1.12, 0.25],
      plane: YZ,
      radius: 0.092,
      thickness: 0.02,
      colour: DARK_LEATHER,
      count: 6,
      span: [-0.3 * Math.PI, 1.1 * Math.PI],
    });
  }
  fig.arc({
    centre: [0.32, 0.82, 0.26],
    plane: YZ,
    radius: 0.095,
    thickness: 0.022,
    colour: hex("#9c845a"),
    count: 10,
  });
  fig.disc({
    centre: [-0.33, 0.73, 0.29],
    radii: [0.1, 0.1],
    colour: DARK_STEEL,
    normal: [-0.8, 0, 0.6],
    rings: 2,
    vary: 0.1,
  });
  fig.limb({
    points: [
      [-0.33, 0.83, 0.29],
      [-0.33, 1, 0.3],
    ],
    radii: [0.014, 0.014],
    colour: DARK_STEEL,
    around: 1,
    segments: 3,
  });
  fig.limb({
    points: [
      [-0.14, 0.6, 0.39],
      [0.14, 0.6, 0.39],
    ],
    radii: [0.052, 0.052],
    colour: hex("#2d2c2e"),
    around: 3,
    segments: 4,
  });
}

/** Braided copper-red hair, side beard flares & horned iron helm. */
function dwarfHead(fig: Figure, hair: Vec3) {
  for (const side of [-1, 0, 1] as const) {
    fig.limb({
      points: [
        [side * 0.075, 1.2, 0.1],
        [side * 0.09, 1.06, 0.15],
        [side * 0.095, 0.94, 0.17],
      ],
      radii: [0.034, 0.022],
      colour: hair,
      around: 2,
      segments: 4,
      vary: 0.14,
    });
    fig.dab({
      at: [side * 0.095, 0.94, 0.18],
      normal: [0, 0, 1],
      along: [1, 0, 0],
      size: [0.024, 0.018],
      colour: BRONZE,
    });
  }
  for (const side of [-1, 1] as const) {
    fig.dome({
      centre: [side * 0.16, 1.1, -0.05],
      radii: [0.072, 0.11, 0.075],
      colour: hair,
      wrap: "lon",
      rows: 3,
      cols: 4,
      minZ: -0.4,
      vary: 0.18,
    });
  }
  fig.dome({
    centre: [0, 1.27, -0.02],
    radii: [0.155, 0.145, 0.15],
    colour: STEEL,
    wrap: "lat",
    rows: 5,
    cols: 7,
    gradient: [1.28, 0.84],
  });
  fig.arc({
    centre: [0, 1.2, -0.02],
    plane: XZ,
    radius: 0.16,
    thickness: 0.024,
    colour: BRONZE,
    count: 8,
    span: [-0.1 * Math.PI, 1.1 * Math.PI],
  });
  for (const side of [-1, 1] as const) {
    fig.dab({
      at: [side * 0.14, 1.3, 0],
      normal: [side * 0.8, 0.2, 0.5],
      along: [0, 1, 0],
      size: [0.028, 0.028],
      colour: BRONZE,
    });
    fig.limb({
      points: [
        [side * 0.14, 1.3, 0],
        [side * 0.25, 1.38, 0.01],
        [side * 0.31, 1.52, 0.02],
        [side * 0.27, 1.61, 0.02],
      ],
      radii: [0.038, 0.008],
      colour: BONE,
      around: 2,
      segments: 5,
      vary: 0.08,
      gradient: [1.14, 0.72],
    });
  }
}

/** Heavy double-bit dwarven battleaxe with honed crescent edges. */
function dwarfAxe(fig: Figure, hold: Hold) {
  const [grip, head]: [Vec3, Vec3] =
    hold === "weapon"
      ? [
          [0.4, 1.26, -0.12],
          [0.5, 2.12, -0.28],
        ]
      : [
          [0.24, 0.94, 0.02],
          [0.42, 1.66, -0.05],
        ];
  const along = (t: number) => add(grip, scale(sub(head, grip), t));
  fig.limb({ points: [grip, head], radii: [0.026, 0.026], colour: WOOD, around: 2, segments: 6 });
  fig.limb({
    points: [along(0.1), along(0.4)],
    radii: [0.032, 0.032],
    colour: DARK_LEATHER,
    around: 2,
    segments: 3,
  });
  fig.dab({
    at: along(0.88),
    normal: [0, 0, 1],
    along: [1, 0, 0],
    size: [0.04, 0.035],
    colour: BRONZE,
  });
  for (const side of [-1, 1] as const) {
    fig.dome({
      centre: add(along(0.92), [side * 0.105, side * -0.01, 0]),
      radii: [0.105, 0.095, 0.02],
      colour: STEEL,
      wrap: "lon",
      rows: 3,
      cols: 4,
      minZ: -0.1,
      gradient: [1.18, 0.85],
    });
    fig.arc({
      centre: add(along(0.92), [side * 0.075, side * -0.01, 0.012]),
      plane: [
        [side, 0, 0],
        [0, 1, 0],
      ],
      radius: 0.115,
      thickness: 0.016,
      colour: BRIGHT_STEEL,
      count: 4,
      span: [-0.36 * Math.PI, 0.36 * Math.PI],
      normal: [0, 0, 1],
    });
  }
  fig.limb({
    points: [head, add(head, [0.02, 0.12, 0])],
    radii: [0.02, 0.005],
    colour: BRIGHT_STEEL,
    around: 1,
    segments: 2,
  });
}

/* The dwarf: broad-shouldered, fur mantle, horned iron helm, braided ginger hair, laden pack & double axe. */
export default function dwarf(
  sculpt: Sculptor,
  { at: origin, facing, hold, light }: Pose,
): Vec3 | undefined {
  const fig = figure(sculpt, { origin, facing, idlePhase: 0.35 });
  const cloth = hex("#4c3525");
  const fur = hex("#6c543e");
  const hair = hex("#b4582a");

  boots(fig, { apart: 0.145, size: 1.15, stride: 0.025 });
  for (const side of [-1, 1] as const) {
    fig.limb({
      points: [
        [side * 0.145, 0.16, 0],
        [side * 0.14, 0.5, 0],
      ],
      radii: [0.095, 0.108],
      colour: cloth,
      around: 3,
      segments: 4,
      vary: 0.12,
    });
  }
  fig.drape({
    from: [0, 0.64, 0],
    to: [0, 0.44, 0],
    radii: [0.29, 0.31],
    colour: CHAIN,
    folds: 8,
    depth: 0.82,
    rings: 3,
    columns: 8,
    vary: 0.24,
  });
  fig.dome({
    centre: [0, 0.8, 0],
    radii: [0.33, 0.34, 0.24],
    colour: cloth,
    wrap: "lat",
    rows: 5,
    cols: 8,
    motion: MOTION.idle,
  });
  fig.drape({
    from: [0, 1.1, 0],
    to: [0, 0.88, 0.02],
    radii: [0.26, 0.37],
    colour: fur,
    folds: 9,
    depth: 0.78,
    rings: 3,
    columns: 10,
    vary: 0.22,
    scallop: 0.03,
  });
  fig.arc({
    centre: [0, 0.58, 0.02],
    plane: XZ,
    radius: 0.31,
    thickness: 0.034,
    colour: DARK_LEATHER,
    count: 8,
    span: [0.05 * Math.PI, 0.95 * Math.PI],
  });
  fig.dab({
    at: [0, 0.58, 0.34],
    normal: [0, 0, 1],
    along: [1, 0, 0],
    size: [0.058, 0.048],
    colour: BRONZE,
  });

  dwarfHead(fig, hair);
  dwarfPack(fig);

  const arm = (side: -1 | 1, hand: Vec3) => {
    fig.limb({
      points: [[side * 0.34, 1.04, 0], hand],
      radii: [0.082, 0.068],
      colour: cloth,
      around: 3,
      segments: 4,
      vary: 0.12,
    });
    fig.dome({
      centre: add(hand, [0, -0.035, 0]),
      radii: [0.052, 0.052, 0.05],
      colour: SKIN,
      rows: 2,
      cols: 4,
      minZ: -0.4,
    });
  };
  arm(1, hold === "weapon" ? [0.4, 1.32, -0.12] : [0.37, 0.72, 0.02]);
  arm(-1, hold === "torch" ? [-0.42, 1.5, -0.09] : [-0.37, 0.72, 0.02]);
  dwarfAxe(fig, hold);

  return hold === "torch"
    ? torch(sculpt, fig.worldAt([-0.42, 1.5, -0.09]), light, 0.95)
    : undefined;
}
