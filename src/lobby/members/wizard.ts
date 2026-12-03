/* eslint-disable @typescript-eslint/no-magic-numbers */
import { figure, XY, XZ, YZ } from "../figure";
import type { Figure } from "../figure";
import { BRONZE, GOLD, SKIN, WOOD } from "../sculpt";
import type { Sculptor } from "../sculpt";
import { add, hex, MOTION, scale } from "../splat";
import type { Vec3 } from "../splat";
import { SILVER_HAIR, WISPLIGHT } from "./shared";
import type { Hold, Pose } from "./shared";

/** The wizard's wide crooked pointed hat with wavy brim and gold band. */
function wizardHat(fig: Figure, robe: Vec3) {
  fig.disc({
    centre: [0, 1.79, 0],
    radii: [0.4, 0.38],
    colour: robe,
    normal: [0.05, 1, 0.16],
    rings: 4,
    inner: 0.34,
    dome: 0.035,
    vary: 0.09,
    gradient: [1.14, 0.88],
  });
  fig.arc({
    centre: [0, 1.83, 0.01],
    plane: XZ,
    radius: 0.175,
    thickness: 0.026,
    colour: GOLD,
    count: 9,
    span: [-0.1 * Math.PI, 1.1 * Math.PI],
  });
  fig.dab({
    at: [0, 1.84, 0.185],
    normal: [0, 0, 1],
    along: [1, 0, 0],
    size: [0.036, 0.028],
    colour: hex("#e6c462"),
  });
  fig.limb({
    points: [
      [0, 1.82, 0],
      [0.06, 2.08, 0.02],
      [0.15, 2.28, 0.05],
      [0.27, 2.42, 0.09],
    ],
    radii: [0.165, 0.012],
    colour: robe,
    around: 5,
    segments: 6,
    vary: 0.1,
    gradient: [1.05, 1.18],
  });
}

/** The wizard's gnarled staff with forked crown and glowing cyan crystal. */
function wizardStaff(
  fig: Figure,
  { raised, hold, light }: { raised: number; hold: Hold; light: number },
): Vec3 {
  fig.limb({
    points: [
      [0.38, raised, -0.08],
      [0.39, 1.1 + raised, -0.09],
      [0.4, 2.1 + raised, -0.1],
    ],
    radii: [0.03, 0.032],
    colour: WOOD,
    around: 3,
    segments: 8,
    vary: 0.18,
  });
  for (const side of [-1, 1] as const) {
    fig.limb({
      points: [
        [0.4, 2.08 + raised, -0.1],
        [0.4 + side * 0.075, 2.18 + raised, -0.1],
        [0.4 + side * 0.05, 2.29 + raised, -0.1],
      ],
      radii: [0.022, 0.012],
      colour: WOOD,
      around: 1,
      segments: 3,
      vary: 0.15,
    });
  }
  for (const band of [1.62, 2.02]) {
    fig.dab({
      at: [0.4, band + raised, -0.07],
      normal: [0, 0, 1],
      along: [1, 0, 0],
      size: [0.04, 0.02],
      colour: BRONZE,
    });
  }
  const crystal: Vec3 = [0.4, 2.24 + raised, -0.1];
  fig.dotMark({
    at: crystal,
    size: [0.032, 0.048, 0.032],
    colour: [0.55, 0.95, 1.3],
    opacity: 0.95,
  });
  if (hold === "weapon") {
    fig.dotMark({ at: crystal, size: 0.15, colour: [0.32, 0.55, 0.95], opacity: 0.65, light });
    fig.dotMark({ at: crystal, size: 0.52, colour: scale(WISPLIGHT, 0.055), opacity: 0.42, light });
  }
  return crystal;
}

/** Crisp golden crescent moon & curated star constellation embroidered on the robe. */
function wizardStars(fig: Figure) {
  fig.arc({
    centre: [0, 1.18, 0.285],
    plane: XY,
    radius: 0.078,
    thickness: 0.019,
    colour: [1.3, 1.08, 0.54],
    count: 10,
    span: [0.24 * Math.PI, 1.74 * Math.PI],
    normal: [0, 0, 1],
    taper: "crescent",
  });
  for (let i = 0; i < 24; i++) {
    const height = 0.16 + fig.random() * 1.12;
    const r = 0.23 + (0.27 * (1.46 - height)) / 1.46;
    const angle = (fig.random() - 0.5) * Math.PI * 1.1 + Math.PI / 2;
    const x = Math.cos(angle) * r;
    if (Math.hypot(x, height - 1.18) < 0.15) continue;
    fig.dotMark({
      at: [x, height, Math.sin(angle) * r * 0.84 + 0.05],
      size: 0.0085 + (i % 3 === 0 ? 0.004 : 0),
      colour: [1.15, 0.94, 0.5],
      opacity: 0.85,
    });
  }
}

/** Flowing silver hair down the back and side beard wisps. */
function wizardHair(fig: Figure) {
  fig.dome({
    centre: [0, 1.65, 0],
    radii: [0.12, 0.13, 0.12],
    colour: hex("#beb6ae"),
    rows: 3,
    cols: 5,
  });
  fig.drape({
    from: [0, 1.66, 0.08],
    to: [0, 1.32, 0.16],
    radii: [0.11, 0.055],
    colour: SILVER_HAIR,
    folds: 6,
    depth: 0.5,
    arc: [0.15 * Math.PI, 0.85 * Math.PI],
    rings: 4,
    columns: 5,
    gradient: [1.12, 0.86],
  });
  for (const side of [-1, 1] as const) {
    fig.limb({
      points: [
        [side * 0.1, 1.6, -0.07],
        [side * 0.08, 1.34, -0.11],
      ],
      radii: [0.05, 0.018],
      colour: SILVER_HAIR,
      around: 2,
      segments: 3,
    });
  }
}

/* The wizard: starry midnight-blue robe with crescent moon, silver hair, crooked hat, staff & wisp. */
export default function wizard(
  sculpt: Sculptor,
  { at: origin, facing, hold, light }: Pose,
): Vec3 | undefined {
  const fig = figure(sculpt, { origin, facing, idlePhase: 0.85 });
  const robe = hex("#242c64");
  const mantle = hex("#1b2150");
  const sash = hex("#722a5e");

  fig.drape({
    from: [0, 1.46, 0],
    to: [0, 0.03, 0.05],
    radii: [0.22, 0.5],
    colour: robe,
    folds: 8,
    depth: 0.84,
    rings: 10,
    columns: 12,
    twist: 1,
    motion: MOTION.idle,
    gradient: [1.12, 0.78],
  });
  fig.arc({
    centre: [0, 0.06, 0.05],
    plane: XZ,
    radius: 0.495,
    thickness: 0.032,
    colour: GOLD,
    count: 12,
    span: [-0.1 * Math.PI, 1.1 * Math.PI],
    motion: MOTION.idle,
  });
  fig.drape({
    from: [0, 1.54, 0],
    to: [0, 1.28, 0.02],
    radii: [0.18, 0.3],
    colour: mantle,
    folds: 6,
    depth: 0.78,
    rings: 3,
    columns: 9,
    motion: MOTION.idle,
  });
  fig.arc({
    centre: [0, 1.29, 0.02],
    plane: XZ,
    radius: 0.295,
    thickness: 0.016,
    colour: GOLD,
    count: 9,
    span: [0.05 * Math.PI, 0.95 * Math.PI],
    motion: MOTION.idle,
  });
  fig.arc({
    centre: [0, 1, 0.02],
    plane: XZ,
    radius: 0.34,
    thickness: 0.038,
    colour: sash,
    count: 9,
    span: [-0.05 * Math.PI, 1.05 * Math.PI],
  });
  fig.limb({
    points: [
      [0.09, 0.98, 0.31],
      [0.12, 0.78, 0.35],
      [0.14, 0.58, 0.38],
    ],
    radii: [0.034, 0.024],
    colour: sash,
    around: 1,
    segments: 4,
  });

  wizardHair(fig);
  wizardHat(fig, robe);
  wizardStars(fig);

  fig.limb({
    points: [
      [0.27, 1.42, 0],
      [0.36, 1.05, -0.05],
    ],
    radii: [0.078, 0.105],
    colour: robe,
    around: 4,
    segments: 4,
  });
  fig.arc({
    centre: [0.365, 1.05, -0.05],
    plane: XZ,
    radius: 0.106,
    thickness: 0.02,
    colour: GOLD,
    count: 5,
    span: [-0.2 * Math.PI, 1.2 * Math.PI],
  });
  fig.dome({
    centre: [0.38, 1, -0.07],
    radii: [0.044, 0.048, 0.044],
    colour: SKIN,
    rows: 2,
    cols: 4,
    minZ: -0.4,
  });
  const crystal = wizardStaff(fig, { raised: hold === "weapon" ? 0.5 : 0, hold, light });

  if (hold === "torch") {
    fig.limb({
      points: [
        [-0.26, 1.44, 0],
        [-0.48, 1.68, -0.1],
      ],
      radii: [0.078, 0.102],
      colour: robe,
      around: 4,
      segments: 4,
    });
    fig.arc({
      centre: [-0.48, 1.68, -0.1],
      plane: YZ,
      radius: 0.104,
      thickness: 0.02,
      colour: GOLD,
      count: 5,
      span: [-0.2 * Math.PI, 1.2 * Math.PI],
    });
    fig.limb({
      points: [
        [-0.48, 1.68, -0.1],
        [-0.6, 1.92, -0.2],
      ],
      radii: [0.044, 0.038],
      colour: SKIN,
      around: 3,
      segments: 3,
    });
    fig.dome({
      centre: [-0.62, 1.98, -0.22],
      radii: [0.048, 0.065, 0.04],
      colour: SKIN,
      rows: 2,
      cols: 4,
      minZ: -0.4,
    });
    return fig.worldAt([-0.78, 2.3, -0.4]);
  }
  fig.limb({
    points: [
      [-0.27, 1.42, 0],
      [-0.36, 1.05, -0.02],
    ],
    radii: [0.078, 0.105],
    colour: robe,
    around: 4,
    segments: 4,
  });
  fig.arc({
    centre: [-0.365, 1.05, -0.02],
    plane: XZ,
    radius: 0.106,
    thickness: 0.02,
    colour: GOLD,
    count: 5,
    span: [-0.2 * Math.PI, 1.2 * Math.PI],
  });
  fig.dome({
    centre: [-0.38, 1, -0.03],
    radii: [0.044, 0.048, 0.044],
    colour: SKIN,
    rows: 2,
    cols: 4,
    minZ: -0.4,
  });
  return hold === "weapon" ? fig.worldAt(add(crystal, [0, 0.1, 0])) : undefined;
}
