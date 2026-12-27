/* eslint-disable @typescript-eslint/no-magic-numbers */
import { lookAround, windblown } from "./gear";
import type { Hold } from "./gear";
import { linear } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { arm } from "./limbs";
import { placePart } from "./meshPack";
import model from "./meshes/wizard.json";
import { icosahedron } from "./polyhedra";

const LENGTHS = [0.27, 0.25] as const;
/** How far above the hand the staff's fingers close. */
const CRYSTAL = 0.885;

/** The crystal hanging in the staff's grasp, turning and bobbing: alight, or sleeping. */
function crystal(staff: Piece, lit: boolean) {
  const d = staff.diorama;
  const orb = staff.part([0, CRYSTAL, 0]);
  const cut = icosahedron({ radius: 0.058, detail: 0 });
  if (lit) {
    orb.glow(cut, linear("#a8d8ff"), { size: [1, 1.6, 1] });
    for (let mote = 0; mote < 3; mote++) {
      const angle = (mote / 3) * Math.PI * 2;
      orb.glow(icosahedron({ radius: 0.014, detail: 0 }), linear("#d8f0ff"), {
        at: [Math.cos(angle) * 0.19, Math.sin(angle * 2) * 0.05, Math.sin(angle) * 0.19],
      });
    }
    d.pointLight([0, 0.02, 0], linear("#7ab0ff"), {
      strength: 3,
      reach: 6,
      period: 2.2,
      piece: orb,
    });
  } else {
    orb.crystal(cut, linear("#4a7ac8"), { size: [1, 1.6, 1] });
  }
  const phase = d.between(0, 6);
  d.onPose((seconds) => {
    orb.body.rotation.y = seconds * 0.9 + phase;
    orb.hinge.position.y = CRYSTAL + Math.sin(seconds * 2.1 + phase) * 0.018;
  });
}

/** Leaning into the wind on his staff, his beard over his shoulder and the night sky on his back. Where his free hand is raised, if it is, for his wisp to hang over. */
export default function wizard(piece: Piece, hold: Hold): Vec3 | undefined {
  placePart(piece, model, "body");
  const robe = windblown(piece, [0, 1.04, -0.02], {
    blown: 0.05,
    reach: 1.1,
    pace: 2.7,
    lift: 0.025,
  });
  placePart(robe, model, "robe");

  const head = piece.part([0, 1.46, -0.13]);
  lookAround(head, { span: 0.25, speed: 0.36 });
  placePart(head, model, "head");
  const beard = windblown(head, [0, 0.04, -0.11], {
    blown: 0.06,
    reach: 0.8,
    pace: 2.9,
    lift: 0.05,
  });
  placePart(beard, model, "beard");
  const hat = windblown(head, [0, 0.2, 0.01], { blown: 0.035, reach: 0.6, pace: 2.2, lift: 0.03 });
  placePart(hat, model, "hat");

  // The staff in his right hand, planted ahead of him; or thrust out before him, alight.
  const alight = hold === "weapon";
  const right = arm(piece, model, {
    end: "R",
    shoulder: [0.2, 1.36, -0.03],
    hand: alight ? [0.42, 1.34, -0.4] : [0.44, 1.1, -0.27],
    elbow: [0.9, -1, 0.4],
    lengths: LENGTHS,
    sway: alight ? 0.02 : 0.006,
  });
  const staff = right.grip(alight ? [0.2, 0.9, -0.38] : [0.03, 1, 0.04], [0, 0, -1]);
  placePart(staff, model, "staff");
  crystal(staff, alight);

  // His left hand up, a light dancing over it, or loose at his side.
  const raised: Vec3 = [-0.46, 1.42, -0.3];
  const up = hold === "torch";
  arm(piece, model, {
    end: "L",
    shoulder: [-0.2, 1.36, -0.03],
    hand: up ? raised : [-0.38, 1.02, -0.16],
    elbow: up ? [-0.6, -1, 0.1] : [-0.9, -0.2, 0.7],
    lengths: LENGTHS,
    sway: 0.018,
  });
  return up ? raised : undefined;
}
