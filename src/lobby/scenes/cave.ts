/* eslint-disable @typescript-eslint/no-magic-numbers */
import { icosahedron } from "../diorama/polyhedra";
import { box, cylinder, plane, sphere, torus } from "../diorama/solids";
import { fallingDebris, flushingFlock } from "../diorama/beats";
import type { Diorama } from "../diorama/diorama";
import { ground } from "../diorama/ground";
import { blend, linear, shade } from "../diorama/kit";
import type { Finish, Paint, Piece, Vec3 } from "../diorama/kit";
import { placePart } from "../diorama/meshPack";
import landmarks from "../diorama/meshes/sceneLandmarks.json";
import { fbm, relief } from "../diorama/noise";
import { party } from "../diorama/party";
import { crystals, lumpy, rock } from "../diorama/props";
import strays from "../diorama/strays";
import { FORMATIONS, tunnelDimensions } from "./caveFormations";
import type { Formation } from "./caveFormations";
import { tunnel } from "./caveTunnel";
import type { TunnelProfile } from "./caveTunnel";
import {
  arch,
  root,
  scouting,
  shelf,
  speleothem,
  stalactite,
  stalagmite,
  strata,
  wing,
} from "./common";

/*
 * The party making their way down a cave by torchlight and the wizard's
 * wisp: arches of banded rock standing one behind the other into the dark,
 * stalactites, crystals glowing in the walls, roots hanging from the roof,
 * still puddles, and now and then an old door set into the rock.
 */

const FAR = -48;

const CRYSTALS = ["#5ae0ff", "#8ec8ff", "#c07aff", "#7affb0", "#ffbe68"];

/** An old door in the rock, banded with iron, a light showing round its edges. */
function door(piece: Piece) {
  const d = piece.diorama;
  const wood = linear("#5a3a24");
  piece.glow(box({ width: 1.3, height: 2.3, depth: 0.05 }), linear("#ffb050"), {
    at: [0, 1.1, -0.05],
  });
  piece.solid(box({ width: 1.2, height: 2.2, depth: 0.12 }), wood, {
    at: [0, 1.1, 0],
    finish: "bark",
  });
  piece.solid(
    cylinder({
      radiusTop: 0.6,
      radiusBottom: 0.6,
      height: 0.12,
      radialSegments: 16,
      heightSegments: 1,
      openEnded: false,
      thetaStart: -Math.PI / 2,
      thetaLength: Math.PI,
    }),
    wood,
    {
      at: [0, 2.2, 0],
      turn: [Math.PI / 2, 0, 0],
      finish: "bark",
    },
  );
  for (const y of [0.5, 1.4, 2.1])
    piece.solid(box({ width: 1.24, height: 0.08, depth: 0.15 }), linear("#3a3438"), {
      at: [0, y, 0.01],
      finish: "metal",
    });
  piece.solid(
    torus({ radius: 0.08, tube: 0.02, radialSegments: 4, tubularSegments: 10 }),
    linear("#c89a3a"),
    { at: [0.38, 1.1, 0.09], finish: "metal" },
  );
  d.pointLight([0, 1.2, 0.6], linear("#ffa050"), { strength: 1.5, reach: 4, period: 5, piece });
}

/** A wandering underground rivulet winding through a carved rocky channel with cobble margins. */
function rivulet(
  d: Diorama,
  {
    meander,
    widthAt,
    height,
    lumps,
    tint,
    stone,
    finish,
  }: {
    meander: (z: number) => number;
    widthAt: (z: number) => number;
    height: (x: number, z: number) => number;
    lumps: number;
    tint: Vec3;
    stone: Vec3;
    finish: Finish;
  },
) {
  const deepWater = shade(tint, -0.58);
  const glint = blend(tint, linear("#74b4e8"), 0.42);
  const edgeFoam = blend(glint, [0.55, 0.72, 0.86], 0.3);
  const stream = d.flowingPiece([0, 0, 0], {
    speed: 0.85,
    scale: 1.25,
    shimmer: 0.55,
    glint,
    emissive: 0.04,
    waveAmp: 0.015,
    chop: 0.75,
    foam: 0.22,
  });
  const length = 46;
  const ribbon = plane({ width: 1, height: length, widthSegments: 12, heightSegments: 80 });
  ribbon.rotateX(-Math.PI / 2);
  ribbon.translate(0, 0, -length / 2 + 4);
  ribbon
    .moved(([x, , z]) => {
      const half = widthAt(z) * 1.25;
      const cx = meander(z) + x * half * 2;
      const bed = height(meander(z), z);
      return [cx, bed + 0.24, z];
    })
    .computeNormals();
  stream.glow(ribbon, (at) => {
    const ripple = fbm(at[0] * 1.8, at[2] * 0.65, lumps + 4);
    const bank = Math.min(1, Math.abs(at[0] - meander(at[2])) / Math.max(0.35, widthAt(at[2])));
    const body = blend(deepWater, glint, Math.max(0, ripple - 0.42) * 0.65);
    return blend(body, edgeFoam, Math.max(0, bank - 0.78) * 0.8 * ripple);
  });
  // Wet shale stones and small pebbles lining the rivulet's banks.
  for (let z = 1; z > -32; z -= d.between(1.4, 2.8)) {
    const half = widthAt(z);
    for (const side of [-1, 1] as const) {
      if (d.random() < 0.35) continue;
      const bx = meander(z) + side * (half * d.between(0.85, 1.25));
      const by = height(bx, z);
      const bank = d.piece([bx, by - 0.02, z]);
      for (let pebble = 0; pebble < 2 + d.roll(3); pebble++) {
        const r = d.between(0.08, 0.22);
        bank.solid(
          lumpy(icosahedron({ radius: r, detail: 1 }), 0.24, { seed: d.roll(999), scale: 5 }),
          shade(stone, d.between(-0.55, -0.15)),
          {
            at: [d.between(-0.28, 0.28), r * 0.3, d.between(-0.35, 0.35)],
            size: [1.35, 0.45, 1.1],
            finish,
          },
        );
      }
    }
  }
}

/** A fallen carved stone statue head half-buried in the cave floor. */
function statueHead(d: Diorama, path: (z: number) => number) {
  const z = d.between(-12, -6);
  const piece = d.piece([path(z) + d.between(-2.4, 2.4), 0, z]);
  const yaw = d.between(-1, 1);
  piece.solid(sphere({ radius: 0.45, widthSegments: 18, heightSegments: 14 }), linear("#8a8478"), {
    at: [0, 0.35, 0],
    turn: [0.3, yaw, 0.6],
    finish: "stone",
  });
  piece.solid(box({ width: 0.48, height: 0.12, depth: 0.16 }), linear("#7e786c"), {
    at: [0.06, 0.5, 0.36],
    turn: [0.3, yaw, 0.6],
    finish: "stone",
  });
  piece.solid(sphere({ radius: 0.12, widthSegments: 10, heightSegments: 8 }), linear("#7a7468"), {
    at: [0.1, 0.4, 0.4],
    turn: [0.3, yaw, 0.6],
    size: [1, 1.4, 1],
    finish: "stone",
  });
}

/** Boulders, slabs, stalagmites and glowing crystals scattered along the cave floor's edges. */
function floorScatter(
  d: Diorama,
  {
    path,
    height,
    rocks,
    glows,
    formation,
    dry,
  }: {
    path: (z: number) => number;
    height: (x: number, z: number) => number;
    rocks: readonly Vec3[];
    glows: readonly Vec3[];
    formation: Formation;
    dry: boolean;
  },
) {
  let lit = 0;
  const count = dry ? 24 : 18;
  for (let index = 0; index < count; index++) {
    const z = d.between(FAR * 0.7, 0);
    const side = d.random() < 0.5 ? -1 : 1;
    const x = path(z) + side * d.between(1.6, 3.6);
    const piece = d.piece([x, height(x, z), z]);
    const roll = d.random();
    if (roll < 0.3) {
      const glow = d.pick(glows);
      crystals(piece, [0, 0, 0], { colour: glow, size: d.between(0.7, 1.4), count: 4 + d.roll(4) });
      if (lit < 3 && z < -3) {
        lit++;
        d.pointLight([0, 0.8, 0.4], glow, {
          strength: 1.4,
          reach: 5,
          period: 6,
          kind: "steady",
          piece,
        });
      }
    } else if (roll < 0.72) {
      rock(piece, {
        size: d.between(0.35, 0.95),
        colour: rocks[1] ?? rocks[0]!,
        top: rocks[2],
        finish: formation.boulder,
        faceted: formation.faceted,
        slab: formation.slabs && d.random() < 0.65,
      });
    } else {
      for (let spike = 0; spike < 2 + d.roll(3); spike++)
        stalagmite(piece, [d.between(-0.32, 0.32), 0, d.between(-0.18, 0.18)], {
          tall: d.between(0.5, 1.8),
          colour: rocks[2] ?? rocks[0]!,
          finish: formation.drip,
        });
    }
  }
}

/** Builds the cave's tunnel shell, arches, buttresses, shelves, speleothems, ceiling dripstone, and wall crystals. */
function caveWalls(
  d: Diorama,
  {
    path,
    height,
    banded,
    formation,
    profile,
    glows,
  }: {
    path: (z: number) => number;
    height: (x: number, z: number) => number;
    banded: Paint;
    formation: Formation;
    profile: TunnelProfile;
    glows: readonly Vec3[];
  },
) {
  const { width: tunnelWidth, height: tunnelHeight } = tunnelDimensions(d, profile);
  tunnel(d, banded, {
    path,
    near: 16,
    far: FAR - 4,
    width: tunnelWidth,
    height: tunnelHeight,
    floor: -1.4,
    rough: d.between(0.75, 1.15),
    profile,
    sculpt: formation.sculpt,
    finish: formation.wall,
    faceted: formation.faceted,
  });
  for (let index = 0, z = -7.5; z > FAR; z -= d.between(6.5, 10.5), index++) {
    const piece = d.piece([path(z), 0, z]);
    const opening = d.between(tunnelWidth * 0.66, tunnelWidth * 0.88);
    const tall = d.between(tunnelHeight * 0.72, tunnelHeight * 0.94);
    arch(piece, banded, {
      opening,
      height: tall,
      thick: d.between(1.8, 2.7),
      rough: d.between(0.3, 0.55),
      hanging: formation.hangingBase + d.roll(3),
      shape: d.pick(formation.archShapes),
      skew: d.between(-0.65, 0.65),
      finish: formation.wall,
      dripFinish: formation.drip,
    });
    if (index === 0)
      for (let hang = 0; hang < 4; hang++) {
        const part = piece.part([d.between(-opening, opening) * 0.8, 0, d.between(-0.3, 0.3)]);
        root(part, linear("#4a3a2a"), tall - 0.3);
      }
  }
  for (let z = -7.5; z > FAR; z -= d.between(4.5, 7.5)) {
    for (const side of [-1, 1] as const) {
      if (d.random() < 0.45) continue;
      const piece = d.piece([path(z) + side * d.between(2.5, tunnelWidth * 0.72), 0, z]);
      wing(piece, banded, {
        side,
        height: d.between(3, tunnelHeight * 0.9),
        thick: d.between(1.5, 2.3),
        overhang: d.random() < 0.45,
        finish: formation.wall,
      });
    }
  }
  for (let index = 0; index < formation.shelves; index++) {
    const z = d.between(FAR * 0.72, -7.5);
    const side = d.random() < 0.5 ? -1 : 1;
    const x = path(z) + side * (tunnelWidth * d.between(0.48, 0.68));
    shelf(d.piece([x, 0, z]), banded, {
      side,
      y: d.between(2.3, tunnelHeight * 0.68),
      out: d.between(1.8, 3),
      thick: d.between(0.65, 1.15),
      depth: d.between(2, 3.6),
      hanging: d.roll(3),
      finish: formation.wall,
      dripFinish: formation.drip,
    });
  }
  for (let index = 0; index < formation.speleothems; index++) {
    const z = d.between(FAR * 0.68, -4);
    const side = index % 2 === 0 ? -1 : 1;
    const x = path(z) + side * d.between(2.2, tunnelWidth * 0.68);
    const floorY = height(x, z);
    speleothem(d.piece([x, floorY, z]), [0, 0, 0], {
      height: tunnelHeight - floorY + 0.6,
      colour: banded,
      radius: d.between(0.2, 0.36),
      finish: formation.drip,
    });
  }
  for (let index = 0; index < 8 + formation.hangingBase; index++) {
    const z = d.between(FAR * 0.68, -2);
    const x = path(z) + d.between(-tunnelWidth * 0.55, tunnelWidth * 0.55);
    const roofY = tunnelHeight - 1.4 - Math.abs(x - path(z)) * 0.16;
    stalactite(d.piece([x, 0, z]), [0, roofY, 0], {
      rock: banded,
      deep: 1.8,
      finish: formation.drip,
      cluster: d.random() < 0.55,
    });
  }
  for (let index = 0; index < 4; index++) {
    const z = d.between(FAR * 0.62, -4);
    const side = index % 2 === 0 ? -1 : 1;
    const x = path(z) + side * (tunnelWidth * 0.72);
    const piece = d.piece([x, d.between(1.4, 3.4), z]);
    piece.body.rotation.z = side * d.between(0.75, 1.15);
    crystals(piece, [0, 0, 0], {
      colour: d.pick(glows),
      size: d.between(0.55, 1.05),
      count: 3 + d.roll(3),
    });
  }
}

export default function cave(d: Diorama, seed: string) {
  const formation = d.pick(FORMATIONS);
  const profile = d.pick(formation.profiles);
  const hasStream = d.random() < 0.65;
  d.light({
    haze: { colour: linear(formation.haze), start: 3, density: 0.048, most: 0.94 },
    ambience: {
      sky: linear(formation.sky),
      ground: linear(formation.ground),
      strength: 0.65,
    },
    rim: 0.95,
  });
  d.backdrop = linear(formation.haze);
  const rocks = d.pick(formation.palettes).map((hex) => linear(hex));
  const bend = d.between(1.5, 3.2) * (d.random() < 0.5 ? -1 : 1);
  const phase = d.between(0, 6);
  const path = (z: number) => Math.sin(z * 0.08 + phase) * bend - Math.sin(phase) * bend;
  const lumps = d.roll(9999);
  const streamSide = d.random() < 0.5 ? -1 : 1;
  const meander = (z: number) =>
    path(z) +
    streamSide * (1.2 + Math.sin(z * 0.22 + 1.3) * 0.75) +
    (fbm(z * 0.14, 2.3, lumps + 7) - 0.5) * 0.9;
  const rivuletWidth = (z: number) => 0.48 + fbm(z * 0.18, 5.1, lumps + 9) * 0.42;
  const height = (x: number, z: number) => {
    const toStream = Math.abs(x - meander(z));
    const half = rivuletWidth(z);
    const channel = hasStream ? Math.max(0, 1 - toStream / (half + 0.65)) ** 1.65 * 0.76 : 0;
    const bedSmooth = hasStream ? Math.min(1, toStream / (half + 0.55)) : 1;
    const base = relief([x, z], lumps, formation.slabs ? 0.68 : 0.82) * (0.25 + 0.75 * bedSmooth);
    const stepped =
      !hasStream && formation.slabs ? (Math.round(base * 3.5) / 3.5) * 0.45 + base * 0.55 : base;
    return stepped + Math.max(0, Math.abs(x - path(z)) - 2.3) ** 1.3 * 0.36 - channel;
  };
  ground(d, {
    height,
    far: FAR - 4,
    width: 40,
    finish: formation.floor,
    colour: (at) => {
      const patch = fbm(at[0] * 0.25, at[2] * 0.25, lumps + 1);
      const base = shade(rocks[Math.floor(patch * 2.4) % rocks.length] ?? rocks[0]!, -0.4);
      if (!hasStream) return base;
      const bank = Math.abs(at[0] - meander(at[2])) - rivuletWidth(at[2]);
      return bank < 0.45 ? shade(base, -0.45) : base;
    },
  });
  const banded = strata(rocks, d.between(0.45, 1.05), {
    tilt: d.between(-0.14, 0.14),
    seed: d.roll(999),
    sharp: formation.sharpStrata,
    damp: hasStream ? 1.4 : 0.6,
  });
  const glows = CRYSTALS.map((hex) => linear(hex));
  caveWalls(d, { path, height, banded, formation, profile, glows });
  floorScatter(d, { path, height, rocks, glows, formation, dry: !hasStream });
  if (hasStream) {
    rivulet(d, {
      meander,
      widthAt: rivuletWidth,
      height,
      lumps,
      tint: linear(formation.water),
      stone: rocks[1] ?? rocks[0]!,
      finish: formation.boulder,
    });
  }
  if (d.random() < 0.5) {
    const z = d.between(-16, -9);
    const side = d.random() < 0.5 ? -1 : 1;
    const piece = d.piece([path(z) + side * 3.2, 0, z]);
    piece.body.rotation.y = -side * 0.7;
    door(piece);
    d.feature = [path(z) + side * 3.2, 1.4, z];
  }
  // Something old left lying about: a fallen carved stone statue's head.
  if (d.random() < 0.5) statueHead(d, path);
  if (d.random() < 0.65) {
    const z = d.between(-20, -13);
    flushingFlock(d, { at: [path(z), 4.6, z], kind: "bats", count: 7 });
  } else {
    const z = d.between(-16, -9);
    fallingDebris(d, { at: [path(z) + d.between(-2, 2), 5.2, z], colour: rocks[1]!, drop: 5.2 });
  }
  // Light far down the passage, offset slightly so top-centre UI stays crisp over dark rock.
  const beyond = FAR * d.between(0.45, 0.6);
  const glow = d.pick(glows);
  const obSide = d.random() < 0.5 ? -1 : 1;
  const far = d.piece([path(beyond) - obSide * 2.3, 0, beyond]);
  crystals(far, [0, 0, 0], { colour: glow, size: 2.1, count: 8 });
  d.pointLight([0, 1.5, 1], glow, {
    strength: 14,
    reach: 22,
    period: 7,
    kind: "steady",
    piece: far,
  });
  // Carved basalt crystal obelisk flanking a passage bend (off-centre so the upper arch stays clear).
  const obZ = d.between(-17, -11);
  const obX = path(obZ) + obSide * 2.8;
  const obelisk = d.piece([obX, height(obX, obZ) - 0.1, obZ]);
  obelisk.body.rotation.y = -obSide * 0.5;
  placePart(obelisk, landmarks, "crystalObelisk");
  d.pointLight([0, 2.4, 0], linear("#78c8ff"), {
    strength: 4.6,
    reach: 10,
    period: 5.5,
    piece: obelisk,
  });
  // Foreground glowing crystal vein on the near flank so the foreground wall has depth and colour.
  const fgZ = -3.8;
  const fgX = path(fgZ) - streamSide * 2.8;
  const fgPiece = d.piece([fgX, height(fgX, fgZ) - 0.05, fgZ]);
  const fgGlow = d.pick(glows);
  crystals(fgPiece, [0, 0, 0], { colour: fgGlow, size: 1.05, count: 5 });
  d.pointLight([0, 0.7, 0.3], fgGlow, { strength: 2.6, reach: 6.5, period: 5.2, piece: fgPiece });

  const spot = (z: number, across: number): Vec3 => {
    const at = z + d.between(-0.5, 0.5);
    const x = path(at) + across;
    return [x, height(x, at), at];
  };
  strays(d, () => spot(-10 - d.random() * 5, d.between(-1.5, 1.5)), { soil: true });
  // Seen from off to one side, what lies ahead on the opposite third.
  d.aside = [0.2, 1.5];
  d.third = 0.34;
  d.pullback = [5.4, 8.6];
  party(d, [spot(-0.6, -0.9), spot(-2.4, 0.9), spot(-4.6, -0.5), spot(-6.8, 0.7)], {
    seed,
    owl: false,
    scouts: scouting(d, path, { wide: 2.4 }),
  });
}
