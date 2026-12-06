/* eslint-disable @typescript-eslint/no-magic-numbers */
import { icosahedron } from "../diorama/polyhedra";
import { box, cylinder, plane } from "../diorama/solids";
import type { Diorama } from "../diorama/diorama";
import { ground } from "../diorama/ground";
import { blend, linear, shade } from "../diorama/kit";
import type { Piece, Vec3 } from "../diorama/kit";
import { fbm, relief } from "../diorama/noise";
import { party } from "../diorama/party";
import { crystals, lumpy, rock } from "../diorama/props";
import strays from "../diorama/strays";
import { arch, scouting, strata, wing } from "./common";

/*
 * A deep cavern: the party picking their way along a ledge of black basalt
 * beside a river, either of molten lava under walls veined with fire, or of
 * dark water under walls veined with glowing crystal, with clusters of
 * hexagonal basalt columns, a fall pouring from high up, and embers or spray
 * rising off the river.
 */

const FAR = -50;

interface Fluid {
  /** The river's bright channels, its darker stretches, and the crust or ripples on it. */
  bright: string;
  dark: string;
  crust: string;
  /** What lights the cavern from below, and what rises off the river. */
  glow: string;
  rising: string;
  haze: string;
  ambience: [string, string];
  walls: string[];
}

const LAVA: Fluid = {
  bright: "#ffd050",
  dark: "#e04818",
  crust: "#2a1a18",
  glow: "#ff7a2a",
  rising: "#ffb040",
  haze: "#2a0e0a",
  ambience: ["#4a2a3a", "#ff6a2a"],
  walls: ["#3a2c2e", "#2c2224", "#4a3634", "#241c1e"],
};
const WATER: Fluid = {
  bright: "#5ad8e0",
  dark: "#0e3a52",
  crust: "#d8f0f8",
  glow: "#4ad8ff",
  rising: "#c8f0ff",
  haze: "#061826",
  ambience: ["#2a4a6a", "#1a4a5a"],
  walls: ["#2c3440", "#222a34", "#384250", "#1c2230"],
};

/** A cluster of hexagonal basalt columns, stepping up, their tops paler. */
function columns(piece: Piece, colour: Vec3) {
  const d = piece.diorama;
  const count = 5 + d.roll(6);
  for (let index = 0; index < count; index++) {
    const angle = (index / count) * Math.PI * 2 + d.random();
    const out = index === 0 ? 0 : d.between(0.4, 0.9);
    const tall = d.between(0.6, 3) * (index === 0 ? 1.3 : 1);
    const at: Vec3 = [Math.cos(angle) * out, tall / 2 - 0.4, Math.sin(angle) * out];
    piece.solid(
      cylinder({ radiusTop: 0.28, radiusBottom: 0.3, height: tall, radialSegments: 6 }),
      (point) =>
        point[1] > at[1] + tall / 2 - 0.02
          ? shade(colour, 0.6)
          : blend(shade(colour, -0.4), colour, Math.min(1, (point[1] + 0.4) / 2)),
      { at, turn: [0, d.between(0, 1), 0], faceted: true },
    );
  }
}

export default function cavern(d: Diorama, seed: string) {
  const fluid = d.random() < 0.6 ? LAVA : WATER;
  const lava = fluid === LAVA;
  d.light({
    haze: { colour: linear(fluid.haze), start: 4, density: 0.04, most: 0.92 },
    ambience: {
      sky: linear(fluid.ambience[0]),
      ground: linear(fluid.ambience[1]),
      strength: lava ? 0.9 : 0.6,
    },
    rim: 1,
  });
  d.backdrop = linear(fluid.haze);
  const side: -1 | 1 = d.random() < 0.5 ? -1 : 1;
  const walls = fluid.walls.map((hex) => linear(hex));
  // The ledge runs down one side; the river fills the rest, below it.
  const edge = (z: number) => side * (1.6 + Math.sin(z * 0.11 + 1) * 0.6);
  const path = (z: number) => edge(z) - side * 2.2;
  const lumps = d.roll(9999);
  const onLedge = (x: number, z: number) => (x - edge(z)) * side < 0;
  const height = (x: number, z: number) => {
    const across = (x - edge(z)) * side;
    const rough = relief([x, z], lumps, 0.4);
    if (across < 0) return rough + Math.max(0, -across - 4) * 0.4;
    return -1.4 + rough * 0.5 + Math.max(0, across - 10) * 0.5;
  };
  ground(d, {
    height,
    width: 50,
    far: FAR - 4,
    colour: (at) => {
      if (!onLedge(at[0], at[2])) return shade(walls[3] ?? walls[0]!, -0.5);
      return shade(
        walls[Math.floor(fbm(at[0] * 0.3, at[2] * 0.3, lumps + 1) * 3)] ?? walls[0]!,
        -0.1,
      );
    },
  });
  // The river itself, glowing or dark, flowing towards the viewer in channels.
  const river = d.piece([0, 0, 0], { ground: true });
  const surface = plane({ width: 40, height: 70, widthSegments: 60, heightSegments: 100 });
  surface.rotateX(-Math.PI / 2);
  surface.translate(side * 20, -1.05, -26);
  const bright = linear(fluid.bright);
  const dark = linear(fluid.dark);
  river.glow(surface, (at) => {
    const flow = fbm(at[0] * 0.35 + Math.sin(at[2] * 0.2) * 0.6, at[2] * 0.08, lumps + 2);
    return blend(dark, bright, Math.min(1, Math.max(0, (flow - 0.42) * 3.2)) ** 1.3);
  });
  // Crust or ripples drifting down the river.
  const crust = linear(fluid.crust);
  for (let index = 0; index < 26; index++) {
    const from = d.between(FAR, 2);
    const x = edge(from) + side * d.between(0.8, 9);
    const plate = d.piece([x, -1.02, from], { ground: true });
    const size = d.between(0.3, 1.3);
    if (lava)
      plate.solid(
        lumpy(icosahedron({ radius: size, detail: 3 }), 0.3, { seed: d.roll(999), scale: 2 }),
        crust,
        { size: [1, 0.12, 0.8] },
      );
    else plate.glow(box({ width: size * 1.6, height: 0.01, depth: 0.05 }), blend(crust, dark, 0.4));
    const speed = d.between(0.25, 0.5);
    d.onPose((seconds) => {
      plate.hinge.position.z = ((from - FAR + seconds * speed) % (2 - FAR)) + FAR;
    });
  }
  const glow = linear(fluid.glow);
  for (let index = 0; index < 4; index++) {
    const z = 2 - index * 9 - d.between(0, 3);
    d.pointLight([edge(z) + side * d.between(1.5, 4), -0.4, z], glow, {
      strength: lava ? 9 : 4,
      reach: 14,
      period: d.between(4, 7),
    });
  }
  // The cavern: vast arches, and walls to either side.
  const banded = strata(walls, d.between(0.7, 1.4), d.between(-0.1, 0.1));
  for (let z = -6; z > FAR; z -= d.between(9, 13)) {
    const piece = d.piece([side * 2, 0, z]);
    arch(piece, banded, {
      opening: d.between(9, 12),
      height: d.between(11, 15),
      reach: 16,
      thick: 1.4,
      rough: 0.8,
      hanging: 6,
    });
  }
  for (let z = -2; z > FAR; z -= d.between(4, 7)) {
    const ledgeSide = d.piece([path(z) - side * d.between(2.6, 4), 0, z]);
    wing(ledgeSide, banded, { side: side === 1 ? -1 : 1, height: d.between(4, 9), thick: 1 });
    const far = d.piece([edge(z) + side * d.between(11, 14), -1.2, z]);
    wing(far, banded, { side, height: d.between(6, 12), thick: 1 });
  }
  // Cracks in the ledge glowing with what runs beneath.
  for (let index = 0; index < 14; index++) {
    const z = d.between(-30, -2);
    const x = path(z) + d.between(-2, 1.6) * side;
    const crack = d.piece([x, height(x, z) + 0.02, z]);
    let at: Vec3 = [0, 0, 0];
    for (let link = 0; link < 3 + d.roll(3); link++) {
      const long = d.between(0.3, 0.8);
      const turn = d.between(-1.4, 1.4);
      crack.glow(box({ width: 0.05, height: 0.01, depth: long }), shade(glow, 0.3), {
        at: [at[0] + (Math.sin(turn) * long) / 2, 0, at[2] - (Math.cos(turn) * long) / 2],
        turn: [0, -turn, 0],
      });
      at = [at[0] + Math.sin(turn) * long, 0, at[2] - Math.cos(turn) * long];
    }
  }
  // A fall pouring from high on the far side into the river.
  const fallZ = d.between(-34, -26);
  const fall = d.piece([edge(fallZ) + side * d.between(6, 9), -1.2, fallZ]);
  d.feature = [fall.hinge.position.x, 5, fallZ];
  for (let sheet = 0; sheet < 3; sheet++) {
    const wide = d.between(0.6, 1.2);
    fall.glow(
      cylinder({
        radiusTop: wide,
        radiusBottom: wide * 1.3,
        height: 14,
        radialSegments: 8,
        heightSegments: 28,
        openEnded: true,
      }),
      (at) => blend(bright, dark, (Math.sin(at[1] * 2.3 + sheet) * 0.5 + 0.5) * 0.6),
      { at: [(sheet - 1) * 0.9, 7, -sheet * 0.3], size: [1, 1, 0.4] },
    );
  }
  rock(fall, {
    at: [0, 13.8, -0.4],
    size: 2.4,
    colour: shade(walls[1] ?? walls[0]!, -0.3),
    tall: 0.5,
  });
  for (let splash = 0; splash < 6; splash++) {
    fall.glow(
      icosahedron({ radius: d.between(0.25, 0.6), detail: 3 }),
      blend(bright, [1, 1, 1], 0.3),
      {
        at: [d.between(-1, 1), 0.2, d.between(-0.4, 0.6)],
        size: [1, 0.6, 1],
      },
    );
  }
  d.pointLight([0, 1.5, 1], glow, { strength: lava ? 8 : 4, reach: 12, period: 3, piece: fall });
  // Basalt columns stepping up along the ledge's edge and across the river.
  const basalt = shade(walls[1] ?? walls[0]!, -0.2);
  for (let index = 0; index < 9; index++) {
    const z = d.between(FAR * 0.7, 0);
    const x =
      index % 3 === 0 ? edge(z) + side * d.between(2, 8) : edge(z) - side * d.between(0.2, 0.8);
    const piece = d.piece([x, onLedge(x, z) ? height(x, z) : -1.1, z]);
    columns(piece, basalt);
  }
  for (let index = 0; index < 10; index++) {
    const z = d.between(FAR * 0.6, -1);
    const x = path(z) - side * d.between(1.4, 3);
    const piece = d.piece([x, height(x, z), z]);
    if (!lava && d.random() < 0.4)
      crystals(piece, [0, 0, 0], { colour: linear("#5ae0ff"), size: d.between(0.6, 1.2) });
    else rock(piece, { size: d.between(0.3, 0.8), colour: walls[0] ?? walls[1]!, top: walls[2] });
  }
  // Embers, or spray, rising off the river.
  const rising = linear(fluid.rising);
  for (let index = 0; index < 40; index++) {
    const z = d.between(-26, 2);
    const speck = d.piece([edge(z) + side * d.between(0.5, 8), -1, z]);
    const mote = speck.part();
    mote.glow(icosahedron({ radius: d.between(0.02, 0.05), detail: 0 }), rising);
    const [speed, drift, phase] = [d.between(0.4, 1), d.between(-0.4, 0.4), d.between(0, 20)];
    d.onPose((seconds) => {
      const t = ((seconds * speed + phase) % 6) / 6;
      mote.hinge.position.set(drift * t * 4 + Math.sin(seconds + phase) * 0.2, t * 7, 0);
      mote.hinge.scale = 1 - t;
    });
  }
  const spot = (z: number, across: number): Vec3 => {
    const at = z + d.between(-0.5, 0.5);
    const x = path(at) + across;
    return [x, height(x, at), at];
  };
  strays(d, () => spot(-10 - d.random() * 5, d.between(-1, 1)));
  // Seen from off to one side, what lies ahead on the opposite third.
  d.aside = [0.2, 1.5];
  d.third = 0.33;
  party(d, [spot(-0.6, -0.6), spot(-2.4, 0.6), spot(-4.6, -0.4), spot(-6.8, 0.5)], {
    seed,
    scouts: scouting(d, (z) => edge(z) + side * 4, { wide: 4, low: 0.5, high: 5 }),
  });
}
