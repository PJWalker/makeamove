/* eslint-disable @typescript-eslint/no-magic-numbers */
import { torch } from "./fire";
import { lookAround, windblown } from "./gear";
import type { Hold } from "./gear";
import type { Piece, Vec3 } from "./kit";
import { arm } from "./limbs";
import { placePart } from "./meshPack";
import model from "./meshes/ranger.json";
import { unit } from "./solid";
import { add, scale } from "./vec";

const LENGTHS = [0.27, 0.25] as const;
/** How far the string is drawn back from the bow's grip. */
const DRAWN = 0.36;
/** With an arrow nocked: which way the bow points, and leans. */
const AIM = unit([-0.42, -0.3, -0.86]);
const CANT: Vec3 = [0.62, 0.75, 0];

/** An elven scout mid-step, her hair and leaf-cut cloak flying, her bow never out of her hand. */
export default function ranger(piece: Piece, hold: Hold) {
  placePart(piece, model, "body");

  const head = piece.part([0, 1.5, -0.05]);
  lookAround(head, { span: 0.32, speed: 0.52 });
  placePart(head, model, "head");
  const hair = windblown(head, [0, 0.23, 0.1], { blown: 0.09, reach: 0.75, pace: 4.2, lift: 0.1 });
  placePart(hair, model, "hair");

  const cape = windblown(piece, [0, 1.46, 0.02], {
    blown: 0.13,
    reach: 1.1,
    pace: 3.8,
    lift: 0.12,
  });
  placePart(cape, model, "cape");

  const nocked = hold === "weapon";
  const bowHand: Vec3 = nocked ? [-0.2, 1.12, -0.44] : [-0.42, 1, -0.2];
  const left = arm(piece, model, {
    end: "L",
    shoulder: [-0.195, 1.39, -0.03],
    hand: bowHand,
    elbow: nocked ? [-1, -0.4, 0] : [-0.8, -0.2, 0.8],
    lengths: LENGTHS,
    sway: nocked ? 0.006 : 0.014,
  });
  const bow = nocked ? left.grip(CANT, AIM) : left.grip([0.12, 0.9, -0.42], [-0.35, -0.4, -0.85]);
  placePart(bow, model, "bow");
  placePart(bow, model, nocked ? "drawn" : "string");

  const free: { hand: Vec3; elbow: Vec3 } =
    hold === "torch"
      ? { hand: [0.42, 1.62, -0.24], elbow: [1, -0.7, 0.2] }
      : { hand: [0.33, 1.02, 0.16], elbow: [0.5, 0, 1] };
  const right = arm(piece, model, {
    end: "R",
    shoulder: [0.195, 1.39, -0.03],
    lengths: LENGTHS,
    ...(nocked
      ? { hand: add(bowHand, scale(AIM, -DRAWN)), elbow: [1, 0.15, 0.6], sway: 0.006 }
      : { ...free, sway: 0.018 }),
  });
  if (hold === "torch") return torch(right.grip([0.12, 1, -0.1], [0, 0, -1]), [0, 0.1, 0]);
  return undefined;
}
