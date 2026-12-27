/* eslint-disable @typescript-eslint/no-magic-numbers */
import { torch } from "./fire";
import { lookAround, windblown } from "./gear";
import type { Hold } from "./gear";
import type { Piece, Vec3 } from "./kit";
import { arm } from "./limbs";
import { placePart } from "./meshPack";
import model from "./meshes/dwarf.json";

const LENGTHS = [0.235, 0.22] as const;

/** Where his right hand goes: a torch up over his horns, his axe raised, or his axe over his shoulder. */
const HANDS: Record<Hold, { hand: Vec3; elbow: Vec3 }> = {
  torch: { hand: [0.62, 1.2, -0.18], elbow: [1, -0.8, 0.1] },
  weapon: { hand: [0.62, 0.98, -0.2], elbow: [1, -0.6, 0.4] },
  none: { hand: [0.5, 0.86, -0.27], elbow: [1, -0.6, 0.3] },
};

/** A lantern swinging from the keg. */
function lantern(piece: Piece) {
  const d = piece.diorama;
  const part = piece.part([0.32, 0.9, 0.4]);
  placePart(part, model, "lantern");
  const phase = d.between(0, 6);
  d.onPose((seconds) => {
    part.body.rotation.z = Math.sin(seconds * 2.1 + phase) * 0.14;
    part.body.rotation.x = Math.cos(seconds * 1.5 + phase) * 0.1;
  });
}

/** A brewer turned axeman, his keg on his back and a ram's horns on his helm. */
export default function dwarf(piece: Piece, hold: Hold) {
  placePart(piece, model, "body");
  lantern(piece);

  const head = piece.part([0, 1.08, -0.05]);
  lookAround(head, { span: 0.26, speed: 0.44 });
  placePart(head, model, "head");
  const beard = windblown(head, [0, 0.04, -0.12], {
    blown: 0.03,
    reach: 0.6,
    pace: 2.6,
    lift: 0.04,
  });
  placePart(beard, model, "beard");

  arm(piece, model, {
    end: "L",
    shoulder: [-0.335, 0.97, 0],
    hand: [-0.5, 0.63, -0.14],
    elbow: [-0.9, 0, 0.6],
    lengths: LENGTHS,
  });
  const { hand, elbow } = HANDS[hold];
  const right = arm(piece, model, {
    end: "R",
    shoulder: [0.335, 0.97, 0],
    hand,
    elbow,
    lengths: LENGTHS,
    sway: 0.02,
  });
  if (hold === "torch") {
    // His axe slung across the keg.
    const slung = piece.part([0.02, 0.82, 0.67]);
    slung.body.rotation.z = 0.85;
    placePart(slung, model, "axe");
    return torch(right.grip([0.1, 1, -0.1], [0, 0, -1]), [0, 0.1, 0], { size: 0.9 });
  }
  const up: Vec3 = hold === "weapon" ? [0.28, 0.95, -0.12] : [0.12, 0.62, 0.72];
  placePart(right.grip(up, hold === "weapon" ? [0.5, 0, -1] : [0.6, 0.5, -0.5]), model, "axe");
  return undefined;
}
