/* eslint-disable @typescript-eslint/no-magic-numbers */
import { alive } from "./gear";
import { linear } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { placePart, placeTinted } from "./meshPack";
import dogModel from "./meshes/dog.json";

/*
 * The party's dog: a young collie-shepherd in a working harness, with bags at
 * its sides and a bedroll on its back (sculpted by scripts/models/build_dog.py).
 * It keeps watch ahead, and looks round now and then to see that everyone's coming.
 */

const BANDANAS = ["#b8342c", "#2f6fa8", "#d08a24"].map((hex) => linear(hex));

/** Where the head and tail turn. */
const NECK: Vec3 = [0, 0.62, -0.27];
const RUMP: Vec3 = [0, 0.53, 0.35];

/** How long it goes between looks round, how long it looks, and how long it takes to turn, in seconds. */
const EVERY = 9;
const LOOK = 3.4;
const TURN = 0.5;

const smooth = (value: number) => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};

/** Stands the dog on `piece`, turned `yaw` from facing straight ahead. */
export default function dog(piece: Piece, yaw: number) {
  const d = piece.diorama;
  piece.body.rotation.y = yaw;
  alive(piece);
  placePart(piece, dogModel, "body");
  placeTinted(piece, { model: dogModel, part: "bandana", tint: d.pick(BANDANAS) });
  const head = piece.part(NECK);
  placePart(head, dogModel, "head");
  const tail = piece.part(RUMP);
  placePart(tail, dogModel, "tail");

  const phase = d.between(0, 6);
  // Round by the shorter way to the viewer, who's behind.
  const round = (yaw < 0 ? -1 : 1) * Math.min(1.65, 2.65 - Math.abs(yaw));
  d.onPose((seconds) => {
    const since = (seconds + phase) % EVERY;
    const looking = smooth(since / TURN) * smooth((LOOK - since) / TURN);
    const watching = Math.sin(seconds * 0.7 + phase) * 0.22 * (1 - looking);
    head.body.rotation.set(
      Math.sin(seconds * 0.9 + phase) * 0.03 + looking * 0.06,
      round * looking + watching,
      // A tilt of the head as it looks.
      Math.sign(round) * looking * 0.2,
    );
    // The tail wags harder when it sees them.
    tail.body.rotation.z = Math.sin(seconds * 6.5 + phase) * (0.16 + looking * 0.22);
    tail.body.rotation.y = Math.sin(seconds * 6.5 + phase + 0.5) * (0.12 + looking * 0.2);
  });
}
