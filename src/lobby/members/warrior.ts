/* eslint-disable @typescript-eslint/no-magic-numbers */
import { figure, XY, XZ } from "../figure";
import type { Figure } from "../figure";
import { torch } from "../fire";
import { BRONZE, CHAIN, DARK_LEATHER, DARK_STEEL, GOLD, STEEL, WOOD } from "../sculpt";
import type { Sculptor } from "../sculpt";
import { add, hex, MOTION } from "../splat";
import type { Vec3 } from "../splat";
import { boots, BRIGHT_STEEL } from "./shared";
import type { Pose } from "./shared";

/** The warrior's round oak-and-bronze heraldic shield. */
function warriorShield(fig: Figure, plume: Vec3) {
  const centre: Vec3 = [-0.04, 1.12, 0.34];
  fig.disc({
    centre,
    radii: [0.33, 0.33],
    colour: WOOD,
    rings: 3,
    dome: 0.045,
    vary: 0.16,
    gradient: [1.12, 0.84],
  });
  fig.limb({
    points: [
      [-0.04, 0.82, 0.39],
      [-0.04, 1.42, 0.39],
    ],
    radii: [0.048, 0.048],
    colour: plume,
    around: 1,
    segments: 5,
    vary: 0.08,
  });
  fig.limb({
    points: [
      [-0.33, 1.12, 0.39],
      [0.25, 1.12, 0.39],
    ],
    radii: [0.048, 0.048],
    colour: plume,
    around: 1,
    segments: 5,
    vary: 0.08,
  });
  fig.arc({
    centre: [centre[0], centre[1], centre[2] + 0.03],
    plane: XY,
    radius: 0.335,
    thickness: 0.026,
    colour: BRONZE,
    count: 16,
    normal: [0, 0, 1],
    vary: 0.08,
  });
  fig.dome({
    centre: [centre[0], centre[1], centre[2] + 0.06],
    radii: [0.072, 0.072, 0.042],
    colour: BRONZE,
    rows: 3,
    cols: 5,
    minZ: 0,
    gradient: [1.25, 0.85],
  });
  for (const [dx, dy] of [
    [-0.17, 0.17],
    [0.17, 0.17],
    [-0.17, -0.17],
    [0.17, -0.17],
  ] as const) {
    fig.dab({
      at: [centre[0] + dx, centre[1] + dy, centre[2] + 0.055],
      normal: [0, 0, 1],
      along: [1, 0, 0],
      size: [0.016, 0.016],
      colour: GOLD,
    });
  }
}

/** The warrior's greatsword, either slung behind the shield or held aloft. */
function warriorSword(fig: Figure, drawn: boolean, hand: Vec3) {
  if (drawn) {
    const tip: Vec3 = [0.56, 2.34, -0.88];
    fig.limb({
      points: [add(hand, [0, 0.05, -0.04]), tip],
      radii: [0.03, 0.008],
      colour: BRIGHT_STEEL,
      around: 1,
      segments: 8,
      vary: 0.05,
    });
    fig.limb({
      points: [add(hand, [0.01, 0.06, -0.03]), tip],
      radii: [0.01, 0.004],
      colour: hex("#e2e8f0"),
      around: 1,
      segments: 5,
      vary: 0.04,
    });
    fig.limb({
      points: [add(hand, [-0.13, 0.04, 0]), add(hand, [0.13, 0.06, 0])],
      radii: [0.018, 0.018],
      colour: BRONZE,
      around: 1,
      segments: 3,
    });
    fig.dab({
      at: add(hand, [0, -0.1, 0.03]),
      normal: [0, 0, 1],
      along: [0, 1, 0],
      size: [0.028, 0.028],
      colour: BRONZE,
    });
    return;
  }
  const guard: Vec3 = [-0.28, 1.94, 0.25];
  const tip: Vec3 = [0.28, 0.56, 0.27];
  const pommel: Vec3 = [-0.39, 2.21, 0.24];
  fig.limb({
    points: [guard, tip],
    radii: [0.036, 0.014],
    colour: BRIGHT_STEEL,
    around: 1,
    segments: 9,
    vary: 0.06,
  });
  fig.limb({
    points: [add(guard, [0.01, 0, 0.015]), add(tip, [0.01, 0, 0.015])],
    radii: [0.012, 0.005],
    colour: hex("#dce2ec"),
    around: 1,
    segments: 6,
    vary: 0.04,
  });
  fig.limb({
    points: [add(guard, [-0.14, -0.055, 0.01]), add(guard, [0.14, 0.055, 0.01])],
    radii: [0.02, 0.02],
    colour: BRONZE,
    around: 1,
    segments: 3,
  });
  fig.limb({
    points: [guard, pommel],
    radii: [0.02, 0.02],
    colour: DARK_LEATHER,
    around: 1,
    segments: 3,
  });
  fig.dab({ at: pommel, normal: [0, 0, 1], along: [1, 0, 0], size: [0.034, 0.034], colour: GOLD });
}

/** Pauldrons, mail aventail, crested steel helm, and crimson horsehair plume. */
function warriorUpperArmour(fig: Figure, plume: Vec3) {
  for (const side of [-1, 1] as const) {
    fig.dome({
      centre: [side * 0.28, 1.47, 0.01],
      radii: [0.145, 0.1, 0.14],
      colour: STEEL,
      wrap: "lat",
      rows: 4,
      cols: 6,
      gradient: [1.24, 0.84],
    });
    fig.arc({
      centre: [side * 0.28, 1.41, 0.01],
      plane: XZ,
      radius: 0.148,
      thickness: 0.022,
      colour: BRONZE,
      count: 6,
      span: [-0.1 * Math.PI, 1.1 * Math.PI],
    });
    fig.dab({
      at: [side * 0.24, 1.53, 0.08],
      normal: [side * 0.2, 0.5, 0.8],
      along: [1, 0, 0],
      size: [0.016, 0.016],
      colour: GOLD,
    });
    fig.dab({
      at: [side * 0.34, 1.5, 0.06],
      normal: [side * 0.5, 0.4, 0.7],
      along: [1, 0, 0],
      size: [0.016, 0.016],
      colour: GOLD,
    });
  }
  fig.drape({
    from: [0, 1.61, 0],
    to: [0, 1.49, 0.02],
    radii: [0.11, 0.16],
    colour: CHAIN,
    rings: 2,
    columns: 6,
    vary: 0.24,
  });
  fig.dome({
    centre: [0, 1.72, 0],
    radii: [0.125, 0.15, 0.135],
    colour: STEEL,
    wrap: "lat",
    rows: 5,
    cols: 7,
    gradient: [1.26, 0.82],
  });
  fig.arc({
    centre: [0, 1.65, 0],
    plane: XZ,
    radius: 0.132,
    thickness: 0.02,
    colour: BRONZE,
    count: 7,
    span: [-0.1 * Math.PI, 1.1 * Math.PI],
  });
  fig.limb({
    points: [
      [0, 1.87, -0.05],
      [0, 1.9, 0.05],
      [0, 1.82, 0.16],
      [-0.02, 1.62, 0.24],
    ],
    radii: [0.036, 0.014],
    colour: plume,
    around: 2,
    segments: 7,
    vary: 0.12,
    gradient: [1.18, 0.85],
  });
}

/* The warrior: sculpted plate, crimson cloak & plume, heraldic shield and greatsword. */
export default function warrior(
  sculpt: Sculptor,
  { at: origin, facing, hold, light }: Pose,
): Vec3 | undefined {
  const fig = figure(sculpt, { origin, facing, idlePhase: 0.1 });
  const cloak = hex("#721a20");
  const cloakDark = hex("#4c1015");
  const plume = hex("#a62b24");

  boots(fig, { apart: 0.13, stride: 0.035 });
  for (const side of [-1, 1] as const) {
    const zOff = side * 0.035;
    fig.limb({
      points: [
        [side * 0.13, 0.16, zOff],
        [side * 0.125, 0.52, zOff - 0.01],
        [side * 0.12, 0.88, 0],
      ],
      radii: [0.072, 0.095],
      colour: DARK_STEEL,
      around: 3,
      segments: 6,
      vary: 0.09,
    });
    fig.dab({
      at: [side * 0.125, 0.5, zOff + 0.06],
      normal: [side * 0.2, 0, 1],
      along: [1, 0, 0],
      size: [0.06, 0.038],
      colour: STEEL,
    });
  }
  fig.drape({
    from: [0, 0.95, 0.01],
    to: [0, 0.58, 0.02],
    radii: [0.24, 0.3],
    colour: CHAIN,
    folds: 10,
    depth: 0.78,
    rings: 4,
    columns: 9,
    vary: 0.22,
  });
  fig.dome({
    centre: [0, 1.24, 0],
    radii: [0.27, 0.31, 0.18],
    colour: STEEL,
    wrap: "lat",
    rows: 5,
    cols: 8,
    motion: MOTION.idle,
    gradient: [1.18, 0.84],
  });
  fig.arc({
    centre: [0, 0.92, 0.04],
    plane: XZ,
    radius: 0.26,
    thickness: 0.038,
    colour: DARK_LEATHER,
    count: 8,
    span: [0.05 * Math.PI, 0.95 * Math.PI],
  });
  fig.dab({
    at: [0, 0.92, 0.3],
    normal: [0, 0, 1],
    along: [1, 0, 0],
    size: [0.062, 0.048],
    colour: BRONZE,
  });

  fig.drape({
    from: [-0.03, 1.48, 0.06],
    to: [-0.06, 0.18, 0.15],
    radii: [0.25, 0.42],
    colour: cloak,
    folds: 7,
    depth: 0.72,
    arc: [0.02 * Math.PI, 1.12 * Math.PI],
    rings: 9,
    columns: 11,
    twist: 1.3,
    motion: MOTION.idle,
    gradient: [1.1, 0.78],
  });
  fig.arc({
    centre: [-0.06, 0.19, 0.15],
    plane: XZ,
    radius: 0.42,
    thickness: 0.028,
    colour: GOLD,
    count: 10,
    span: [0.05 * Math.PI, 1.1 * Math.PI],
    motion: MOTION.idle,
  });
  fig.arc({
    centre: [0, 1.5, 0.05],
    plane: XZ,
    radius: 0.24,
    thickness: 0.048,
    colour: cloakDark,
    count: 7,
    span: [0.05 * Math.PI, 0.95 * Math.PI],
  });

  warriorUpperArmour(fig, plume);
  warriorShield(fig, plume);
  const weaponHand: Vec3 = [0.46, 1.38, -0.38];
  warriorSword(fig, hold === "weapon", weaponHand);

  const arm = (side: -1 | 1, elbow: Vec3, hand: Vec3) => {
    fig.limb({
      points: [[side * 0.32, 1.42, 0], elbow, hand],
      radii: [0.068, 0.052],
      colour: STEEL,
      around: 4,
      segments: 5,
      vary: 0.08,
    });
    fig.dab({
      at: elbow,
      normal: [side * 0.6, 0, 0.8],
      along: [0, 1, 0],
      size: [0.048, 0.04],
      colour: BRIGHT_STEEL,
    });
    fig.dome({
      centre: hand,
      radii: [0.052, 0.056, 0.052],
      colour: DARK_STEEL,
      rows: 2,
      cols: 4,
      minZ: -0.5,
    });
  };
  arm(-1, [-0.38, 1.14, 0.01], [-0.41, 0.87, 0.02]);
  if (hold === "torch") {
    arm(1, [0.46, 1.74, -0.05], [0.5, 2.04, -0.09]);
    return torch(sculpt, fig.worldAt([0.5, 2.08, -0.09]), light, 1.25);
  }
  if (hold === "weapon") arm(1, [0.42, 1.2, -0.15], weaponHand);
  else arm(1, [0.38, 1.14, 0.01], [0.41, 0.87, 0.02]);
  return undefined;
}
