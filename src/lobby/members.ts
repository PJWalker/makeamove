/* eslint-disable @typescript-eslint/no-magic-numbers */
import { torch } from "./fire";
import {
  BONE,
  BOOT,
  BRONZE,
  CHAIN,
  DARK_LEATHER,
  DARK_STEEL,
  GOLD,
  LEATHER,
  SKIN,
  STEEL,
  WOOD,
} from "./sculpt";
import type { Sculptor } from "./sculpt";
import { add, hex, MOTION, normalize, scale } from "./splat";
import type { Vec3 } from "./splat";

/*
 * The members of the adventuring party, seen from behind, each holding a
 * light, a weapon drawn, or nothing.
 */

export const WISPLIGHT = scale([0.42, 0.68, 1], 2.6);

/** What a character has in hand: a light (torch or wisp), a weapon drawn, or nothing. */
export type Hold = "none" | "torch" | "weapon";

export interface Pose {
  at: Vec3;
  facing: -1 | 1;
  hold: Hold;
  /** The index their light would have, if they carry one. */
  light: number;
}

/** A pair of boots, toes forward, under legs `apart` either side of the middle. */
function boots({ ellipsoid }: Sculptor, at: (p: Vec3) => Vec3, apart: number, size = 1) {
  for (const side of [-1, 1]) {
    ellipsoid(
      at([side * apart, 0.06 * size, -0.03]),
      [0.075 * size, 0.07 * size, 0.13 * size],
      BOOT,
    );
  }
}

/** A ring of little round things, around `centre` in the plane of `first` and `second`. */
function ring(
  { ellipsoid }: Sculptor,
  centre: Vec3,
  [first, second]: [Vec3, Vec3],
  radius: number,
  bead: number,
  colour: Vec3,
  count: number,
) {
  for (let index = 0; index < count; index++) {
    const angle = (index / count) * Math.PI * 2;
    const at = add(
      centre,
      add(scale(first, Math.cos(angle) * radius), scale(second, Math.sin(angle) * radius)),
    );
    ellipsoid(at, [bead, bead, bead], colour, { vary: 0.1 });
  }
}

/* The warrior: plate and a red cloak, a round painted shield and a greatsword slung behind, torch held high. */
export function warrior(
  sculpt: Sculptor,
  { at: origin, facing, hold, light }: Pose,
): Vec3 | undefined {
  const { ellipsoid, tube } = sculpt;
  const at = (p: Vec3): Vec3 => [origin[0] + p[0] * facing, origin[1] + p[1], origin[2] + p[2]];
  const cloak = hex("#6a1a1e");
  const plume = hex("#9a2a24");
  boots(sculpt, at, 0.12);
  for (const side of [-1, 1]) {
    tube(at([side * 0.12, 0.08, 0]), at([side * 0.12, 0.9, 0]), [0.075, 0.095], DARK_STEEL, {
      vary: 0.1,
    });
    ellipsoid(at([side * 0.12, 0.5, -0.04]), [0.07, 0.06, 0.06], STEEL, { vary: 0.1 });
  }
  // A mail skirt shows under the cloak; plate over the body, mail at the neck.
  tube(at([0, 0.98, 0]), at([0, 0.6, 0]), [0.24, 0.3], CHAIN, { vary: 0.3, folds: 16 });
  tube(at([0, 0.93, 0.02]), at([0, 0.88, 0.04]), [0.3, 0.305], DARK_LEATHER, { folds: 12 });
  ellipsoid(at([0, 0.91, 0.31]), [0.075, 0.06, 0.025], BRONZE, { vary: 0.1 });
  ellipsoid(at([0, 1.22, -0.02]), [0.27, 0.34, 0.17], STEEL, { motion: MOTION.idle, phase: 0.1 });
  tube(at([0, 1.62, 0]), at([0, 1.5, 0]), [0.1, 0.16], CHAIN, { vary: 0.3 });
  // The cloak, its gold-stitched hem, and the fold of it over the shoulders.
  tube(at([0, 1.48, 0.06]), at([0, 0.16, 0.14]), [0.25, 0.43], cloak, {
    vary: 0.12,
    folds: 9,
    motion: MOTION.idle,
    phase: 0.1,
  });
  tube(at([0, 0.22, 0.135]), at([0, 0.15, 0.14]), [0.425, 0.44], GOLD, { vary: 0.2 });
  ellipsoid(at([0, 1.5, 0.05]), [0.25, 0.06, 0.17], hex("#561418"));
  for (const side of [-1, 1]) {
    ellipsoid(at([side * 0.28, 1.47, 0]), [0.15, 0.1, 0.14], STEEL);
    ellipsoid(at([side * 0.28, 1.43, 0]), [0.16, 0.035, 0.15], BRONZE, { vary: 0.1 });
    for (const [x, z] of [
      [0.2, 0.06],
      [0.3, 0.1],
      [0.38, 0.04],
    ] as const) {
      ellipsoid(at([side * x, 1.53, z]), [0.012, 0.012, 0.012], BRONZE, { vary: 0.05 });
    }
  }
  // The helm, and its plume running back over the top and down behind.
  ellipsoid(at([0, 1.71, 0]), [0.12, 0.15, 0.13], STEEL);
  ellipsoid(at([0, 1.64, 0]), [0.13, 0.025, 0.14], BRONZE, { vary: 0.1 });
  for (const side of [-1, 1]) {
    ellipsoid(at([side * 0.095, 1.67, 0.07]), [0.018, 0.018, 0.018], BRONZE, { vary: 0.05 });
  }
  tube(at([0, 1.86, -0.07]), at([0, 1.87, 0.07]), [0.035, 0.04], plume, { folds: 6 });
  tube(at([0, 1.87, 0.07]), at([0, 1.6, 0.22]), [0.04, 0.012], plume, { folds: 6 });
  // The greatsword: blade down across the back, hilt up over the left shoulder.
  const guard: Vec3 = [-0.3, 1.95, 0.47];
  const down: Vec3 = normalize([0.54, -1.4, 0.03]);
  tube(at(guard), at([0.24, 0.55, 0.5]), [0.032, 0.012], hex("#9aa0aa"), { vary: 0.08 });
  tube(
    at(add(guard, [-0.12, -0.046, 0])),
    at(add(guard, [0.12, 0.046, 0])),
    [0.022, 0.022],
    BRONZE,
    {
      vary: 0.1,
    },
  );
  tube(at(guard), at(add(guard, scale(down, -0.22))), [0.022, 0.022], DARK_LEATHER, { folds: 10 });
  ellipsoid(at(add(guard, scale(down, -0.26))), [0.035, 0.035, 0.035], BRONZE, { vary: 0.1 });
  // The shield: oak, quartered by a red cross, bronze-rimmed with a boss.
  ellipsoid(at([0, 1.12, 0.38]), [0.34, 0.34, 0.05], WOOD, { vary: 0.25 });
  ellipsoid(at([0, 1.12, 0.425]), [0.06, 0.31, 0.012], plume, { vary: 0.1 });
  ellipsoid(at([0, 1.12, 0.425]), [0.31, 0.06, 0.012], plume, { vary: 0.1 });
  ellipsoid(at([0, 1.12, 0.45]), [0.07, 0.07, 0.04], BRONZE, { vary: 0.1 });
  ring(
    sculpt,
    at([0, 1.12, 0.41]),
    [
      [1, 0, 0],
      [0, 1, 0],
    ],
    0.33,
    0.028,
    BRONZE,
    64,
  );
  // The left arm hangs; the right holds up a torch, or a drawn sword, or hangs too.
  const arm = (side: number, elbow: Vec3, hand: Vec3) => {
    tube(at([side * 0.32, 1.42, 0]), at(elbow), [0.075, 0.068], STEEL);
    ellipsoid(at(elbow), [0.07, 0.06, 0.07], STEEL);
    tube(at(elbow), at(hand), [0.065, 0.058], STEEL);
    ellipsoid(at(hand), [0.055, 0.065, 0.055], DARK_STEEL);
  };
  arm(-1, [-0.38, 1.15, 0.01], [-0.41, 0.88, 0.02]);
  if (hold === "torch") {
    arm(1, [0.46, 1.74, -0.06], [0.5, 2.04, -0.1]);
    return torch(sculpt, at([0.5, 2.08, -0.1]), light, 1.25);
  }
  if (hold === "weapon") {
    const hand: Vec3 = [0.46, 1.36, -0.42];
    arm(1, [0.42, 1.2, -0.16], hand);
    tube(at(add(hand, [0, 0.06, -0.04])), at([0.52, 2.3, -0.95]), [0.026, 0.008], hex("#b0b6c0"), {
      vary: 0.06,
    });
    tube(at(add(hand, [-0.11, 0.05, 0])), at(add(hand, [0.11, 0.05, 0])), [0.02, 0.02], BRONZE);
  } else {
    arm(1, [0.38, 1.15, 0.01], [0.41, 0.88, 0.02]);
  }
  return undefined;
}

/* The dwarf: short and broad, braided red hair, a horned helm, a laden pack and an axe on the shoulder. */
export function dwarf(
  sculpt: Sculptor,
  { at: origin, facing, hold, light }: Pose,
): Vec3 | undefined {
  const { ellipsoid, tube } = sculpt;
  const at = (p: Vec3): Vec3 => [origin[0] + p[0] * facing, origin[1] + p[1], origin[2] + p[2]];
  const cloth = hex("#4a3424");
  const hair = hex("#a0502a");
  boots(sculpt, at, 0.14, 1.2);
  for (const side of [-1, 1]) {
    tube(at([side * 0.14, 0.08, 0]), at([side * 0.14, 0.5, 0]), [0.1, 0.11], cloth, { folds: 5 });
  }
  ellipsoid(at([0, 0.78, 0]), [0.32, 0.36, 0.25], cloth, { motion: MOTION.idle, phase: 0.35 });
  tube(at([0, 0.47, 0]), at([0, 0.62, 0]), [0.31, 0.3], CHAIN, { vary: 0.3, folds: 14 });
  // Hair in braids down the back, and the beard spilling out at the sides.
  for (const side of [-1, 0, 1]) {
    tube(at([side * 0.07, 1.14, 0.1]), at([side * 0.09, 0.92, 0.17]), [0.032, 0.022], hair, {
      folds: 8,
    });
    ellipsoid(at([side * 0.09, 0.91, 0.17]), [0.025, 0.02, 0.025], BRONZE, { vary: 0.1 });
  }
  for (const side of [-1, 1]) {
    ellipsoid(at([side * 0.15, 1.06, -0.08]), [0.07, 0.11, 0.08], hair, { vary: 0.25 });
  }
  // The helm, its bronze band, and the horns.
  ellipsoid(at([0, 1.2, -0.02]), [0.15, 0.14, 0.15], STEEL);
  ellipsoid(at([0, 1.14, -0.02]), [0.16, 0.03, 0.16], BRONZE, { vary: 0.1 });
  for (const side of [-1, 1]) {
    tube(at([side * 0.13, 1.25, 0]), at([side * 0.24, 1.32, 0.01]), [0.035, 0.03], BONE, {
      vary: 0.1,
    });
    tube(at([side * 0.24, 1.32, 0.01]), at([side * 0.28, 1.46, 0.02]), [0.03, 0.005], BONE, {
      vary: 0.1,
    });
  }
  // The pack: its flap and straps, a bedroll on top, rope and a pan hanging off it.
  ellipsoid(at([0, 0.88, 0.24]), [0.29, 0.32, 0.17], LEATHER, { vary: 0.22 });
  ellipsoid(at([0, 1.06, 0.3]), [0.27, 0.09, 0.13], DARK_LEATHER);
  ellipsoid(at([0, 0.98, 0.42]), [0.035, 0.03, 0.015], BRONZE, { vary: 0.1 });
  for (const side of [-1, 1]) {
    tube(at([side * 0.16, 1.04, -0.08]), at([side * 0.16, 1.1, 0.18]), [0.03, 0.03], DARK_LEATHER);
    tube(at([side * 0.16, 0.95, 0.41]), at([side * 0.16, 0.65, 0.4]), [0.022, 0.022], DARK_LEATHER);
  }
  tube(at([-0.33, 1.21, 0.22]), at([0.33, 1.21, 0.22]), [0.1, 0.1], hex("#5a5a3a"), { folds: 3 });
  for (const side of [-1, 1]) {
    tube(at([side * 0.2, 1.21, 0.22]), at([side * 0.22, 1.21, 0.22]), [0.105, 0.105], DARK_LEATHER);
  }
  tube(at([-0.27, 0.58, 0.02]), at([0.27, 0.58, 0.02]), [0.025, 0.025], DARK_LEATHER);
  ellipsoid(at([0, 0.58, 0.38]), [0.06, 0.055, 0.02], BRONZE, { vary: 0.1 });
  ring(
    sculpt,
    at([0.33, 0.82, 0.26]),
    [
      [0, 1, 0],
      [0, 0, 1],
    ],
    0.1,
    0.022,
    hex("#8a7450"),
    22,
  );
  ellipsoid(at([-0.32, 0.72, 0.3]), [0.02, 0.11, 0.11], DARK_STEEL, { vary: 0.1 });
  tube(at([-0.32, 0.84, 0.3]), at([-0.32, 1, 0.31]), [0.015, 0.015], DARK_STEEL);
  tube(at([-0.12, 0.62, 0.42]), at([0.12, 0.62, 0.42]), [0.06, 0.06], hex("#2a2a2a"));
  // Arms, with hands showing at the ends of the sleeves: down, or the left holding a torch up.
  const arm = (side: number, hand: Vec3) => {
    tube(at([side * 0.33, 1.05, 0]), at(hand), [0.08, 0.07], cloth, { folds: 4 });
    ellipsoid(at(add(hand, [0, -0.04, 0])), [0.05, 0.055, 0.05], SKIN);
  };
  arm(1, hold === "weapon" ? [0.4, 1.32, -0.12] : [0.36, 0.72, 0.02]);
  arm(-1, hold === "torch" ? [-0.42, 1.5, -0.1] : [-0.36, 0.72, 0.02]);
  // The axe: over the right shoulder, or raised high, ready. Haft, bound grip, and a double bit.
  const [grip, head]: [Vec3, Vec3] =
    hold === "weapon"
      ? [
          [0.4, 1.28, -0.12],
          [0.5, 2.1, -0.3],
        ]
      : [
          [0.24, 0.95, 0.02],
          [0.42, 1.62, -0.06],
        ];
  tube(at(grip), at(head), [0.025, 0.025], WOOD);
  const along = (t: number) => add(grip, scale(add(head, scale(grip, -1)), t));
  tube(at(along(0.12)), at(along(0.4)), [0.03, 0.03], DARK_LEATHER, { folds: 8 });
  ellipsoid(at(along(0.95)), [0.12, 0.1, 0.022], STEEL, { vary: 0.1 });
  ellipsoid(at(add(along(0.95), [-0.2, 0.02, 0])), [0.1, 0.085, 0.022], STEEL, { vary: 0.1 });
  tube(at(head), at(add(head, [0.02, 0.1, 0])), [0.02, 0.004], STEEL);
  return hold === "torch" ? torch(sculpt, at([-0.42, 1.5, -0.1]), light, 0.95) : undefined;
}

/* The ranger: a green hooded cloak worn ragged at the hem, a quiver of arrows and a strung bow, and the second torch. */
export function ranger(
  sculpt: Sculptor,
  { at: origin, facing, hold, light }: Pose,
): Vec3 | undefined {
  const { random, ellipsoid, tube, speck } = sculpt;
  const at = (p: Vec3): Vec3 => [origin[0] + p[0] * facing, origin[1] + p[1], origin[2] + p[2]];
  const cloak = hex("#2a4430");
  const trousers = hex("#3a3024");
  boots(sculpt, at, 0.1, 0.95);
  for (const side of [-1, 1]) {
    tube(at([side * 0.1, 0.1, 0]), at([side * 0.1, 0.9, 0]), [0.07, 0.09], trousers, { folds: 4 });
  }
  tube(at([0, 1.5, 0.02]), at([0, 0.14, 0.06]), [0.22, 0.36], cloak, {
    vary: 0.12,
    folds: 8,
    motion: MOTION.idle,
    phase: 0.6,
  });
  tube(at([0, 0.92, 0.02]), at([0, 0.86, 0.04]), [0.235, 0.24], DARK_LEATHER, { folds: 8 });
  ellipsoid(at([0, 0.89, 0.22]), [0.055, 0.045, 0.02], BRONZE, { vary: 0.1 });
  for (let index = 0; index < 22; index++) {
    const angle = Math.PI * (0.1 + 0.8 * (index / 21)) + (random() - 0.5) * 0.1;
    ellipsoid(
      at([Math.cos(angle) * 0.35, 0.12 + random() * 0.05, 0.06 + Math.sin(angle) * 0.35]),
      [0.035, 0.05 + random() * 0.04, 0.02],
      scale(cloak, 0.8),
      { vary: 0.2 },
    );
  }
  // The hood, its trim, and its point lying back.
  ellipsoid(at([0, 1.66, 0]), [0.14, 0.17, 0.15], cloak);
  ellipsoid(at([0, 1.55, 0.01]), [0.17, 0.05, 0.16], hex("#3a5a3e"));
  tube(at([0, 1.76, 0.06]), at([0, 1.62, 0.2]), [0.06, 0.01], cloak);
  // The quiver, banded in bronze, with arrows: shafts, then fletching.
  tube(at([0.2, 1.62, 0.2]), at([-0.14, 0.86, 0.22]), [0.07, 0.06], LEATHER, { folds: 5 });
  for (const t of [0.1, 0.85]) {
    const from: Vec3 = [0.2 - 0.34 * t, 1.62 - 0.76 * t, 0.2 + 0.02 * t];
    tube(at(from), at(add(from, [-0.009, -0.02, 0])), [0.075, 0.075], BRONZE, { vary: 0.1 });
  }
  for (let index = 0; index < 6; index++) {
    const base: Vec3 = [0.15 + index * 0.02, 1.62, 0.2 + (index % 2) * 0.02];
    const tip = add(base, [0.04, 0.12, -0.01]);
    tube(at(base), at(tip), [0.006, 0.006], WOOD);
    speck(
      at(tip),
      [0.012, 0.03, 0.006],
      index % 3 === 0 ? [0.5, 0.08, 0.06] : [0.5, 0.48, 0.44],
      0.85,
      {
        lit: true,
      },
    );
  }
  // The bow on the back, and its string, unless it's drawn.
  if (hold !== "weapon") {
    for (let index = 0; index <= 24; index++) {
      const t = index / 24;
      const y = 0.75 + t * 1.15;
      ellipsoid(at([-0.2 + Math.sin(t * Math.PI) * 0.12, y, 0.24]), [0.02, 0.035, 0.02], WOOD, {
        vary: 0.1,
      });
    }
    tube(at([-0.2, 0.76, 0.245]), at([-0.2, 1.89, 0.245]), [0.004, 0.004], hex("#c8c0a8"));
  }
  ellipsoid(at([-0.08, 1.32, 0.25]), [0.02, 0.05, 0.022], DARK_LEATHER);
  // A pouch at the belt, map case, and the arms: one down, one holding the torch.
  ellipsoid(at([-0.27, 0.92, 0.08]), [0.06, 0.075, 0.05], LEATHER);
  tube(at([0.26, 0.84, 0.09]), at([0.28, 0.72, 0.14]), [0.06, 0.052], LEATHER, { folds: 4 });
  tube(at([0.28, 0.72, 0.14]), at([0.28, 0.68, 0.15]), [0.064, 0.064], DARK_LEATHER);
  tube(at([0.24, 1.42, 0]), at([0.28, 0.95, 0.02]), [0.065, 0.055], cloak, { folds: 4 });
  ellipsoid(at([0.285, 0.9, 0.02]), [0.045, 0.05, 0.045], DARK_LEATHER);
  // The left arm: holding a torch up, or out in front with an arrow nocked, or down.
  const hand = (
    {
      torch: [-0.4, 1.97, -0.08],
      weapon: [-0.3, 1.45, -0.62],
      none: [-0.3, 0.9, 0.02],
    } satisfies Record<Hold, Vec3>
  )[hold];
  const elbow = add(scale(add([-0.24, 1.42, 0], hand), 0.5), [-0.1, -0.04, 0]);
  tube(at([-0.24, 1.42, 0]), at(elbow), [0.065, 0.055], cloak, { folds: 4 });
  tube(at(elbow), at(hand), [0.055, 0.05], cloak, { folds: 4 });
  ellipsoid(at(hand), [0.045, 0.05, 0.045], DARK_LEATHER);
  tube(at([0.27, 1.12, -0.02]), at([0.29, 1.03, -0.03]), [0.075, 0.075], DARK_LEATHER);
  if (hold === "weapon") {
    // The bow, drawn, and its arrow.
    for (let index = 0; index <= 16; index++) {
      const t = index / 16;
      ellipsoid(
        at(add(hand, [0, (t - 0.5) * 1.1, Math.sin(t * Math.PI) * -0.14])),
        [0.02, 0.035, 0.02],
        WOOD,
      );
    }
    tube(at(add(hand, [0.02, 0, 0.32])), at(add(hand, [0.01, 0, -0.18])), [0.006, 0.006], WOOD);
  }
  return hold === "torch" ? torch(sculpt, at([-0.4, 2, -0.08]), light, 1.05) : undefined;
}

/* The wizard: a starry blue robe with a moon on the back, a long white beard, a tall hat, a staff, and a hand held up to the wisp. */
export function wizard(
  sculpt: Sculptor,
  { at: origin, facing, hold, light }: Pose,
): Vec3 | undefined {
  const { random, ellipsoid, tube, speck } = sculpt;
  const at = (p: Vec3): Vec3 => [origin[0] + p[0] * facing, origin[1] + p[1], origin[2] + p[2]];
  const robe = hex("#252c60");
  const beard = hex("#d0ccc4");
  const sash = hex("#6a2a5a");
  tube(at([0, 1.45, 0]), at([0, 0.02, 0.05]), [0.22, 0.5], robe, {
    vary: 0.12,
    folds: 10,
    motion: MOTION.idle,
    phase: 0.85,
  });
  tube(at([0, 0.09, 0.05]), at([0, 0.02, 0.05]), [0.49, 0.505], GOLD, { vary: 0.15 });
  for (let index = -4; index <= 4; index++) {
    speck(at([index * 0.055, 0.105, 0.42]), 0.018, GOLD, 0.9, { lit: true });
  }
  tube(at([0, 1.03, 0.02]), at([0, 0.96, 0.025]), [0.33, 0.345], sash, { folds: 6 });
  tube(at([0.08, 0.98, 0.34]), at([0.12, 0.62, 0.4]), [0.035, 0.025], sash, { folds: 3 });
  ellipsoid(at([0, 1.5, 0]), [0.24, 0.14, 0.17], robe);
  // White hair down the back, and the beard showing either side.
  ellipsoid(at([0, 1.64, 0]), [0.12, 0.13, 0.12], hex("#b8b0a8"));
  tube(at([0, 1.66, 0.08]), at([0, 1.32, 0.17]), [0.1, 0.05], beard, { folds: 9 });
  for (const side of [-1, 1]) {
    tube(at([side * 0.1, 1.6, -0.08]), at([side * 0.07, 1.3, -0.12]), [0.06, 0.02], beard, {
      folds: 6,
    });
  }
  // The hat: brim, a gold band, and a crooked crown.
  ellipsoid(at([0, 1.79, 0]), [0.38, 0.035, 0.36], robe);
  tube(at([0, 1.8, 0]), at([0.1, 2.2, 0.03]), [0.17, 0.08], robe, { folds: 5 });
  tube(at([0, 1.82, 0]), at([0.012, 1.87, 0.004]), [0.172, 0.165], GOLD, { vary: 0.12 });
  tube(at([0.1, 2.2, 0.03]), at([0.24, 2.4, 0.08]), [0.08, 0.005], robe);
  // Stars over the robe, and a crescent moon between the shoulders.
  for (let index = 0; index < 60; index++) {
    const height = 0.15 + random() * 1.25;
    const radius = 0.22 + (0.28 * (1.45 - height)) / 1.45;
    const angle = (random() - 0.5) * Math.PI * 1.2 + Math.PI / 2;
    speck(
      at([Math.cos(angle) * radius, height, Math.sin(angle) * radius + 0.04]),
      0.008,
      [1.1, 0.9, 0.5],
      0.8,
    );
  }
  for (let index = 0; index < 14; index++) {
    const angle = Math.PI * (0.25 + (1.5 * index) / 13);
    const thick = Math.sin((Math.PI * index) / 13);
    speck(
      at([Math.cos(angle) * 0.075, 1.2 + Math.sin(angle) * 0.075, 0.285]),
      0.008 + 0.008 * thick,
      [1.2, 1, 0.55],
      0.9,
    );
  }
  // The right arm down to the staff; the left raised to the wisp, its wide sleeve fallen back.
  tube(at([0.28, 1.42, 0]), at([0.36, 1.05, -0.05]), [0.08, 0.1], robe, { folds: 5 });
  tube(at([0.36, 1.07, -0.05]), at([0.37, 1.03, -0.055]), [0.105, 0.11], GOLD, { vary: 0.12 });
  ellipsoid(at([0.38, 1, -0.07]), [0.045, 0.05, 0.045], SKIN);
  // The staff: planted, or raised high with its crystal blazing.
  const raised = hold === "weapon" ? 0.5 : 0;
  tube(at([0.38, raised, -0.08]), at([0.4, 2.1 + raised, -0.1]), [0.03, 0.03], WOOD, {
    vary: 0.3,
    folds: 3,
  });
  ellipsoid(at([0.4, 2.13 + raised, -0.1]), [0.07, 0.08, 0.07], WOOD, { vary: 0.3 });
  for (const band of [1.6, 2]) {
    tube(
      at([0.4, band - 0.02 + raised, -0.095]),
      at([0.4, band + 0.02 + raised, -0.1]),
      [0.045, 0.045],
      BRONZE,
      {
        vary: 0.1,
      },
    );
  }
  const crystal = at([0.4, 2.24 + raised, -0.1]);
  speck(crystal, [0.03, 0.045, 0.03], [0.5, 0.9, 1.2], 0.9);
  if (hold === "weapon") {
    speck(crystal, 0.14, [0.3, 0.5, 0.9], 0.6, { light });
    speck(crystal, 0.5, scale(WISPLIGHT, 0.05), 0.4, { light });
  }
  if (hold === "torch") {
    // The left arm raised to the wisp, its wide sleeve fallen back.
    tube(at([-0.26, 1.44, 0]), at([-0.48, 1.68, -0.1]), [0.08, 0.1], robe, { folds: 5 });
    tube(at([-0.47, 1.67, -0.1]), at([-0.5, 1.7, -0.11]), [0.105, 0.11], GOLD, { vary: 0.12 });
    tube(at([-0.48, 1.68, -0.1]), at([-0.6, 1.92, -0.2]), [0.045, 0.04], SKIN);
    ellipsoid(at([-0.62, 1.98, -0.22]), [0.05, 0.07, 0.04], SKIN);
    return at([-0.78, 2.3, -0.4]);
  }
  tube(at([-0.28, 1.42, 0]), at([-0.36, 1.05, -0.02]), [0.08, 0.1], robe, { folds: 5 });
  tube(at([-0.36, 1.07, -0.02]), at([-0.37, 1.03, -0.025]), [0.105, 0.11], GOLD, { vary: 0.12 });
  ellipsoid(at([-0.38, 1, -0.03]), [0.045, 0.05, 0.045], SKIN);
  return hold === "weapon" ? add(crystal, [0, 0.1, 0]) : undefined;
}
