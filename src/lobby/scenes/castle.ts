/* eslint-disable @typescript-eslint/no-magic-numbers */
import { cutOut } from "../diorama/outline";
import { box } from "../diorama/solids";
import { distantSilhouette, flushingFlock } from "../diorama/beats";
import type { Diorama } from "../diorama/diorama";
import { dust } from "../diorama/air";
import { scale } from "../diorama/vec";
import { blend, hsl, linear, shade } from "../diorama/kit";
import type { Vec3 } from "../diorama/kit";
import { flame, TORCHLIGHT } from "../diorama/fire";
import { placePart } from "../diorama/meshPack";
import landmarks from "../diorama/meshes/sceneLandmarks.json";
import { party } from "../diorama/party";
import strays from "../diorama/strays";
import { MASONRY_COURSE } from "../diorama/textures";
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
  // Each step rises one brick course and runs two or three courses deep, so step edges fall on mortar lines.
  const tread = MASONRY_COURSE * (2 + d.roll(2));
  const width = d.between(3, 5.8);
  const down = d.random() < 0.4;
  return {
    curve: curving,
    width,
    tread,
    rise: MASONRY_COURSE * (down ? -1 : 1),
    // Going down, the hindmost of the party stand at the head of the stair, so nothing behind them rises into the view.
    from: down ? Math.ceil((PARTY - 1.5 * GAP + 0.1) / tread) * tread : 0,
    length: d.between(22, 34),
    headroom: d.between(5, 8.5),
    ribs: d.random() < 0.6 ? d.between(2.5, 6) : undefined,
  };
}

/** Draws the walls' stonework colour and how much their weathering varies. */
function masonry(d: Diorama): Masonry {
  return {
    colour: hsl(d.random(), d.between(0, 0.35) ** 1.5, d.between(0.22, 0.5)),
    variety: d.between(0.04, 0.4),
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
      finish: "masonry",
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
      finish: "bark",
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
    strength: 4.2,
    reach: 14,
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
    rim: 0.95,
  });
  d.backdrop = air;
  if (light && d.random() < 0.25) d.flashSun();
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
      colour: d.pick([linear("#6a1e24"), linear("#4c1c36"), linear("#1e3454"), linear("#78381e")]),
      sight,
    });
  walls(d, stair, { masonry: walling, sight });
  ribs(d, stair, { colour: shade(walling.colour, 0.1), sight });
  furnish(d, stair, { light, sight });
  const glow = hsl(d.between(0.06, 0.11), d.between(0.58, 0.8), d.between(0.26, 0.36));
  const door = destination(d, stair, blend(glow, outside, d.between(0, 0.35)));
  // The viewer looks along the stair: at where it leads if that's in line, or else as far up it as runs nearly straight.
  const ahead = BEND + Math.sqrt(3 / Math.max(Math.abs(stair.curve), 1e-3));
  const rawFeature =
    ahead >= stair.length ? door : beside(along(stair.curve, ahead), 0, stepAt(stair, ahead) + 1.6);
  // On descending stairs, keep the aim point near corridor eye-level so the party stays in the lower frame below top UI.
  d.feature =
    stair.rise < 0
      ? [rawFeature[0], Math.max(rawFeature[1], sight.feet + 4.2), rawFeature[2]]
      : rawFeature;
  // Going down, the viewer is over their heads looking down it; going up, low, looking level or up it.
  const drop = Math.abs(spots[3]![1] - spots[0]![1]);
  // Ornate wrought-iron gothic brazier flanking the stairway ahead.
  const brazierS = Math.min(stair.length - 4, 12.5);
  const brazierSide = d.random() < 0.5 ? -1 : 1;
  const brazierAt = beside(
    along(stair.curve, brazierS),
    brazierSide * (stair.width * 0.42),
    stepAt(stair, brazierS),
  );
  const brazier = d.piece(brazierAt);
  placePart(brazier, landmarks, "gothicBrazier");
  flame(brazier, [0, 1.78, 0], 1.15);
  d.pointLight([0, 2.1, 0], TORCHLIGHT, { strength: 5.4, reach: 11, period: 3.4, piece: brazier });

  // Dust turning in whatever light falls down the stair, and the light at its end streaming back along it.
  const dustHigh = Math.max(stepAt(stair, 0), stepAt(stair, 14)) + stair.headroom;
  const dustLow = Math.min(stepAt(stair, 0), stepAt(stair, 14));
  dust(d, {
    from: [-stair.width / 2, dustLow, -15],
    to: [stair.width / 2, dustHigh, 5],
    colour: scale(blend(outside, TORCHLIGHT, light ? 0.3 : 0.8), 1.1),
    count: 420,
    radius: 0.013,
  });
  d.lightAt = d.feature;
  d.beams = { strength: 0.6, within: true };
  // Keep the camera inside the vaulted stairway corridor with the party clearly below top UI.
  d.aside = [0, Math.min(0.42, stair.width * 0.14)];
  d.above = stair.rise < 0 ? [drop / 2 + 1.9, drop / 2 + 2.4] : [0.7 - drop / 2, 1.3 - drop / 2];
  d.third = stair.rise < 0 ? 0 : 0.16;
  d.pullback = stair.rise < 0 ? [4, 5] : [5.4, 6.8];
  d.low = stair.rise < 0 ? [0.4, 0.5] : [0.66, 0.74];
  strays(d, () => beside(along(stair.curve, 9 + d.random() * 4), 0, stepAt(stair, 11)));
  if (d.random() < 0.5) {
    const s = Math.min(stair.length - 3, 16);
    flushingFlock(d, {
      at: beside(along(stair.curve, s), 0, stepAt(stair, s) + stair.headroom * 0.75),
      kind: "bats",
      count: 5,
    });
  } else {
    const s = Math.min(stair.length - 2, 18);
    const st = along(stair.curve, s);
    const y = stepAt(stair, s);
    distantSilhouette(d, {
      from: beside(st, -stair.width * 0.42, y),
      to: beside(st, stair.width * 0.42, y),
      kind: "figure",
    });
  }
  const halfFloor = Math.max(0.45, stair.width / 2 - 0.55);
  party(d, [spots[0]!, spots[1]!, spots[2]!, spots[3]!], {
    seed,
    formations: ["column"],
    owl: false,
    clampX: (x) => Math.max(-halfFloor, Math.min(halfFloor, x)),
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

/** A woven carpet runner with gold trim borders up the middle of the stair, folding over each step. */
function runner(d: Diorama, stair: Flight, { colour, sight }: { colour: Vec3; sight: Sight }) {
  const runnerW = stair.width * 0.36;
  const trim = linear("#c89a3c");
  const darkBand = shade(colour, -0.35);
  for (let s = 0; s < stair.length; s += stair.tread * 8) {
    const origin = along(stair.curve, s);
    const piece = d.piece([origin.x, 0, origin.z], { ground: s < PARTY * 2 });
    let treadIndex = 0;
    for (
      let step = s;
      step < Math.min(s + stair.tread * 8, stair.length);
      step += stair.tread, treadIndex++
    ) {
      const station = along(stair.curve, step + stair.tread / 2);
      const at = beside(station, 0, stepAt(stair, step + 0.001) + 0.015);
      if (at[1] > sight.feet + 0.1 && inTheWay(sight, step, at)) continue;
      const localAt: Vec3 = [at[0] - origin.x, at[1], at[2] - origin.z];
      const turn: Vec3 = [0, -station.heading, 0];
      piece.solid(
        box({ width: runnerW, height: 0.03, depth: stair.tread + 0.01 }),
        treadIndex % 2 === 0 ? colour : blend(colour, darkBand, 0.35),
        { at: localAt, turn, finish: "velvet" },
      );
      // Woven gold trim strips along both edges of the runner.
      for (const edge of [-1, 1] as const) {
        const edgeAt = beside(
          station,
          edge * (runnerW * 0.43),
          stepAt(stair, step + 0.001) + 0.022,
        );
        piece.solid(
          box({ width: runnerW * 0.075, height: 0.024, depth: stair.tread + 0.012 }),
          trim,
          { at: [edgeAt[0] - origin.x, edgeAt[1], edgeAt[2] - origin.z], turn, finish: "velvet" },
        );
      }
    }
  }
}
