/* eslint-disable @typescript-eslint/no-magic-numbers */
import {
  BoxGeometry,
  CapsuleGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  LatheGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector2,
} from "three/webgpu";

import { blend, linear, shade, spanning } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { torch } from "./fire";
import { folded, lumpy } from "./props";
import { belt, BRASS, cape, DARK_LEATHER, LEATHER, legs, limb, shield, SKIN, STEEL } from "./gear";
import type { Hold } from "./gear";

/*
 * The four members of the party, each dressed and armed from gear.ts.
 */

export function warrior(piece: Piece, hold: Hold) {
  const mail = linear("#7c8698");
  const tabard = linear("#b8322c");
  legs(piece, { hip: 0.92, width: 0.12, radius: 0.085, colour: linear("#4a3a36") });
  // A mail coat, skirted below the belt, under a tabard.
  piece.solid(
    folded(new CylinderGeometry(0.23, 0.29, 0.34, 24, 2, true), 12, { depth: 0.03 }),
    mail,
    { at: [0, 0.86, 0], finish: "metal" },
  );
  piece.solid(
    lumpy(new CylinderGeometry(0.27, 0.22, 0.62, 24, 4), 0.04, { seed: 3, scale: 4 }),
    mail,
    { at: [0, 1.2, 0], finish: "metal" },
  );
  piece.solid(new BoxGeometry(0.36, 0.7, 0.02), tabard, {
    at: [0, 1.08, 0.235],
    turn: [0.05, 0, 0],
  });
  belt(piece, { y: 0.95, radius: 0.235 });
  // Pauldrons: overlapping plates on each shoulder.
  for (const side of [-1, 1]) {
    for (let plate = 0; plate < 3; plate++) {
      piece.solid(
        new SphereGeometry(0.16 - plate * 0.015, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2.2),
        shade(STEEL, -plate * 0.15),
        {
          finish: "metal",
          at: [side * (0.3 + plate * 0.03), 1.45 - plate * 0.07, 0],
          turn: [0, 0, -side * 0.35],
        },
      );
    }
  }
  limb(
    piece,
    [
      [-0.33, 1.38, 0],
      [-0.39, 1, 0.04],
    ],
    { radius: 0.07, colour: mail, end: 0.06 },
  );
  piece.solid(new CylinderGeometry(0.075, 0.065, 0.16, 12), STEEL, {
    finish: "metal",
    at: [-0.385, 1.04, 0.04],
  });
  const hand: Vec3 = hold === "none" ? [0.39, 1, 0.04] : [0.42, 1.12, -0.18];
  limb(piece, [[0.33, 1.38, 0], hand], { radius: 0.07, colour: mail, end: 0.06 });
  // A helm with a brow band, and a crest of horsehair.
  piece.solid(new SphereGeometry(0.155, 24, 16), STEEL, {
    finish: "metal",
    at: [0, 1.65, 0],
    size: [1, 1.08, 1],
  });
  piece.solid(new TorusGeometry(0.155, 0.02, 8, 28), shade(STEEL, -0.3), {
    finish: "metal",
    at: [0, 1.6, 0],
    turn: [Math.PI / 2, 0, 0],
  });
  piece.solid(new CylinderGeometry(0.16, 0.18, 0.1, 24, 1, true), shade(STEEL, -0.2), {
    finish: "metal",
    at: [0, 1.53, 0],
  });
  for (let tuft = 0; tuft < 7; tuft++) {
    const t = tuft / 6;
    piece.solid(new ConeGeometry(0.035, 0.28, 8), shade(tabard, -t * 0.4), {
      at: [0, 1.8 - t * 0.05, -0.12 + t * 0.3],
      turn: [0.8 + t * 1.2, 0, 0],
    });
  }
  cape(piece, { top: 1.47, length: 1.05, width: 0.42, colour: shade(tabard, -0.15) });
  shield(piece, [0.06, 1.1, 0.38], [Math.PI / 2 - 0.15, 0, 0]);
  if (hold === "torch") return torch(piece, hand, { lean: 0.2 });
  const sword = (at: Vec3, turn: Vec3) => {
    piece.solid(new BoxGeometry(0.065, 0.95, 0.015), linear("#dde4ee"), {
      at: [at[0] + Math.sin(-turn[2]) * 0.55, at[1] + Math.cos(turn[2]) * 0.55, at[2]],
      turn,
    });
    piece.solid(new BoxGeometry(0.3, 0.04, 0.05), BRASS, {
      finish: "metal",
      at: [at[0] + Math.sin(-turn[2]) * 0.06, at[1] + Math.cos(turn[2]) * 0.06, at[2]],
      turn,
    });
    piece.solid(new CylinderGeometry(0.022, 0.022, 0.16, 8), DARK_LEATHER, { at, turn });
    piece.solid(new SphereGeometry(0.035, 10, 8), BRASS, {
      finish: "metal",
      at: [at[0] - Math.sin(-turn[2]) * 0.1, at[1] - Math.cos(turn[2]) * 0.1, at[2]],
    });
  };
  if (hold === "weapon") sword(hand, [0, 0, -0.25]);
  else {
    piece.solid(new BoxGeometry(0.07, 0.85, 0.035), DARK_LEATHER, {
      at: [-0.32, 0.62, 0.08],
      turn: [0, 0, 0.3],
    });
    piece.solid(new BoxGeometry(0.08, 0.06, 0.04), BRASS, {
      finish: "metal",
      at: [-0.44, 0.24, 0.08],
      turn: [0, 0, 0.3],
    });
  }
  return undefined;
}

export function dwarf(piece: Piece, hold: Hold) {
  const jerkin = linear("#7a4a2c");
  const beard = linear("#c8642a");
  const bronze = linear("#b88238");
  legs(piece, { hip: 0.58, width: 0.14, radius: 0.105, colour: linear("#3e4a2e"), size: 0.9 });
  piece.solid(
    lumpy(new CylinderGeometry(0.31, 0.34, 0.52, 24, 4), 0.04, { seed: 5, scale: 4 }),
    jerkin,
    { at: [0, 0.8, 0] },
  );
  piece.solid(
    folded(new CylinderGeometry(0.33, 0.37, 0.18, 24, 2, true), 9, { depth: 0.04 }),
    shade(jerkin, -0.3),
    { at: [0, 0.56, 0] },
  );
  belt(piece, { y: 0.62, radius: 0.335, colour: DARK_LEATHER });
  // A pack, with a rolled blanket strapped on top and a pan hanging off it.
  const pack = linear("#8a6a40");
  piece.solid(new BoxGeometry(0.44, 0.44, 0.22), pack, { at: [0, 0.88, 0.32] });
  piece.solid(new BoxGeometry(0.44, 0.14, 0.24), shade(pack, -0.25), {
    at: [0, 1.06, 0.33],
    turn: [0.25, 0, 0],
  });
  for (const x of [-0.12, 0.12])
    piece.solid(new BoxGeometry(0.04, 0.46, 0.235), DARK_LEATHER, { at: [x, 0.88, 0.32] });
  piece.solid(new CylinderGeometry(0.1, 0.1, 0.56, 16), linear("#4a6a8a"), {
    at: [0, 1.17, 0.31],
    turn: [0, 0, Math.PI / 2],
  });
  for (const x of [-0.18, 0.18])
    piece.solid(new TorusGeometry(0.105, 0.012, 6, 16), DARK_LEATHER, {
      at: [x, 1.17, 0.31],
      turn: [0, Math.PI / 2, 0],
    });
  piece.solid(new CylinderGeometry(0.11, 0.1, 0.03, 20), linear("#3a3438"), {
    at: [0.26, 0.8, 0.4],
    turn: [Math.PI / 2, 0, 0.3],
  });
  // Straps over the shoulders.
  for (const side of [-1, 1])
    piece.solid(new BoxGeometry(0.06, 0.4, 0.02), DARK_LEATHER, {
      at: [side * 0.14, 1, 0.24],
      turn: [-0.5, 0, 0],
    });
  limb(
    piece,
    [
      [-0.35, 0.98, 0],
      [-0.42, 0.66, 0.04],
    ],
    { radius: 0.09, colour: jerkin, end: 0.075 },
  );
  const hand: Vec3 = hold === "none" ? [0.42, 0.66, 0.04] : [0.44, 0.95, -0.15];
  limb(piece, [[0.35, 0.98, 0], hand], { radius: 0.09, colour: jerkin, end: 0.075 });
  piece.solid(new SphereGeometry(0.16, 20, 14), SKIN, { at: [0, 1.15, 0] });
  // Beard bulging out either side of the head, braids hanging down with brass rings.
  for (const side of [-1, 1]) {
    piece.solid(
      lumpy(new IcosahedronGeometry(0.12, 2), 0.15, { seed: 7 + side, scale: 12 }),
      beard,
      { at: [side * 0.15, 1.06, -0.06] },
    );
    limb(
      piece,
      [
        [side * 0.18, 1, -0.02],
        [side * 0.22, 0.8, 0.02],
      ],
      { radius: 0.035, colour: beard, end: 0.025 },
    );
    piece.solid(new TorusGeometry(0.035, 0.012, 6, 12), BRASS, {
      finish: "metal",
      at: [side * 0.21, 0.85, 0.01],
      turn: [Math.PI / 2, 0, 0],
    });
  }
  // A bronze helm with a riveted band, and horns.
  piece.solid(new SphereGeometry(0.185, 24, 12, 0, Math.PI * 2, 0, Math.PI / 1.8), bronze, {
    at: [0, 1.17, 0],
  });
  piece.solid(new TorusGeometry(0.18, 0.022, 8, 28), shade(bronze, -0.4), {
    at: [0, 1.17, 0],
    turn: [Math.PI / 2, 0, 0],
  });
  for (let rivet = 0; rivet < 8; rivet++) {
    const angle = (rivet / 8) * Math.PI * 2;
    piece.solid(new SphereGeometry(0.014, 6, 4), BRASS, {
      finish: "metal",
      at: [Math.sin(angle) * 0.2, 1.17, Math.cos(angle) * 0.2],
    });
  }
  for (const side of [-1, 1]) {
    const horn = new LatheGeometry(
      Array.from(
        { length: 8 },
        (_, index) => new Vector2(0.05 * (1 - index / 7) + 0.004, index * 0.045),
      ),
      12,
    );
    piece.solid(
      horn,
      (at) => blend(linear("#c8b890"), linear("#f4ecd8"), Math.min(1, Math.abs(at.y - 1.3) * 3)),
      { at: [side * 0.2, 1.24, 0], turn: [0, 0, -side] },
    );
  }
  if (hold === "torch") return torch(piece, hand, { lean: 0.25, size: 0.9 });
  const axe = (at: Vec3, turn: Vec3) => {
    piece.solid(new CylinderGeometry(0.025, 0.028, 0.9, 10), linear("#6a4a30"), { at, turn });
    const head: Vec3 = [at[0] + Math.sin(-turn[2]) * 0.36, at[1] + Math.cos(turn[2]) * 0.36, at[2]];
    piece.solid(
      new CylinderGeometry(0.22, 0.22, 0.035, 24, 1, false, 0, Math.PI * 0.9),
      linear("#c8d0dc"),
      { at: head, turn: [Math.PI / 2, 0, turn[2] + Math.PI / 2] },
    );
    piece.solid(new BoxGeometry(0.07, 0.12, 0.06), linear("#5a6068"), { at: head, turn });
  };
  if (hold === "weapon") axe([hand[0] + 0.05, hand[1] + 0.3, hand[2]], [0, 0, -0.35]);
  else axe([-0.14, 1, 0.46], [0, 0, 0.7]);
  return undefined;
}

export function ranger(piece: Piece, hold: Hold) {
  const cloak = linear("#2f6a3a");
  const tunic = linear("#6a4a30");
  legs(piece, { hip: 0.9, width: 0.1, radius: 0.072, colour: linear("#4a3a2e") });
  piece.solid(
    lumpy(new CylinderGeometry(0.2, 0.23, 0.62, 20, 4), 0.04, { seed: 9, scale: 4 }),
    tunic,
    { at: [0, 1.17, 0] },
  );
  belt(piece, { y: 0.92, radius: 0.215 });
  limb(
    piece,
    [
      [-0.26, 1.38, 0],
      [-0.33, 1, 0.02],
    ],
    { radius: 0.06, colour: tunic, end: 0.05 },
  );
  const hand: Vec3 = hold === "none" ? [0.33, 1, 0.02] : [0.37, 1.2, -0.2];
  limb(piece, [[0.26, 1.38, 0], hand], { radius: 0.06, colour: tunic, end: 0.05 });
  for (const at of [[-0.33, 1.02, 0.02], hand] as Vec3[])
    piece.solid(new CylinderGeometry(0.062, 0.055, 0.14, 10), LEATHER, {
      at: [at[0], at[1] + 0.06, at[2]],
    });
  // A quiver of arrows across the back.
  const quiver: Vec3 = [0.12, 1.28, 0.24];
  piece.solid(new CylinderGeometry(0.075, 0.06, 0.58, 16), LEATHER, {
    at: quiver,
    turn: [0, 0, -0.4],
  });
  piece.solid(new TorusGeometry(0.075, 0.012, 6, 16), BRASS, {
    finish: "metal",
    at: [quiver[0] + 0.11, quiver[1] + 0.25, quiver[2]],
    turn: [Math.PI / 2, 0, -0.4],
  });
  piece.solid(new BoxGeometry(0.04, 0.75, 0.02), DARK_LEATHER, {
    at: [0, 1.25, 0.21],
    turn: [0, 0, 0.75],
  });
  for (let arrow = 0; arrow < 6; arrow++) {
    const base: Vec3 = [
      quiver[0] + 0.14 + (arrow % 3) * 0.02,
      quiver[1] + 0.32,
      quiver[2] + (arrow - 2.5) * 0.02,
    ];
    piece.solid(new CylinderGeometry(0.007, 0.007, 0.2, 5), linear("#c8a878"), {
      at: base,
      turn: [0, 0, -0.4],
    });
    piece.solid(
      new ConeGeometry(0.025, 0.1, 3),
      arrow % 2 === 0 ? linear("#eae2d2") : linear("#b83a2a"),
      { at: [base[0] + 0.04, base[1] + 0.12, base[2]], turn: [0, 0, -0.4] },
    );
  }
  cape(piece, { top: 1.46, length: 1.15, width: 0.38, colour: cloak, hood: true });
  // The hood, up, peaked at the back.
  piece.solid(folded(new SphereGeometry(0.175, 24, 16), 6, { depth: 0.04 }), shade(cloak, 0.08), {
    at: [0, 1.62, 0.02],
    size: [1, 1.05, 1.05],
  });
  piece.solid(new ConeGeometry(0.12, 0.26, 16), shade(cloak, 0.08), {
    at: [0, 1.62, 0.19],
    turn: [Math.PI / 2 + 0.5, 0, 0],
  });
  const bow = (at: Vec3, turn: Vec3) => {
    piece.solid(new TorusGeometry(0.62, 0.02, 8, 32, Math.PI * 0.7), linear("#6a4226"), {
      at,
      turn,
    });
    piece.solid(new TorusGeometry(0.62, 0.026, 8, 6, Math.PI * 0.08), DARK_LEATHER, {
      at,
      turn: [turn[0], turn[1], turn[2] + Math.PI * 0.31],
    });
  };
  if (hold === "weapon") bow([-0.32, 1.25, -0.25], [0, Math.PI / 2, -Math.PI * 0.35 + Math.PI / 2]);
  else bow([-0.05, 1.05, 0.3], [0, 0, Math.PI * 0.15]);
  if (hold === "torch") return torch(piece, hand, { lean: 0.18 });
  return undefined;
}

export function wizard(piece: Piece, hold: Hold): Vec3 | undefined {
  const d = piece.diorama;
  const robe = linear("#34349a");
  const trim = linear("#e0b848");
  piece.solid(
    folded(new CylinderGeometry(0.19, 0.47, 1.32, 32, 6), 9, { depth: 0.05 }),
    (at) => blend(shade(robe, -0.3), robe, Math.min(1, at.y / 0.9)),
    { at: [0, 0.66, 0] },
  );
  piece.solid(
    folded(new CylinderGeometry(0.47, 0.48, 0.07, 32, 1, true), 9, { depth: 0.05 }),
    trim,
    { at: [0, 0.04, 0] },
  );
  belt(piece, { y: 0.98, radius: 0.27, colour: linear("#5a2a6a") });
  // Gold stars scattered over the robe's back.
  for (let star = 0; star < 7; star++) {
    const y = d.between(0.3, 1.15);
    const radius = 0.21 + (1 - y / 1.32) * 0.27;
    const angle = d.between(-0.9, 0.9);
    piece.glow(new CircleGeometry(0.03, 5), trim, {
      at: [Math.sin(angle) * radius, y, Math.cos(angle) * radius + 0.01],
      turn: [0, angle, 0],
    });
  }
  // Wide sleeves.
  for (const side of [-1, 1]) {
    const elbow: Vec3 = [side * 0.29, 1, 0.04];
    limb(piece, [[side * 0.22, 1.25, 0], elbow], { radius: 0.075, colour: robe, end: 0.08 });
    piece.solid(
      folded(new CylinderGeometry(0.08, 0.15, 0.3, 16, 2, true), 5, { depth: 0.06 }),
      shade(robe, -0.1),
      { at: [elbow[0], elbow[1] - 0.12, elbow[2]] },
    );
  }
  const hand: Vec3 = hold === "none" ? [0.33, 0.86, 0.04] : [0.4, 1.1, -0.12];
  if (hold !== "none")
    limb(piece, [[0.29, 1, 0.04], hand], { radius: 0.06, colour: robe, end: 0.05 });
  // Long white hair down the back, and the beard's ends showing either side.
  piece.solid(
    folded(new CapsuleGeometry(0.13, 0.32, 6, 16), 8, { depth: 0.08 }),
    linear("#e6e4de"),
    { at: [0, 1.25, 0.08], size: [1, 1, 0.6] },
  );
  for (const side of [-1, 1])
    piece.solid(new ConeGeometry(0.06, 0.3, 10), linear("#e6e4de"), {
      at: [side * 0.12, 1.28, -0.08],
      turn: [Math.PI, 0, side * 0.2],
    });
  piece.solid(new SphereGeometry(0.14, 20, 14), SKIN, { at: [0, 1.48, 0] });
  // A wide brim and a tall, crumpled hat that bends back at the tip.
  const hat = piece.part([0, 1.54, 0]);
  const blue = linear("#2a2a7e");
  hat.solid(folded(new CylinderGeometry(0.38, 0.38, 0.025, 32), 6, { depth: 0.05 }), blue, {
    finish: "velvet",
  });
  hat.solid(new CylinderGeometry(0.165, 0.2, 0.07, 24), trim, {
    finish: "velvet",
    at: [0, 0.05, 0],
  });
  hat.solid(new BoxGeometry(0.06, 0.06, 0.02), linear("#c0c8d0"), {
    finish: "metal",
    at: [0, 0.05, 0.2],
  });
  const segments: [Vec3, number, number, number][] = [
    [[0, 0.22, 0], 0.18, 0.11, 0],
    [[0, 0.42, 0.04], 0.11, 0.07, 0.35],
    [[0, 0.56, 0.13], 0.07, 0.035, 0.8],
    [[0, 0.62, 0.27], 0.035, 0.005, 1.3],
  ];
  for (const [at, bottom, top, lean] of segments) {
    hat.solid(
      lumpy(new CylinderGeometry(top, bottom, 0.2, 20, 2), 0.06, { seed: 13, scale: 6 }),
      (point) => blend(shade(blue, -0.2), blue, Math.min(1, point.y)),
      { finish: "velvet", at, turn: [lean, 0, 0] },
    );
  }
  const phase = d.between(0, 6);
  d.onPose((seconds) => {
    hat.body.rotation.x = Math.sin(seconds * 1.3 + phase) * 0.035;
  });
  // A gnarled staff, with a crystal caught in its head.
  const staffHand: Vec3 = hold === "torch" ? [-0.31, 0.88, 0.04] : hand;
  const head: Vec3 = [staffHand[0] + 0.05, staffHand[1] + 0.78, staffHand[2]];
  piece.solid(
    spanning(
      (length) =>
        lumpy(new CylinderGeometry(0.026, 0.034, length, 8, 10), 0.12, { seed: 21, scale: 14 }),
      [staffHand[0] - 0.02, 0.02, staffHand[2]],
      head,
    ),
    linear("#6a4a30"),
  );
  for (const side of [-1, 1]) {
    piece.solid(new ConeGeometry(0.02, 0.18, 6), linear("#6a4a30"), {
      at: [head[0] + side * 0.05, head[1] + 0.06, head[2]],
      turn: [0, 0, -side * 0.5],
    });
  }
  const crystal = new IcosahedronGeometry(0.07, 0);
  if (hold === "weapon") {
    piece.glow(crystal, linear("#a8d8ff"), {
      at: [head[0], head[1] + 0.08, head[2]],
      size: [1, 1.6, 1],
    });
    d.pointLight([head[0], head[1] + 0.1, head[2]], linear("#7ab0ff"), {
      strength: 3,
      reach: 6,
      period: 2.2,
      piece,
    });
  } else {
    piece.solid(crystal, linear("#6a8ab0"), {
      at: [head[0], head[1] + 0.08, head[2]],
      size: [1, 1.6, 1],
      faceted: true,
    });
  }
  return hold === "torch" ? hand : undefined;
}
