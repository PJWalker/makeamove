/* eslint-disable @typescript-eslint/no-magic-numbers */
import { BoxGeometry, ShapeGeometry } from "three/webgpu";
import type { Diorama } from "../diorama/diorama";
import { linear, shade } from "../diorama/kit";
import type { Vec3 } from "../diorama/kit";
import { party } from "../diorama/party";
import strays from "../diorama/strays";
import { scouting } from "./common";
import {
  banner,
  bay,
  HOUSES,
  lancet,
  RISE,
  sconce,
  stair,
  STONES,
  TREAD,
  wall,
  window_,
} from "./masonry";

/*
 * Inside a castle: the party climbing a grand stair, a red runner up its
 * middle, between walls of dressed stone, under pointed vault ribs, past
 * iron sconces, hanging banners and tall lancet windows full of moonlight.
 */

const FAR = -40;
/** How high the stair has climbed at a depth. */
const stairAt = (z: number) => Math.max(0, Math.floor(-z / TREAD)) * RISE;
export default function castle(d: Diorama, seed: string) {
  const moon = linear("#9ab8ff");
  d.light({
    haze: { colour: linear("#141626"), start: 4, density: 0.045, most: 0.9 },
    sun: {
      from: [d.random() < 0.5 ? -0.6 : 0.6, 0.8, -0.4],
      colour: linear("#6a80c0"),
      strength: 0.8,
    },
    ambience: { sky: linear("#4a5488"), ground: linear("#3a2a2a"), strength: 0.75 },
    rim: 0.8,
  });
  d.backdrop = linear("#141626");
  const stones = d.pick(STONES).map((hex) => linear(hex));
  const runner = linear(d.pick(["#9a1e26", "#1e3a7a", "#5a1e5a"]));
  const half = d.between(4, 5);
  stair(d, half * 2, { stones, runner, stepAt: stairAt, far: FAR });
  for (const side of [-1, 1] as const) wall(d, side, { x: side * half, from: 4, to: FAR, stones });
  // A ceiling of shadow over everything.
  d.piece([0, 13, -16], { ground: true }).solid(
    new BoxGeometry(half * 2 + 2, 0.4, 60),
    shade(stones[3] ?? stones[0]!, -1.5),
  );
  const houses = HOUSES.map(([field, charge]): [Vec3, Vec3] => [linear(field), linear(charge)]);
  const house = d.pick(houses);
  let lights = 0;
  for (let index = 0, z = -2; z > FAR; z -= 5, index++) {
    bay(d, z, { half, stone: shade(stones[1] ?? stones[0]!, 0.1), stepAt: stairAt });
    for (const side of [-1, 1] as const) {
      const between = z - 2.5;
      const base = stairAt(between);
      const piece = d.piece([side * (half - 0.05), base, between]);
      const slot = (index + (side === 1 ? 1 : 0)) % 3;
      if (slot === 0 && lights < 5) {
        lights++;
        piece.hinge.position.y += 2.6;
        sconce(piece, side);
      } else if (slot === 1) {
        piece.hinge.position.y += 5.2;
        piece.body.rotation.y = (-side * Math.PI) / 2;
        piece.hinge.position.x -= side * 0.15;
        banner(piece, d.random() < 0.7 ? house : d.pick(houses));
      } else {
        piece.hinge.position.y += 1.8;
        piece.hinge.position.x -= side * 0.15;
        window_(piece, side, moon);
      }
    }
  }
  // A great door at the stair's head, light showing round it.
  const head = FAR + 4;
  const top = d.piece([0, stairAt(head), head]);
  d.feature = [0, stairAt(head) + 3, head];
  top.glow(new ShapeGeometry(lancet(3.4, 6.2)), linear("#ffc070"), { at: [0, 0, -0.1] });
  top.solid(new ShapeGeometry(lancet(3, 5.8)), linear("#5a3a24"), {});
  top.solid(new BoxGeometry(0.06, 5.6, 0.06), linear("#2a2026"), { at: [0, 2.8, 0.02] });
  d.pointLight([0, 3, 1.5], linear("#ffb060"), { strength: 6, reach: 14, period: 6, piece: top });
  const spot = (z: number, across: number): Vec3 => [across, stairAt(z), z];
  strays(d, () => spot(-9 - d.random() * 5, d.between(-2.5, 2.5)));
  party(d, [spot(-0.9, -1), spot(-2.6, 1), spot(-4.6, -0.6), spot(-6.6, 0.8)], {
    seed,
    scouts: scouting(d, () => 0, { wide: half - 1, low: 2, high: 6 }).map(([x, y, z]): Vec3 => [
      x,
      y + stairAt(z),
      z,
    ]),
  });
}
