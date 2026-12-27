/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { Diorama } from "../diorama/diorama";
import { linear, shade } from "../diorama/kit";
import type { Vec3 } from "../diorama/kit";
import { Solid } from "../diorama/solid";
import { along, beside, inTheWay, stepAt } from "./stairway";
import type { Flight, Sight } from "./stairway";

/*
 * The carpet up the middle of a castle's stair: one long cloth, lying on each
 * tread and falling down each riser, folded softly where they meet.
 */

/** How far the cloth stands off the stone, which is worn a little uneven, and how softly it folds. */
const THICK = 0.03;
const FOLD = 0.035;
/** Each step runs this far under the next. */
const OVERLAP = 0.01;
/** How far behind the start of the stair it reaches, past the viewer. */
const BEHIND = 8;

/** A line running the length of the cloth: how far right of the middle, and how far off the stone. */
type Thread = readonly [out: number, off: number];

/** Where a cloth `off` the stone lies as it crosses the edge between two steps: along the path, and how high. */
function fold(stair: Flight, edge: number, off: number): [number, number][] {
  const [before, after] = [stepAt(stair, edge - 0.001) + off, stepAt(stair, edge + 0.001) + off];
  const way = Math.sign(after - before);
  // It hangs on the riser's open side: nearer the viewer going up, and beyond the edge going down.
  const face = way < 0 ? edge + OVERLAP + off : edge - way * off;
  const corner = (height: number, [s0, y0]: [number, number], [s1, y1]: [number, number]) =>
    [
      [s0, y0],
      [(s0 + 2 * face + s1) / 4, (y0 + 2 * height + y1) / 4],
      [s1, y1],
    ] satisfies [number, number][];
  return [
    ...corner(before, [face - FOLD, before], [face, before + way * FOLD]),
    ...corner(after, [face, after - way * FOLD], [face + FOLD, after]),
  ];
}

/** The strip of cloth between two threads, over the steps' `edges`. */
function strip(stair: Flight, edges: readonly number[], [left, right]: readonly [Thread, Thread]) {
  const positions: number[] = [];
  for (const [out, off] of [left, right])
    for (const edge of edges)
      for (const [s, height] of fold(stair, edge, off))
        positions.push(...beside(along(stair.curve, s), out, height));
  const long = positions.length / 6;
  const indices: number[] = [];
  for (let at = 0; at < long - 1; at++) {
    const across = at + long;
    indices.push(at, across, at + 1, at + 1, across, across + 1);
  }
  return new Solid(positions, { indices }).computeNormals();
}

/** Lays a velvet carpet with gold trim up the middle of the stair. */
export default function runner(
  d: Diorama,
  stair: Flight,
  { colour, sight }: { colour: Vec3; sight: Sight },
) {
  const half = stair.width * 0.18;
  const border = shade(colour, -0.35);
  const trim = linear("#c89a3c");
  const threads: Thread[] = [
    [-half, -THICK],
    [-half, THICK],
    [-half * 0.935, THICK],
    [-half * 0.785, THICK],
    [half * 0.785, THICK],
    [half * 0.935, THICK],
    [half, THICK],
    [half, -THICK],
  ];
  const colours = [border, border, trim, colour, trim, border, border];
  const lay = (edges: readonly number[]) => {
    if (edges.length < 2) return;
    const piece = d.piece([0, 0, 0], { ground: true });
    for (const [index, tint] of colours.entries())
      piece.solid(strip(stair, edges, [threads[index]!, threads[index + 1]!]), tint, {
        finish: "velvet",
      });
  };
  // Where the stair is cut away for the view, so is the carpet.
  let edges: number[] = [];
  for (let step = -Math.ceil(BEHIND / stair.tread); step * stair.tread < stair.length; step++) {
    const edge = step * stair.tread;
    const top = stepAt(stair, edge + 0.001);
    const middle = beside(along(stair.curve, edge + stair.tread / 2), 0, top);
    if (top > sight.feet + 0.1 && inTheWay(sight, edge, middle)) {
      lay(edges);
      edges = [];
    } else edges.push(edge);
  }
  lay(edges);
}
