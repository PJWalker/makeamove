/* eslint-disable @typescript-eslint/no-magic-numbers */
import { cutOut } from "../diorama/outline";
import { box } from "../diorama/solids";
import type { Diorama } from "../diorama/diorama";
import { blend, hsl, linear, shade } from "../diorama/kit";
import type { Vec3 } from "../diorama/kit";
import { party } from "../diorama/party";
import strays from "../diorama/strays";
import { arch, banner, sconce, window_ } from "./masonry";
import type { Light } from "./masonry";
import { along, BEND, beside, GAP, inTheWay, PARTY, ribs, stepAt, steps, walls } from "./stairway";
import type { Flight, Masonry, Sight } from "./stairway";

/*
 * Inside a castle: the party on a stairway, every part of which is drawn
 * afresh. How sharply it curves (dead straight to a tight spiral round a
 * newel), whether it climbs or descends and how steeply, how deep and high
 * its steps are and how wide it is; what its walls are built of; whether
 * windows light it, how many, what shape and what hour shows through them;
 * how many sconces and banners hang on its walls, and whether a vault spans
 * it; whether a runner climbs it; and where it leads: a door with light
 * round it, an open archway glowing with some light beyond, a portcullis,
 * or just the dark.
 */

/** Light from outside: moonlight, the pale light of day, or the glow of evening. */
const OUTSIDE = ["#9ab8ff", "#fff0d8", "#ffb070"].map((hex) => linear(hex));

/** Draws a flight of stairs. */
function flight(d: Diorama): Flight {
  // From dead straight to a spiral turning about 2.5 m from its middle.
  const curving = d.random() < 0.35 ? 0 : (d.random() < 0.5 ? -1 : 1) * d.between(0.03, 0.4);
  const tread = d.between(0.28, 0.55);
  const steep = d.between(0.35, 0.75);
  const width = d.between(2, 5.5);
  const down = d.random() < 0.4;
  return {
    curve: curving,
    width,
    tread,
    rise: tread * steep * (down ? -1 : 1),
    // Going down, the hindmost of the party stand at the head of the stair, so nothing behind them rises into the view.
    from: down ? PARTY - 1.5 * GAP + 0.3 : 0,
    length: d.between(22, 34),
    headroom: d.between(3.6, 7),
    ribs: d.random() < 0.6 ? d.between(2.5, 6) : undefined,
  };
}

/** Draws what the walls are built of: big dressed blocks to small bricks, smooth to rough rubble. */
function masonry(d: Diorama): Masonry {
  const course = d.between(0.22, 0.7);
  return {
    colour: hsl(d.random(), d.between(0, 0.35) ** 1.5, d.between(0.22, 0.5)),
    variety: d.between(0.04, 0.4),
    long: course * d.between(1.6, 3.2),
    course,
    rough: d.random() < 0.4 ? d.between(0.01, 0.06) : 0,
  };
}

/** Where the stairway leads, at its end: a door, an archway, a portcullis, or the dark. */
function destination(d: Diorama, stair: Flight, glow: Vec3) {
  const end = along(stair.curve, stair.length + 1.5);
  const floor = stepAt(stair, stair.length);
  const piece = d.piece(beside(end, 0, floor));
  piece.body.rotation.y = -end.heading;
  const width = stair.width * d.between(0.45, 0.8);
  const height = Math.min(stair.headroom - 0.3, width * d.between(1.3, 2.2));
  const shape = arch(width, height, d.random());
  // The wall it's set in, across the way.
  piece.solid(
    box({ width: stair.width + 2, height: stair.headroom + 3, depth: 0.6 }),
    shade(glow, -2.5),
    {
      at: [0, (stair.headroom + 3) / 2 - 0.5, -0.45],
    },
  );
  const kind = d.random();
  if (kind < 0.15) {
    piece.solid(cutOut(shape), linear("#050408"), {
      at: [0, 0, -0.1],
    });
    return beside(end, 0, floor + height / 2);
  }
  piece.glow(cutOut(shape), glow, { at: [0, 0, -0.1] });
  if (kind < 0.55) {
    // A door, light showing round its edges.
    piece.solid(cutOut(arch(width * 0.9, height * 0.94, 0.5)), linear("#5a3a24"), {
      at: [0, 0, 0.02],
    });
    for (const y of [0.25, 0.6])
      piece.solid(box({ width: width * 0.9, height: 0.08, depth: 0.05 }), linear("#2a2026"), {
        finish: "metal",
        at: [0, height * y, 0.06],
      });
  } else if (kind < 0.75) {
    // A portcullis, raised a little.
    const raised = d.between(0, 0.4) * height;
    for (let x = -width / 2 + 0.1; x < width / 2; x += 0.22)
      piece.solid(box({ width: 0.06, height: height - raised, depth: 0.06 }), linear("#2a2a30"), {
        finish: "metal",
        at: [x, raised + (height - raised) / 2, 0.06],
      });
  }
  d.pointLight([0, height * 0.6, 1.5], glow, {
    strength: 8,
    reach: 16,
    period: 6,
    piece,
  });
  return beside(end, 0, floor + height / 2);
}

/** Sconces, banners and windows along both walls, as many of each as this castle has. */
function furnish(
  d: Diorama,
  stair: Flight,
  { light, sight }: { light: Light | undefined; sight: Sight },
) {
  const house: [Vec3, Vec3] = [
    hsl(d.random(), d.between(0.4, 0.8), d.between(0.2, 0.4)),
    hsl(d.between(0.1, 0.16), 0.7, 0.6),
  ];
  const odds = {
    sconce: d.between(0.1, 0.6),
    banner: d.between(0, 0.4),
    window: light ? d.between(0.15, 0.6) : 0,
  };
  let lights = 0;
  for (let s = 1; s < stair.length - 1; s += d.between(2.2, 4)) {
    for (const side of [-1, 1] as const) {
      const station = along(stair.curve, s);
      const at = beside(station, side * (stair.width / 2 - 0.12), stepAt(stair, s));
      if (inTheWay(sight, s, at)) continue;
      const roll = d.random();
      const piece = d.piece(at);
      piece.body.rotation.y = -station.heading;
      if (roll < odds.window && light) {
        piece.hinge.position.y += Math.min(1.6, stair.headroom - light.height - 0.4);
        window_(piece, side, light);
      } else if (roll < odds.window + odds.sconce && lights < 6) {
        lights++;
        piece.hinge.position.y += 2.3;
        sconce(piece, side);
      } else if (roll < odds.window + odds.sconce + odds.banner) {
        piece.hinge.position.y += Math.min(stair.headroom - 0.6, 4.6);
        piece.body.rotation.y -= (side * Math.PI) / 2;
        banner(piece, house);
      }
    }
  }
}

export default function castle(d: Diorama, seed: string) {
  const stair = flight(d);
  const outside = blend(OUTSIDE[d.roll(3)]!, OUTSIDE[d.roll(3)]!, d.random());
  const light: Light | undefined =
    d.random() < 0.75
      ? {
          width: d.between(0.25, 1.6),
          height: d.between(1.4, 4),
          pointed: d.random(),
          outside,
        }
      : undefined;
  const air = shade(blend(outside, [0.1, 0.08, 0.12], 0.85), -1.4);
  d.light({
    haze: {
      colour: air,
      start: d.between(3, 6),
      density: d.between(0.035, 0.06),
      most: 0.92,
    },
    sun: {
      from: [d.random() < 0.5 ? -0.6 : 0.6, 0.8, -0.4],
      colour: scaleColour(outside, 0.6),
      strength: light ? 0.8 : 0.2,
    },
    ambience: {
      sky: blend(outside, [0.2, 0.2, 0.3], 0.6),
      ground: linear("#3a2a2a"),
      strength: d.between(0.45, 0.8),
    },
    rim: 0.8,
  });
  d.backdrop = air;
  const walling = masonry(d);
  const stones = [walling.colour, shade(walling.colour, 0.15)].map((colour) => shade(colour, 0.1));
  const spots = [0, 1, 2, 3].map((index): Vec3 => {
    const s = PARTY + (index - 1.5) * GAP;
    const across = (index % 2 === 0 ? -1 : 1) * stair.width * d.between(0.08, 0.2);
    return beside(along(stair.curve, s), across, stepAt(stair, s));
  });
  const xs = spots.map((at) => at[0]);
  const sight: Sight = {
    curved: Math.abs(stair.curve) > 0.02,
    near: Math.max(...spots.map((at) => at[2])),
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    spread: (Math.max(...xs) - Math.min(...xs)) / 2,
    feet: Math.max(...spots.map((at) => at[1])),
  };
  steps(d, stair, { stones, sight });
  if (d.random() < 0.5)
    runner(d, stair, {
      colour: hsl(d.random(), d.between(0.4, 0.8), d.between(0.15, 0.3)),
      sight,
    });
  walls(d, stair, { masonry: walling, sight });
  ribs(d, stair, { colour: shade(walling.colour, 0.1), sight });
  furnish(d, stair, { light, sight });
  const glow = hsl(d.random(), d.between(0.3, 0.9), 0.55);
  const door = destination(d, stair, blend(glow, outside, d.between(0, 0.5)));
  // The viewer looks along the stair: at where it leads if that's in line, or else as far up it as runs nearly straight.
  const ahead = BEND + Math.sqrt(3 / Math.max(Math.abs(stair.curve), 1e-3));
  d.feature =
    ahead >= stair.length ? door : beside(along(stair.curve, ahead), 0, stepAt(stair, ahead) + 1.2);
  // Going down, the viewer is over their heads looking down it; going up, low, looking level or up it.
  const drop = Math.abs(spots[3]![1] - spots[0]![1]);
  // Looking straight along the stair, just off its middle.
  d.aside = [0, 0.4];
  d.above = stair.rise < 0 ? [drop / 2 + 4, drop / 2 + 5.5] : [1.2 - drop / 2, 2.2 - drop / 2];
  strays(d, () => beside(along(stair.curve, 9 + d.random() * 4), 0, stepAt(stair, 11)));
  party(d, [spots[0]!, spots[1]!, spots[2]!, spots[3]!], {
    seed,
    scouts: Array.from({ length: 12 }, () => {
      const s = d.between(8, stair.length);
      return beside(along(stair.curve, s), d.between(-1, 1), stepAt(stair, s) + d.between(1.2, 3));
    }),
  });
}

/** A colour, brighter or dimmer by `by`. */
const scaleColour = (colour: Vec3, by: number): Vec3 => [
  colour[0] * by,
  colour[1] * by,
  colour[2] * by,
];

/** A carpet runner up the middle of the stair, folding over each step. */
function runner(d: Diorama, stair: Flight, { colour, sight }: { colour: Vec3; sight: Sight }) {
  for (let s = 0; s < stair.length; s += stair.tread * 8) {
    const origin = along(stair.curve, s);
    const piece = d.piece([origin.x, 0, origin.z], { ground: s < PARTY * 2 });
    for (let step = s; step < Math.min(s + stair.tread * 8, stair.length); step += stair.tread) {
      const station = along(stair.curve, step + stair.tread / 2);
      const at = beside(station, 0, stepAt(stair, step + 0.001) + 0.015);
      if (at[1] > sight.feet + 0.1 && inTheWay(sight, step, at)) continue;
      piece.solid(
        box({ width: stair.width * 0.34, height: 0.03, depth: stair.tread + 0.01 }),
        colour,
        {
          at: [at[0] - origin.x, at[1], at[2] - origin.z],
          turn: [0, -station.heading, 0],
        },
      );
    }
  }
}
