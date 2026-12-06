/* eslint-disable @typescript-eslint/no-magic-numbers */
import {
  BoxGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  SphereGeometry,
  TorusGeometry,
} from "three/webgpu";
import type { Diorama } from "./diorama";
import { linear, shade } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { lumpy } from "./props";
import { mushroom } from "./trees";

/*
 * Things left lying where they have no business being: a chest, some armour,
 * old bones, a sword in a stone, a barrel, a ring of toadstools, a signpost.
 */

/** A brass-bound chest, its lid open on gold. */
function chest(piece: Piece) {
  const d = piece.diorama;
  const wood = linear("#7a4a2a");
  const brass = linear("#d8a83a");
  piece.solid(new BoxGeometry(0.8, 0.45, 0.5), wood, { at: [0, 0.22, 0] });
  for (const x of [-0.3, 0.3])
    piece.solid(new BoxGeometry(0.06, 0.47, 0.52), brass, { at: [x, 0.22, 0] });
  piece.solid(new CylinderGeometry(0.25, 0.25, 0.8, 10, 1, false, 0, Math.PI), wood, {
    at: [0, 0.5, -0.2],
    turn: [-1.1, 0, Math.PI / 2],
  });
  for (let coin = 0; coin < 10; coin++) {
    piece.solid(
      new CylinderGeometry(0.05, 0.05, 0.015, 8),
      shade(linear("#f0c040"), d.between(-0.2, 0.3)),
      {
        at: [d.between(-0.32, 0.32), 0.46 + d.random() * 0.05, d.between(-0.18, 0.18)],
        turn: [d.between(-0.5, 0.5), 0, d.between(-0.5, 0.5)],
      },
    );
  }
}

/** An empty suit of armour, standing. */
function armour(piece: Piece) {
  const steel = linear("#9aa4b4");
  piece.solid(new CylinderGeometry(0.04, 0.04, 0.9, 5), linear("#4a3a2a"), {
    at: [0, 0.45, -0.08],
  });
  piece.solid(new CylinderGeometry(0.24, 0.2, 0.55, 8), steel, { at: [0, 1.15, 0] });
  for (const x of [-0.27, 0.27])
    piece.solid(new SphereGeometry(0.13, 8, 6), shade(steel, -0.3), { at: [x, 1.38, 0] });
  piece.solid(new SphereGeometry(0.15, 10, 8), steel, { at: [0, 1.6, 0] });
  piece.solid(new BoxGeometry(0.2, 0.03, 0.05), linear("#1a1a22"), { at: [0, 1.6, 0.14] });
  for (const x of [-0.1, 0.1])
    piece.solid(new CylinderGeometry(0.07, 0.06, 0.8, 6), shade(steel, -0.2), { at: [x, 0.45, 0] });
}

/** A heap of old bones and a skull. */
function bones(piece: Piece) {
  const d = piece.diorama;
  const bone = linear("#e6dcc4");
  piece.solid(new SphereGeometry(0.14, 10, 8), bone, { at: [0, 0.12, 0], size: [1, 0.9, 1.1] });
  for (const x of [-0.05, 0.05])
    piece.solid(new SphereGeometry(0.035, 6, 5), linear("#2a2420"), { at: [x, 0.14, 0.12] });
  for (let index = 0; index < 5; index++) {
    piece.solid(new CylinderGeometry(0.025, 0.025, d.between(0.3, 0.5), 5), bone, {
      at: [d.between(-0.4, 0.4), 0.03, d.between(-0.3, 0.2)],
      turn: [Math.PI / 2, d.between(0, 3), 0],
    });
  }
}

/** A sword stood point-down in the ground. */
function sword(piece: Piece) {
  piece.solid(new BoxGeometry(0.08, 0.9, 0.02), linear("#c8d0dc"), { at: [0, 0.4, 0] });
  piece.solid(new BoxGeometry(0.36, 0.05, 0.06), linear("#c89a3a"), { at: [0, 0.86, 0] });
  piece.solid(new CylinderGeometry(0.025, 0.025, 0.2, 5), linear("#5a2a1a"), { at: [0, 0.98, 0] });
  piece.solid(new SphereGeometry(0.04, 6, 5), linear("#c89a3a"), { at: [0, 1.1, 0] });
  piece.solid(lumpy(new IcosahedronGeometry(0.25, 3), 0.2, { seed: 7 }), linear("#6a6270"), {
    at: [0, 0.05, 0],
    size: [1.4, 0.5, 1.1],
  });
}

/** A barrel, hooped. */
function barrel(piece: Piece) {
  piece.solid(new CylinderGeometry(0.26, 0.26, 0.7, 10), linear("#8a5a32"), {
    at: [0, 0.35, 0],
    size: [1, 1, 1],
  });
  piece.solid(new SphereGeometry(0.3, 10, 6), linear("#8a5a32"), {
    at: [0, 0.35, 0],
    size: [1, 1.05, 1],
  });
  for (const y of [0.12, 0.58])
    piece.solid(new TorusGeometry(0.285, 0.02, 4, 16), linear("#3a3438"), {
      at: [0, y, 0],
      turn: [Math.PI / 2, 0, 0],
    });
}

/** A ring of glowing mushrooms. */
function fairyRing(piece: Piece) {
  const d = piece.diorama;
  const caps = [linear("#7af0d0"), linear("#b08aff")];
  for (let index = 0; index < 9; index++) {
    const angle = (index / 9) * Math.PI * 2;
    mushroom(piece, [Math.cos(angle) * 0.6, 0, Math.sin(angle) * 0.45], {
      cap: d.pick(caps),
      size: d.between(0.8, 1.4),
      glows: true,
    });
  }
}

/** A signpost, its arms pointing every which way. */
function signpost(piece: Piece) {
  const d = piece.diorama;
  const wood = linear("#7a5a3a");
  piece.solid(new BoxGeometry(0.08, 1.6, 0.08), wood, { at: [0, 0.8, 0] });
  for (let arm = 0; arm < 3; arm++) {
    piece.solid(new BoxGeometry(0.6, 0.14, 0.03), shade(wood, d.between(-0.2, 0.2)), {
      at: [0, 1.4 - arm * 0.22, 0.05],
      turn: [0, d.between(-0.8, 0.8), d.between(-0.1, 0.1)],
    });
  }
}

const STRAYS = [chest, armour, bones, sword, barrel];
/** Strays that need earth to grow in or stand in. */
const ROOTED = [fairyRing, signpost];

/** Now and then, something stands where it has no business being; `place` says where, and `soil` whether the floor is earth. */
export default function strays(d: Diorama, place: () => Vec3, { soil = false } = {}) {
  if (d.random() < 0.35) return;
  const piece = d.piece(place());
  piece.body.rotation.y = d.between(-0.6, 0.6);
  d.pick(soil ? [...STRAYS, ...ROOTED] : STRAYS)(piece);
}
