/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { Diorama } from "./diorama";
import { linear } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { placePart } from "./meshPack";
import model from "./meshes/strays.json";
import { mushroom } from "./undergrowth";

/*
 * Things left lying where they have no business being: a chest, some armour,
 * old bones, a sword in a stone, a barrel, a ring of toadstools, a signpost.
 */

/** A ring of glowing mushrooms. */
function fairyRing(piece: Piece) {
  const d = piece.diorama;
  const caps = [linear("#7af0d0"), linear("#b08aff")];
  for (let index = 0; index < 11; index++) {
    const angle = (index / 11) * Math.PI * 2 + d.between(-0.12, 0.12);
    const out = d.between(0.92, 1.1);
    mushroom(piece, [Math.cos(angle) * 0.6 * out, 0, Math.sin(angle) * 0.45 * out], {
      cap: d.pick(caps),
      size: d.between(0.6, 1.4),
      glows: true,
    });
  }
}

/** One of the sculpted ones. */
const sculpted = (part: keyof typeof model.parts) => (piece: Piece) => {
  placePart(piece, model, part);
};

const STRAYS = (["chest", "armour", "bones", "sword", "barrel"] as const).map((part) =>
  sculpted(part),
);
/** Strays that need earth to grow in or stand in. */
const ROOTED = [fairyRing, sculpted("signpost")];

/** Now and then, something stands where it has no business being; `place` says where, and `soil` whether the floor is earth. */
export default function strays(d: Diorama, place: () => Vec3, { soil = false } = {}) {
  if (d.random() < 0.35) return;
  const piece = d.piece(place());
  piece.body.rotation.y = d.between(-0.6, 0.6);
  d.pick(soil ? [...STRAYS, ...ROOTED] : STRAYS)(piece);
}
