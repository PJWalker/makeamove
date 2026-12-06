/* eslint-disable @typescript-eslint/no-magic-numbers */
import flightPlan from "../wispFlight";
import { icosahedron } from "./polyhedra";
import { colourLight } from "./diorama";
import type { Diorama } from "./diorama";
import { halo } from "./fire";
import { blend, linear } from "./kit";
import type { Vec3 } from "./kit";
import { add, sub } from "./vec";
import { alive } from "./gear";
import type { Hold } from "./gear";
import dwarf from "./dwarf";
import ranger from "./ranger";
import warrior from "./warrior";
import wizard from "./wizard";

/*
 * The adventuring party, seen from behind: a warrior, a dwarf, a ranger and
 * a wizard, each in colours that read at a glance against any scene, and
 * dressed in enough detail (folded cloth, straps and buckles, pouches and
 * packs) to look like they've a long way still to go. Every scene has them,
 * making their way into it. Each holds a torch, has a weapon out, or
 * neither; by night at least one carries a light, and the wizard's light may
 * be a wisp that flies off to scout.
 */

/** The colours the wizard's wisp passes through, slowly, in turn. */
const HUES = ["#6aaaff", "#b47aff", "#5affa0", "#ffb850", "#ff6aaa"].map((hex) => linear(hex));

/**
 * The wizard's wisp: a white-hot spark in a glow of whatever colour it's
 * passing through, lighting what's round it in that colour, bobbing about
 * the wizard's hand and now and then off to scout.
 */
function wisp(d: Diorama, home: Vec3, { scouts, seed }: { scouts: readonly Vec3[]; seed: string }) {
  const { piece, tint } = d.tintedPiece(home);
  const orb = piece.part();
  orb.glow(icosahedron({ radius: 0.035, detail: 2 }), [1, 1, 1]);
  orb.sheen(icosahedron({ radius: 0.07, detail: 2 }), [1.6, 1.6, 1.6]);
  orb.sheen(halo(0.3, [1.2, 1.2, 1.2], 1.6), "own");
  orb.sheen(halo(1.1, [0.22, 0.22, 0.22]), "own", { at: [0, 0, -0.01] });
  const light = d.pointLight([0, 0, 0], HUES[0] ?? [1, 1, 1], {
    strength: 3,
    reach: 7,
    period: 2.9,
    piece: orb.body,
  });
  const flight = flightPlan(`${seed}:scouting`, (random) =>
    sub(scouts[Math.floor(random() * scouts.length)] ?? home, home),
  );
  d.onPose((seconds) => {
    const [x, y, z] = add(flight(seconds), [
      Math.sin(seconds * 0.7) * 0.09,
      0.25 + Math.sin(seconds * 1.13) * 0.09,
      Math.cos(seconds * 0.61) * 0.06,
    ]);
    orb.hinge.position.set(x, y, z);
    const along = seconds / 7;
    const step = Math.floor(along);
    const mix = (1 - Math.cos((along - step) * Math.PI)) / 2;
    const from = HUES[step % HUES.length] ?? [1, 1, 1];
    const to = HUES[(step + 1) % HUES.length] ?? [1, 1, 1];
    const colour = blend(from, to, mix);
    colourLight(light, colour);
    tint(colour);
  });
}

const MEMBERS = [warrior, dwarf, ranger, wizard];
/** How likely each is to carry a light, and to have a weapon out, by night. */
const ODDS = [
  { torch: 0.55, weapon: 0.3 },
  { torch: 0.25, weapon: 0.35 },
  { torch: 0.45, weapon: 0.3 },
  { torch: 0.6, weapon: 0.25 },
];

export interface Outing {
  /** Places the wizard's wisp may fly off to look at. */
  scouts: Vec3[];
  /** In daylight torches are mostly put away, and none need be lit. */
  daylight?: boolean;
  /** The seed of the scene, so the wisp's flight is repeatable. */
  seed: string;
}

/**
 * Sets the party down at four places, shuffled, each turned a little one way
 * or the other, and holding a light, a weapon, or nothing.
 */
export function party(
  d: Diorama,
  places: readonly [Vec3, Vec3, Vec3, Vec3],
  { scouts, daylight = false, seed }: Outing,
) {
  d.party = [...places];
  const spots = [...places];
  for (let index = spots.length - 1; index > 0; index--) {
    const swap = d.roll(index + 1);
    [spots[index], spots[swap]] = [spots[swap]!, spots[index]!];
  }
  const holds = ODDS.map(({ torch: lit, weapon }): Hold => {
    const roll = d.random();
    if (roll < lit * (daylight ? 0.15 : 1)) return "torch";
    return roll < lit + weapon ? "weapon" : "none";
  });
  if (!daylight && !holds.includes("torch")) holds[d.roll(holds.length)] = "torch";
  for (const [index, member] of MEMBERS.entries()) {
    const at = spots[index] ?? [0, 0, 0];
    const piece = d.piece(at);
    piece.body.rotation.y = d.between(-0.35, 0.35);
    alive(piece);
    const hold = holds[index] ?? "none";
    const hand = member(piece, hold);
    if (member === wizard && hand) {
      const turned = piece.body.rotation.y;
      const home: Vec3 = [
        at[0] + hand[0] * Math.cos(turned) + hand[2] * Math.sin(turned),
        at[1] + hand[1],
        at[2] - hand[0] * Math.sin(turned) + hand[2] * Math.cos(turned),
      ];
      wisp(d, home, { scouts, seed });
    }
  }
}
