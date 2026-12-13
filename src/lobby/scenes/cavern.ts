/* eslint-disable @typescript-eslint/no-magic-numbers */
import { icosahedron } from "../diorama/polyhedra";
import { box, cylinder, plane } from "../diorama/solids";
import { fallingDebris, flushingFlock } from "../diorama/beats";
import type { Diorama } from "../diorama/diorama";
import { ground } from "../diorama/ground";
import { blend, linear, shade } from "../diorama/kit";
import type { Finish, Piece, Vec3 } from "../diorama/kit";
import { rockStacks } from "../diorama/landmarks";
import { placePart } from "../diorama/meshPack";
import landmarks from "../diorama/meshes/sceneLandmarks.json";
import { fbm, relief } from "../diorama/noise";
import { party } from "../diorama/party";
import { crystals, lumpy, rock } from "../diorama/props";
import strays from "../diorama/strays";
import { tunnel } from "./caveTunnel";
import type { TunnelSculpt } from "./caveTunnel";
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
  ambience: ["#683e4e", "#ff6a2a"],
  walls: ["#3a2c2e", "#2c2224", "#4a3634", "#241c1e"],
};
const WATER: Fluid = {
  bright: "#5ad8e0",
  dark: "#0e3a52",
  crust: "#d8f0f8",
  glow: "#4ad8ff",
  rising: "#c8f0ff",
  haze: "#061826",
  ambience: ["#365878", "#1a4a5a"],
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
      { at, turn: [0, d.between(0, 1), 0], faceted: true, finish: "basalt" },
    );
  }
}

/** Glowing embers or mist spray rising off the cavern's river. */
function risingMotes(
  d: Diorama,
  { edge, side, colour }: { edge: (z: number) => number; side: -1 | 1; colour: Vec3 },
) {
  for (let index = 0; index < 40; index++) {
    const z = d.between(-26, 2);
    const mote = d.piece([edge(z) + side * d.between(0.5, 8), -1, z]).part();
    mote.glow(icosahedron({ radius: d.between(0.02, 0.05), detail: 0 }), colour);
    const [speed, drift, phase] = [d.between(0.4, 1), d.between(-0.4, 0.4), d.between(0, 20)];
    d.onPose((seconds) => {
      const t = ((seconds * speed + phase) % 6) / 6;
      mote.hinge.position.set(drift * t * 4 + Math.sin(seconds + phase) * 0.2, t * 7, 0);
      mote.hinge.scale.set(1 - t, 1 - t, 1 - t);
    });
  }
}

interface RiverSpec {
  edge: (z: number) => number;
  side: -1 | 1;
  bright: Vec3;
  dark: Vec3;
  lava: boolean;
}

/** A fall of lava or water pouring from high on the far cliff into the river. */
function riverFall(
  d: Diorama,
  {
    edge,
    side,
    bright,
    dark,
    glow,
    walls,
    lava,
  }: RiverSpec & { glow: Vec3; walls: readonly Vec3[] },
) {
  const fallZ = d.between(-34, -26);
  const fallX = edge(fallZ) + side * d.between(8.5, 11.5);
  const fall = d.piece([fallX, -1.2, fallZ]);
  d.feature = [fall.hinge.position.x, 3.2, fallZ];
  // Sculpted organic cascading streams broken by protruding basalt rock chutes.
  const cascade = d.flowingPiece(
    [fallX, -1.2, fallZ],
    {
      speed: lava ? 1.6 : 2.8,
      scale: lava ? 0.65 : 1.1,
      shimmer: lava ? 0.65 : 0.55,
      glint: bright,
      emissive: lava ? 0.9 : 0.35,
    },
    { ground: false },
  );
  for (let sheet = 0; sheet < 3; sheet++) {
    const wide = d.between(0.42, 0.78);
    const chuteSeed = d.roll(999);
    const stream = lumpy(
      cylinder({
        radiusTop: wide * 0.65,
        radiusBottom: wide * 1.45,
        height: 11.4,
        radialSegments: 12,
        heightSegments: 22,
        openEnded: true,
      }),
      0.24,
      { seed: chuteSeed, scale: 0.75 },
    ).moved(([x, y, z]) => {
      const drop = Math.max(0, 1 - (y + 5.7) / 11.4);
      return [x + Math.sin(y * 0.55 + sheet * 1.7) * 0.42, y, z + drop * drop * 1.45];
    });
    cascade.glow(
      stream,
      (at) => {
        const edgeCool = Math.min(1, Math.abs(at[0]) / Math.max(0.3, wide * 1.1));
        const core = blend(bright, dark, 0.25 + edgeCool * 0.62);
        return blend(core, shade(dark, -0.6), Math.max(0, edgeCool - 0.55) * 1.2);
      },
      { at: [(sheet - 1) * 0.95, 5.7, -sheet * 0.35], size: [1, 1, 0.58] },
    );
  }
  // Sculpted rock lip & mid-fall crags splitting the cascade naturally.
  const chuteRock = shade(walls[1] ?? walls[0]!, -0.28);
  const chuteFinish: Finish = lava ? "basalt" : "stone";
  for (const [rx, ry, rz, sz, tall] of [
    [0, 11.2, -0.5, 2.6, 0.65],
    [-1.4, 7.6, -0.1, 1.1, 0.9],
    [1.3, 5.2, 0.2, 0.95, 0.9],
    [-0.2, 3.1, 0.4, 0.75, 0.9],
  ] as const) {
    rock(fall, {
      at: [rx, ry, rz],
      size: sz,
      colour: chuteRock,
      tall,
      finish: chuteFinish,
      faceted: true,
    });
  }
  for (let splash = 0; splash < 6; splash++) {
    const blob = lumpy(icosahedron({ radius: d.between(0.22, 0.52), detail: 1 }), 0.28, {
      seed: d.roll(999),
      scale: 3,
    });
    fall.glow(blob, blend(dark, bright, d.between(0.45, 0.85)), {
      at: [d.between(-1.2, 1.2), 0.18, d.between(0.4, 1.6)],
      size: [1.2, 0.45, 1.1],
    });
  }
  d.pointLight([0, 2.2, 1.4], glow, {
    strength: lava ? 7.2 : 4,
    reach: 14,
    period: 3,
    piece: fall,
  });
}

/** Builds the cavern's tunnel shell, arches, and wall buttresses. */
function cavernWalls(
  d: Diorama,
  {
    walls,
    side,
    path,
    edge,
    lava,
    wallFinish,
    dripFinish,
  }: {
    walls: readonly Vec3[];
    side: -1 | 1;
    path: (z: number) => number;
    edge: (z: number) => number;
    lava: boolean;
    wallFinish: Finish;
    dripFinish: Finish;
  },
) {
  const banded = strata(walls, d.between(0.7, 1.4), {
    tilt: d.between(-0.1, 0.1),
    seed: d.roll(999),
    sharp: wallFinish === "shale",
  });
  let sculpt: TunnelSculpt = "organic";
  if (lava) sculpt = "craggy";
  else if (wallFinish === "limestone") sculpt = "scalloped";
  tunnel(d, banded, {
    path: () => side * 2,
    near: 16,
    far: FAR - 4,
    width: 13.5,
    height: 14.5,
    floor: -2.2,
    rough: 1.5,
    profile: lava ? d.pick(["canyon", "dome"]) : d.pick(["grotto", "dome", "terraced"]),
    sculpt,
    finish: wallFinish,
    faceted: lava,
  });
  for (let z = -8; z > FAR; z -= d.between(11, 15)) {
    arch(d.piece([side * 2, 0, z]), banded, {
      opening: d.between(9.5, 12),
      height: d.between(11, 14.5),
      reach: 16,
      thick: 2.6,
      rough: 0.8,
      hanging: 6,
      shape: lava ? d.pick(["fissure", "vault"]) : d.pick(["vault", "lintel"]),
      skew: d.between(-1.1, 1.1),
      finish: wallFinish,
      dripFinish,
    });
  }
  for (let z = -3; z > FAR; z -= d.between(5.5, 8.5)) {
    const opp = side === 1 ? -1 : 1;
    const base = { overhang: d.random() < 0.45, finish: wallFinish };
    wing(d.piece([path(z) - side * d.between(2.6, 4), 0, z]), banded, {
      ...base,
      side: opp,
      height: d.between(4, 9),
      thick: 2,
    });
    wing(d.piece([edge(z) + side * d.between(11, 14), -1.2, z]), banded, {
      ...base,
      side,
      height: d.between(6, 12),
      thick: 2.2,
    });
  }
}

/** Cracked volcanic magma-crust rafts or water ripples drifting down the cavern's river. */
function driftRafts(
  d: Diorama,
  { edge, side, fluid, bright, dark, lava }: RiverSpec & { fluid: Fluid },
) {
  const crust = linear(fluid.crust);
  for (let index = 0; index < (lava ? 14 : 22); index++) {
    const from = d.between(FAR, 2);
    const x = edge(from) + side * d.between(1, 9);
    const plate = d.piece([x, -1.03, from], { ground: true }).moving();
    const size = d.between(0.45, 1.35);
    if (lava) {
      const raft = lumpy(icosahedron({ radius: size, detail: 1 }), 0.42, {
        seed: d.roll(999),
        scale: 2.6,
      });
      const glowAt = (at: Vec3) => {
        const rim = Math.min(1, Math.hypot(at[0], at[2]) / Math.max(0.25, size));
        return blend(crust, linear("#7a2210"), Math.max(0, rim - 0.58) * 1.4);
      };
      plate.solid(raft, glowAt, {
        size: [d.between(0.85, 1.35), d.between(0.14, 0.24), d.between(0.65, 1.2)],
        turn: [0, d.between(0, Math.PI * 2), 0],
        faceted: true,
        finish: "basalt",
      });
      plate.glow(
        box({ width: size * 1.25, height: 0.02, depth: 0.06 }),
        blend(dark, bright, 0.55),
        {
          at: [0, 0.04, 0],
          turn: [0, d.between(0, Math.PI), 0],
        },
      );
    } else {
      plate.glow(box({ width: size * 1.6, height: 0.01, depth: 0.05 }), blend(crust, dark, 0.4));
    }
    const speed = d.between(0.22, 0.46);
    d.onPose((seconds) => {
      plate.hinge.position.z = ((from - FAR + seconds * speed) % (2 - FAR)) + FAR;
    });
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
  // The ledge runs down one side with jagged rocky coves and headlands; the river fills the rest below it.
  const lumps = d.roll(9999);
  const edge = (z: number) =>
    side * (1.6 + Math.sin(z * 0.11 + 1) * 0.65 + (fbm(z * 0.16, 1.9, lumps + 7) - 0.5) * 1.9);
  const path = (z: number) => edge(z) - side * 2.2;
  const onLedge = (x: number, z: number) => (x - edge(z)) * side < 0;
  const height = (x: number, z: number) => {
    const across = (x - edge(z)) * side;
    const rough = relief([x, z], lumps, 0.78);
    if (across < -0.4) return rough + Math.max(0, -across - 3.6) * 0.44;
    if (across < 0.9) {
      // Terraced rocky shoreline stepping down into the river.
      const t = (across + 0.4) / 1.3;
      const step = t * t * (3 - 2 * t);
      return rough * (1 - step * 0.5) - step * 1.35;
    }
    return -1.4 + rough * 0.45 + Math.max(0, across - 10) * 0.52;
  };
  const wallFinish: Finish = lava ? "basalt" : d.pick(["limestone", "shale", "stone"]);
  const dripFinish: Finish = lava ? "basalt" : "limestone";
  ground(d, {
    height,
    width: 50,
    far: FAR - 4,
    finish: wallFinish,
    colour: (at) => {
      const across = (at[0] - edge(at[2])) * side;
      const base = shade(
        walls[Math.floor(fbm(at[0] * 0.3, at[2] * 0.3, lumps + 1) * 3)] ?? walls[0]!,
        -0.1,
      );
      if (across > 0.6) return shade(walls[3] ?? walls[0]!, -0.5);
      // Scorched/glowing shore rim beside lava, or dark wet stone beside water.
      if (across > -0.6) return lava ? blend(base, linear("#7a2a14"), 0.45) : shade(base, -0.45);
      return base;
    },
  });
  // The river itself, glowing or dark, flowing towards the viewer with a bright rim where it laps the shore.
  const bright = linear(fluid.bright);
  const dark = linear(fluid.dark);
  const shoreFoam = lava ? linear("#ff9a30") : linear("#c8f0ff");
  const river = d.flowingPiece([0, 0, 0], {
    speed: lava ? 0.42 : 0.95,
    scale: lava ? 0.55 : 0.85,
    shimmer: lava ? 0.7 : 0.52,
    glint: bright,
    emissive: lava ? 1 : 0.25,
  });
  const surface = plane({ width: 40, height: 70, widthSegments: 36, heightSegments: 60 });
  surface.rotateX(-Math.PI / 2);
  surface.translate(side * 20, -1.05, -26);
  river.glow(surface, (at) => {
    const flow = fbm(at[0] * 0.35 + Math.sin(at[2] * 0.2) * 0.6, at[2] * 0.08, lumps + 2);
    const fromShore = Math.abs(at[0] - edge(at[2]));
    const lap = Math.max(0, 1 - fromShore / 1.35) * (0.4 + flow * 0.8);
    const body = blend(dark, bright, Math.min(1, Math.max(0, (flow - 0.42) * 3.2)) ** 1.3);
    return blend(body, shoreFoam, Math.min(0.85, lap * 0.75));
  });
  // Rocky shoreline shelves & jagged volcanic rim boulders breaking up the ledge edge.
  for (let z = 3; z > -36; z -= d.between(1.2, 2.2)) {
    const sx = edge(z) + side * d.between(-0.45, 0.55);
    const sy = onLedge(sx, z) ? height(sx, z) - 0.15 : -1.05;
    rock(d.piece([sx, sy, z]), {
      size: d.between(0.38, 0.92),
      colour: shade(walls[1] ?? walls[0]!, -0.25),
      top: lava ? linear("#5a2820") : walls[2],
      tall: d.between(0.35, 0.78),
      finish: wallFinish,
      faceted: lava,
    });
  }
  driftRafts(d, { edge, side, fluid, bright, dark, lava });
  const glow = linear(fluid.glow);
  for (let index = 0; index < 4; index++) {
    const z = 2 - index * 9 - d.between(0, 3);
    d.pointLight([edge(z) + side * d.between(1.5, 4), -0.4, z], glow, {
      strength: lava ? 8.5 : 4,
      reach: 15,
      period: d.between(4, 7),
    });
  }
  // Soft bounce light high in the cavern vault so upper ceiling corners show sculptural rock rather than flat black.
  d.pointLight([side * 2, 10.2, -11], lava ? linear("#a8482c") : linear("#48789c"), {
    strength: lava ? 5.2 : 3.6,
    reach: 26,
    period: 7.5,
    kind: "steady",
  });
  cavernWalls(d, { walls, side, path, edge, lava, wallFinish, dripFinish });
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
  riverFall(d, { edge, side, bright, dark, glow, walls, lava });
  // Basalt columns across the river, and on the ledge's edge well ahead, where they hide no one.
  const basalt = shade(walls[1] ?? walls[0]!, -0.2);
  for (let index = 0; index < 9; index++) {
    const across = index % 3 === 0;
    const z = d.between(FAR * 0.7, across ? 0 : -11);
    const x = across ? edge(z) + side * d.between(2, 8) : edge(z) - side * d.between(0.2, 0.8);
    const piece = d.piece([x, onLedge(x, z) ? height(x, z) : -1.1, z]);
    columns(piece, basalt);
  }
  for (let index = 0; index < 10; index++) {
    const z = d.between(FAR * 0.6, -1);
    const x = path(z) - side * d.between(1.4, 3);
    const piece = d.piece([x, height(x, z), z]);
    if (!lava && d.random() < 0.4)
      crystals(piece, [0, 0, 0], { colour: linear("#5ae0ff"), size: d.between(0.6, 1.2) });
    else
      rock(piece, {
        size: d.between(0.3, 0.8),
        colour: walls[0] ?? walls[1]!,
        top: walls[2],
        finish: wallFinish,
        faceted: lava,
      });
  }
  risingMotes(d, { edge, side, colour: linear(fluid.rising) });
  if (d.random() < 0.55) {
    const z = d.between(-22, -12);
    fallingDebris(d, {
      at: [edge(z) + side * d.between(1, 3), 8.5, z],
      colour: walls[1]!,
      drop: 9.5,
    });
  } else {
    flushingFlock(d, { at: [side * 3, 8, -22], kind: "bats", count: 6 });
  }
  rockStacks(d, (z) => [edge(z) + side * d.between(4, 9), -1.4, z], walls[1]!);
  // Monumental crystal-veined basalt obelisk & ruined pillar framing the chasm thirds.
  const obZ = d.between(-18, -12);
  const obX = edge(obZ) + side * d.between(3.2, 5.4);
  const ob = d.piece([obX, -1.1, obZ]);
  ob.body.rotation.y = d.between(0, Math.PI * 2);
  ob.body.scale.set(1.35, 1.35, 1.35);
  placePart(ob, landmarks, "crystalObelisk");
  const spot = (z: number, across: number): Vec3 => {
    const at = z + d.between(-0.5, 0.5);
    const x = path(at) + across;
    return [x, height(x, at), at];
  };
  strays(d, () => spot(-10 - d.random() * 5, d.between(-1, 1)));
  // Wide establishing framing putting the chasm & waterfall on the opposite third (top-centre open).
  d.aside = [0.4, 1.8];
  d.third = 0.34;
  d.pullback = [6.4, 10.4];
  party(d, [spot(-0.6, -0.6), spot(-2.4, 0.6), spot(-4.6, -0.4), spot(-6.8, 0.5)], {
    seed,
    owl: false,
    scouts: scouting(d, (z) => edge(z) + side * 4, { wide: 4, low: 0.5, high: 5 }),
  });
}
