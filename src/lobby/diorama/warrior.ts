/* eslint-disable @typescript-eslint/no-magic-numbers */
import { torch } from "./fire";
import { lookAround, windblown } from "./gear";
import type { Hold } from "./gear";
import type { Piece, Vec3 } from "./kit";
import { arm } from "./limbs";
import { placePart } from "./meshPack";
import model from "./meshes/warrior.json";

const LENGTHS = [0.29, 0.27] as const;

/** Where the sword hand goes: a torch held high, a blade low and ready, or resting on the shoulder. */
const HANDS: Record<Hold, { hand: Vec3; elbow: Vec3 }> = {
  torch: { hand: [0.5, 1.68, -0.2], elbow: [1, -0.7, 0.2] },
  weapon: { hand: [0.56, 0.98, -0.12], elbow: [0.7, 0, 1] },
  none: { hand: [0.4, 1.26, -0.24], elbow: [0.8, -0.8, 0.3] },
};

/** A knight-captain in fluted plate, a crimson crest and a torn cloak streaming behind her. */
export default function warrior(piece: Piece, hold: Hold) {
  placePart(piece, model, "body");

  const head = piece.part([0, 1.56, -0.03]);
  lookAround(head, { span: 0.22, speed: 0.38 });
  placePart(head, model, "head");
  const crest = windblown(head, [0, 0.26, 0], { blown: 0.075, reach: 0.6, pace: 5.2, lift: 0.07 });
  placePart(crest, model, "crest");

  const cape = windblown(piece, [0, 1.5, 0.03], { blown: 0.11, reach: 1.2, pace: 3.4, lift: 0.1 });
  placePart(cape, model, "cape");

  const left = arm(piece, model, {
    end: "L",
    shoulder: [-0.285, 1.415, 0],
    hand: [-0.42, 1.06, -0.24],
    elbow: [-0.8, -0.2, 0.8],
    lengths: LENGTHS,
  });
  placePart(left.grip([0.06, 1, 0], [-0.72, 0.08, -0.7]), model, "shield");

  const { hand, elbow } = HANDS[hold];
  const right = arm(piece, model, {
    end: "R",
    shoulder: [0.285, 1.415, 0],
    hand,
    elbow,
    lengths: LENGTHS,
    sway: 0.02,
  });
  if (hold === "torch") return torch(right.grip([0.12, 1, -0.1], [0, 0, -1]), [0, 0.1, 0]);
  const [up, front]: [Vec3, Vec3] =
    hold === "weapon"
      ? [
          [0.55, -0.62, -0.5],
          [0.6, 0.6, -0.2],
        ]
      : [
          [0.1, 0.62, 0.78],
          [1, 0, 0],
        ];
  placePart(right.grip(up, front), model, "sword");
  return undefined;
}
