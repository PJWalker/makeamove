/* eslint-disable @typescript-eslint/no-magic-numbers */
import flightPlan from "../wispFlight";
import { icosahedron } from "./polyhedra";
import { box, capsule, cone, cylinder, sphere } from "./solids";
import { colourLight } from "./diorama";
import type { Diorama } from "./diorama";
import { flame, halo, TORCHLIGHT } from "./fire";
import { blend, linear, shade } from "./kit";
import type { Vec3 } from "./kit";
import { add, sub } from "./vec";
import { alive, DARK_LEATHER, LEATHER } from "./gear";
import type { Hold } from "./gear";
import dwarf from "./dwarf";
import ranger from "./ranger";
import warrior from "./warrior";
import wizard from "./wizard";

/*
 * The adventuring party, seen from behind: a warrior, a dwarf, a ranger and
 * a wizard, each in colours that read at a glance against any scene, and
 * dressed in enough detail (folded cloth, straps and buckles, pouches and
 * packs) to look like they've a long way still to go. Depending on the scene
 * and seed they advance in a staggered column, huddle to plan their move,
 * spread abreast along a ridge or dock, or pause round a campfire — sometimes
 * as a smaller scouting trio, and sometimes with a loyal hound or perched owl.
 */

export type Formation = "camp" | "column" | "huddle" | "line";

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
  orb.glow(icosahedron({ radius: 0.035, detail: 2 }), [0.85, 0.85, 0.85]);
  orb.sheen(icosahedron({ radius: 0.07, detail: 2 }), [0.95, 0.95, 0.95]);
  orb.sheen(halo(0.3, [0.7, 0.7, 0.7], 1.6), "own");
  orb.sheen(halo(1.1, [0.16, 0.16, 0.16]), "own", { at: [0, 0, -0.01] });
  const light = d.pointLight([0, 0, 0], HUES[0] ?? [1, 1, 1], {
    strength: 3,
    reach: 7,
    period: 2.9,
    piece: orb.body,
  });
  const flight = flightPlan(`${seed}:scouting`, (random) =>
    sub(scouts[Math.floor(random() * scouts.length)] ?? home, home),
  );
  const flareSalt = d.between(0, 100);
  d.onPose((seconds) => {
    const offset = flight(seconds);
    const [x, y, z] = add(offset, [
      Math.sin(seconds * 0.7) * 0.09,
      0.25 + Math.sin(seconds * 1.13) * 0.09,
      Math.cos(seconds * 0.61) * 0.06,
    ]);
    orb.hinge.position.set(x, y, z);
    // When the wisp is out scouting, let the party subtly glance after it.
    if (Math.hypot(offset[0], offset[1], offset[2]) > 1.2) {
      d.gazeTarget = add(home, [x, y, z]);
    }
    const along = seconds / 7;
    const step = Math.floor(along);
    const mix = (1 - Math.cos((along - step) * Math.PI)) / 2;
    const from = HUES[step % HUES.length] ?? [1, 1, 1];
    const to = HUES[(step + 1) % HUES.length] ?? [1, 1, 1];
    let colour = blend(from, to, mix);

    // Random chance for the wisp to "spot something" and flare super bright for ~2s.
    const slot = Math.floor(seconds / 9.5);
    const inSlot = seconds / 9.5 - slot;
    const h = Math.sin(slot * 127.1 + flareSalt * 311.7) * 43_758.5453;
    const chance = h - Math.floor(h);
    let flare = 0;
    if (chance < 0.45 && inSlot > 0.35 && inSlot < 0.58) {
      const u = (inSlot - 0.35) / 0.23;
      flare = Math.sin(u * Math.PI) ** 1.4;
    }
    if (flare > 0.01) {
      colour = [
        colour[0] * (1 + flare * 3.8) + flare * 1.2,
        colour[1] * (1 + flare * 3.8) + flare * 1.2,
        colour[2] * (1 + flare * 3.8) + flare * 1.2,
      ];
      light.intensity *= 1 + flare * 4.8;
    }
    orb.body.scale = 1 + flare * 1.65;
    colourLight(light, colour);
    tint(colour);
  });
}

/** A crackling campfire with a stone ring, crossed logs, and dropped bedrolls. */
function campfire(d: Diorama, at: Vec3) {
  const fire = d.piece(at);
  const stone = linear("#5c5860");
  for (let index = 0; index < 8; index++) {
    const angle = (index / 8) * Math.PI * 2 + d.between(-0.1, 0.1);
    fire.solid(
      icosahedron({ radius: d.between(0.08, 0.13), detail: 1 }),
      shade(stone, d.between(-0.2, 0.2)),
      {
        at: [Math.cos(angle) * 0.42, 0.05, Math.sin(angle) * 0.42],
        size: [1.2, 0.65, 1],
        finish: "stone",
      },
    );
  }
  const log = linear("#4a3020");
  for (let index = 0; index < 4; index++) {
    const angle = (index / 4) * Math.PI + d.between(-0.2, 0.2);
    fire.solid(
      cylinder({ radiusTop: 0.045, radiusBottom: 0.055, height: 0.65, radialSegments: 7 }),
      log,
      {
        at: [Math.cos(angle) * 0.05, 0.08, Math.sin(angle) * 0.05],
        turn: [0.32, angle, Math.PI / 2 - 0.2],
        finish: "bark",
      },
    );
  }
  flame(fire, [0, 0.14, 0], 1.35);
  d.pointLight([0, 0.75, 0], TORCHLIGHT, { strength: 8.2, reach: 12.5, period: 3.1, piece: fire });
  // A couple of dropped packs / bedrolls near the fire.
  for (const side of [-1, 1] as const) {
    const yaw = d.between(-0.8, 0.8);
    fire.solid(
      capsule({ radius: 0.13, length: 0.48, capSegments: 5, radialSegments: 10 }),
      side === -1 ? linear("#4a5838") : linear("#6a382c"),
      { at: [side * 1.15, 0.12, 0.7], turn: [Math.PI / 2, yaw, Math.PI / 2], finish: "velvet" },
    );
    fire.solid(box({ width: 0.26, height: 0.24, depth: 0.18 }), LEATHER, {
      at: [side * 0.95, 0.12, 1.05],
      turn: [0, yaw + 0.4, 0],
    });
  }
}

/** A loyal camp hound standing alert beside the party, wagging its tail. */
function hound(d: Diorama, at: Vec3, yaw: number) {
  const piece = d.piece(at);
  piece.body.rotation.y = yaw;
  alive(piece);
  const fur = d.pick([linear("#6a4a32"), linear("#3a3438"), linear("#9a764c")]);
  piece.solid(capsule({ radius: 0.14, length: 0.44, capSegments: 6, radialSegments: 12 }), fur, {
    at: [0, 0.42, 0],
    turn: [Math.PI / 2, 0, 0],
    size: [0.95, 1, 1.1],
  });
  for (const sx of [-0.08, 0.08]) {
    for (const sz of [-0.18, 0.18]) {
      piece.solid(
        cylinder({ radiusTop: 0.032, radiusBottom: 0.025, height: 0.36, radialSegments: 6 }),
        shade(fur, -0.15),
        {
          at: [sx, 0.18, sz],
        },
      );
    }
  }
  const head = piece.part([0, 0.56, -0.26]);
  head.solid(sphere({ radius: 0.11, widthSegments: 10, heightSegments: 8 }), fur, {
    size: [0.92, 0.95, 1.25],
  });
  head.solid(cone({ radius: 0.04, height: 0.12, radialSegments: 5 }), shade(fur, -0.25), {
    at: [-0.07, 0.1, 0.02],
    turn: [0.1, 0, 0.25],
  });
  head.solid(cone({ radius: 0.04, height: 0.12, radialSegments: 5 }), shade(fur, -0.25), {
    at: [0.07, 0.1, 0.02],
    turn: [0.1, 0, -0.25],
  });
  head.solid(sphere({ radius: 0.045, widthSegments: 8, heightSegments: 6 }), DARK_LEATHER, {
    at: [0, -0.02, -0.14],
  });
  const tail = piece.part([0, 0.46, 0.25]);
  tail.solid(
    cylinder({ radiusTop: 0.018, radiusBottom: 0.03, height: 0.28, radialSegments: 5 }),
    fur,
    {
      at: [0, 0.12, 0.06],
      turn: [0.55, 0, 0],
    },
  );
  const phase = d.between(0, 6);
  d.onPose((seconds) => {
    tail.body.rotation.z = Math.sin(seconds * 5.2 + phase) * 0.32;
    head.body.rotation.y = Math.sin(seconds * 0.7 + phase) * 0.26;
  });
}

/** A perched owl on a nearby post or rock, turning its head watchfully. */
function owl(d: Diorama, at: Vec3) {
  const piece = d.piece(at);
  const feather = d.pick([linear("#d8d4cc"), linear("#7c6858")]);
  piece.solid(
    cylinder({ radiusTop: 0.06, radiusBottom: 0.08, height: 0.75, radialSegments: 7 }),
    linear("#4a3a2a"),
    { at: [0, 0.37, 0], finish: "bark" },
  );
  const bird = piece.part([0, 0.76, 0]);
  bird.solid(sphere({ radius: 0.11, widthSegments: 10, heightSegments: 8 }), feather, {
    at: [0, 0.12, 0],
    size: [0.95, 1.35, 0.9],
  });
  const head = bird.part([0, 0.26, 0]);
  head.solid(sphere({ radius: 0.085, widthSegments: 10, heightSegments: 8 }), shade(feather, 0.12));
  for (const side of [-1, 1]) {
    head.glow(sphere({ radius: 0.018, widthSegments: 6, heightSegments: 5 }), linear("#ffd850"), {
      at: [side * 0.035, 0.01, -0.075],
    });
  }
  const phase = d.between(0, 6);
  d.onPose((seconds) => {
    head.body.rotation.y = Math.sin(seconds * 0.55 + phase) * 0.65;
    bird.body.scale.y = 1 + Math.sin(seconds * 2.1 + phase) * 0.025;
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
  /** Formations allowed in this setting; defaults to column/huddle. */
  formations?: readonly Formation[];
  /** Keeps party members and companions inside narrow walkable corridors (piers, bridges, stairs). */
  clampX?: (x: number, z: number) => number;
  /** Whether a perched owl on a wooden post may appear (false underground / indoors). */
  owl?: boolean;
}

/** Arranges `places` according to `formation`, returning world positions and per-member facing yaws. */
function arrange(
  d: Diorama,
  places: readonly [Vec3, Vec3, Vec3, Vec3],
  {
    formation,
    clampX,
  }: { formation: Formation; clampX?: ((x: number, z: number) => number) | undefined },
): { spots: Vec3[]; yaws: number[]; fireAt?: Vec3 } {
  const centre: Vec3 = [
    (places[0][0] + places[1][0] + places[2][0] + places[3][0]) / 4,
    (places[0][1] + places[1][1] + places[2][1] + places[3][1]) / 4,
    (places[0][2] + places[1][2] + places[2][2] + places[3][2]) / 4,
  ];
  const groundY = (x: number, z: number) => d.land?.height(x, z) ?? centre[1];
  const safeX = (x: number, z: number) => (clampX ? clampX(x, z) : x);

  if (formation === "camp") {
    const fireAt: Vec3 = [safeX(centre[0], centre[2]), groundY(centre[0], centre[2]), centre[2]];
    const angles = [-2.25, -0.75, 0.75, 2.25];
    const spots = angles.map((angle): Vec3 => {
      const r = d.between(1.45, 1.85);
      const z = fireAt[2] + Math.cos(angle) * r;
      const x = safeX(fireAt[0] + Math.sin(angle) * r, z);
      return [x, groundY(x, z), z];
    });
    const yaws = spots.map(
      (at) => Math.atan2(-(fireAt[0] - at[0]), -(fireAt[2] - at[2])) + d.between(-0.25, 0.25),
    );
    return { spots, yaws, fireAt };
  }

  if (formation === "huddle") {
    const spots = places.map((at): Vec3 => {
      const z = centre[2] + (at[2] - centre[2]) * 0.45;
      const x = safeX(centre[0] + (at[0] - centre[0]) * 0.65, z);
      return [x, groundY(x, z), z];
    });
    const yaws = spots.map(
      (at) =>
        Math.atan2(-(centre[0] - at[0]), -(centre[2] - 2 - at[2])) * 0.45 + d.between(-0.2, 0.2),
    );
    return { spots, yaws };
  }

  if (formation === "line") {
    const baseZ = (places[1][2] + places[2][2]) / 2;
    const spots = [-1.65, -0.55, 0.55, 1.65].map((dx): Vec3 => {
      const z = baseZ + d.between(-0.55, 0.55);
      const x = safeX(centre[0] + dx + d.between(-0.15, 0.15), z);
      return [x, groundY(x, z), z];
    });
    const yaws = spots.map(() => d.between(-0.22, 0.22));
    return { spots, yaws };
  }

  // Classic staggered column.
  const spots = places.map(([x, y, z]): Vec3 => {
    const sx = safeX(x, z);
    return [sx, sx === x ? y : groundY(sx, z), z];
  });
  for (let index = spots.length - 1; index > 0; index--) {
    const swap = d.roll(index + 1);
    [spots[index], spots[swap]] = [spots[swap]!, spots[index]!];
  }
  const yaws = spots.map(() => d.between(-0.35, 0.35));
  return { spots, yaws };
}

function addCompanion(
  d: Diorama,
  spots: readonly Vec3[],
  {
    formation,
    clampX,
    allowOwl,
  }: {
    formation: Formation;
    clampX?: ((x: number, z: number) => number) | undefined;
    allowOwl: boolean;
  },
) {
  const companionRoll = d.random();
  const anchor = spots[0] ?? [0, 0, 0];
  // Pull companions inward toward the path centre when clamped so they never float off piers or clip walls.
  const outward = anchor[0] > 0 ? 1 : -1;
  const side = clampX ? -outward : outward;
  const safeX = (x: number, z: number) => (clampX ? clampX(x, z) : x);
  if (companionRoll < 0.2) {
    const hz = anchor[2] - 0.35;
    const hx = safeX(anchor[0] + side * 0.85, hz);
    hound(d, [hx, d.land?.height(hx, hz) ?? anchor[1], hz], d.between(-0.4, 0.4));
  } else if (allowOwl && companionRoll < 0.34 && formation !== "camp") {
    const oz = anchor[2] - 1.1;
    const ox = safeX(anchor[0] + side * 1.15, oz);
    owl(d, [ox, d.land?.height(ox, oz) ?? anchor[1], oz]);
  }
}

/**
 * Sets the party down at four places, shuffled or arranged into a formation,
 * each turned naturally and holding a light, a weapon, or nothing.
 */
export function party(
  d: Diorama,
  places: readonly [Vec3, Vec3, Vec3, Vec3],
  {
    scouts,
    daylight = false,
    seed,
    formations = ["column", "huddle"],
    clampX,
    owl: allowOwl = true,
  }: Outing,
) {
  const formation = d.pick(formations);
  const { spots, yaws, fireAt } = arrange(d, places, { formation, clampX });
  if (fireAt) campfire(d, fireAt);

  // Occasionally roll a 3-member scouting party, always keeping the wizard.
  const dropOne = d.random() < 0.22 ? d.roll(3) : -1;
  const activeMembers = MEMBERS.map((member, index) => ({
    member,
    odds: ODDS[index]!,
    index,
  })).filter(({ index }) => index !== dropOne);
  d.party = spots.slice(0, activeMembers.length);

  const holds = activeMembers.map(({ odds: { torch: lit, weapon } }): Hold => {
    const roll = d.random();
    if (roll < lit * (daylight ? 0.15 : 1)) return "torch";
    return roll < lit + weapon ? "weapon" : "none";
  });
  if (!daylight && !fireAt && !holds.includes("torch")) holds[d.roll(holds.length)] = "torch";

  for (const [slot, { member }] of activeMembers.entries()) {
    const at = spots[slot] ?? [0, 0, 0];
    const piece = d.piece(at);
    piece.body.rotation.y = yaws[slot] ?? 0;
    alive(piece);
    const hand = member(piece, holds[slot] ?? "none");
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
  addCompanion(d, spots, { formation, clampX, allowOwl });
}
