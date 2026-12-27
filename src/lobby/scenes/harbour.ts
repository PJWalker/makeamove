/* eslint-disable @typescript-eslint/no-magic-numbers */
import { box, cylinder, plane } from "../diorama/solids";
import { distantSilhouette, flushingFlock, shootingStar } from "../diorama/beats";
import type { Diorama } from "../diorama/diorama";
import { halo, TORCHLIGHT } from "../diorama/fire";
import { blend, linear, shade, spanning } from "../diorama/kit";
import type { Vec3 } from "../diorama/kit";
import { landmark } from "../diorama/landmarks";
import { placePart } from "../diorama/meshPack";
import harbourProps from "../diorama/meshes/harbourProps.json";
import landmarks from "../diorama/meshes/sceneLandmarks.json";
import shipModel from "../diorama/meshes/ship.json";
import { fbm } from "../diorama/noise";
import { party } from "../diorama/party";
import { awayFromLight, outdoors, sky } from "../diorama/sky";
import type { Hour } from "../diorama/sky";
import { airTones, mistBanks } from "../diorama/air";
import { applyWeather, pickWeather } from "../diorama/weather";
import { pinnacle } from "./crags";

/*
 * A dramatic, MTG card-art inspired gothic harbour dockside: weathered timber
 * pier stretching over dark animated harbour water, ornate wrought-iron gothic
 * streetlamps casting warm amber pools against cold moonlight/dusk rim light,
 * iron-banded cargo barrels and bollards moored to a towering 3-tier gothic
 * galleon with billowing heraldic sails and glowing lancet stern windows,
 * framed by jagged coastal sea-stacks and a blazing stone beacon tower.
 */

const FAR = -46;
const DECK_Y = 1.25;
const dockSpot = (z: number, across: number): Vec3 => [across, DECK_Y, z];

/** An ornate gothic wrought-iron streetlamp with a swinging hexagonal lantern. */
function dockLantern(d: Diorama, at: Vec3, side: -1 | 1) {
  const post = d.piece(at);
  post.body.rotation.y = side === 1 ? 0 : Math.PI;
  placePart(post, harbourProps, "lampPost");
  const lamp = post.part([-0.76, 2.98, 0]);
  placePart(lamp, harbourProps, "lampBody");
  lamp.sheen(halo(1.15, [0.48, 0.27, 0.09], 1.8), "own", { at: [0, -0.48, 0] });
  d.pointLight([0, -0.48, 0], TORCHLIGHT, {
    strength: 5.8,
    reach: 12.5,
    period: d.between(3.2, 5.4),
    piece: lamp,
  });
  const phase = d.between(0, 6);
  d.onPose((seconds) => {
    lamp.body.rotation.z = Math.sin(seconds * 1.35 + phase) * 0.08;
    lamp.body.rotation.x = Math.cos(seconds * 0.95 + phase) * 0.05;
  });
}

/** A towering gothic galleon moored at a dramatic 3/4 broadside angle so its sails & hull command the scene. */
function mooredShip(d: Diorama, at: Vec3, side: -1 | 1) {
  const ship = d.piece(at).moving();
  ship.body.rotation.y = -side * 0.58;
  placePart(ship, shipModel, "ship");
  // Warm gothic stern-lantern halos (central + twin flanking) & cabin glow.
  ship.sheen(halo(1.25, [0.36, 0.21, 0.07], 1.7), "own", { at: [0, 5.72, 6.62] });
  for (const lx of [-0.98, 0.98]) {
    ship.sheen(halo(0.82, [0.3, 0.17, 0.06], 1.7), "own", { at: [lx, 5.18, 6.62] });
  }
  d.pointLight([0, 3.6, 7.1], TORCHLIGHT, { strength: 6.4, reach: 15, period: 4.5, piece: ship });
  // Fluttering crimson swallowtail pennon at the mainmast peak.
  const pennon = ship.part([0, 15.42, 1.2]);
  placePart(pennon, shipModel, "pennon");
  const phase = d.between(0, 6);
  d.onPose((seconds) => {
    ship.hinge.position.y = at[1] + Math.sin(seconds * 0.85 + phase) * 0.14;
    ship.body.rotation.z = Math.sin(seconds * 0.7 + phase) * 0.03;
    ship.body.rotation.x = Math.cos(seconds * 0.55 + phase) * 0.016;
    pennon.body.rotation.y = Math.sin(seconds * 2.6 + phase) * 0.2;
  });
}

/** Iron-banded cargo barrels, crates, cast-iron bollards, and mooring lines along the pier. */
function dockCargo(
  d: Diorama,
  { pierWidth, shipSide, shipAt }: { pierWidth: number; shipSide: -1 | 1; shipAt: Vec3 },
) {
  const rope = linear("#88704e");
  for (let z = -1.5; z > -24; z -= d.between(3.4, 5.6)) {
    const side: -1 | 1 = d.random() < 0.5 ? -1 : 1;
    const x = side * (pierWidth / 2 - 0.6);
    const piece = d.piece([x, DECK_Y, z]);
    piece.body.rotation.y = d.between(-0.6, 0.6);
    if (d.random() < 0.52) {
      placePart(piece, harbourProps, "barrelStack");
    } else {
      placePart(piece, harbourProps, "bollard");
    }
  }
  // Two dedicated iron bollards with taut mooring lines lashed to the galleon's flanks.
  const edgeX = shipSide * (pierWidth / 2 - 0.35);
  const lines = d.piece([0, 0, 0]);
  for (const [bz, sz, sy] of [
    [-10.5, shipAt[2] + 4.4, 2.7],
    [-19.5, shipAt[2] - 4.2, 2.5],
  ] as const) {
    const bol = d.piece([edgeX, DECK_Y, bz]);
    placePart(bol, harbourProps, "bollard");
    lines.solid(
      spanning(
        (length) =>
          cylinder({ radiusTop: 0.032, radiusBottom: 0.032, height: length, radialSegments: 5 }),
        [edgeX, DECK_Y + 0.32, bz],
        [shipAt[0] - shipSide * 1.65, sy, sz],
      ),
      rope,
    );
  }
}

/** A gothic buttressed beacon tower on a craggy sea stack, out on `side`, its fire lit. */
function beacon(d: Diorama, side: number) {
  const piece = d.piece([side * d.between(12, 18), 0, FAR + 6]);
  piece.body.rotation.y = d.between(-0.5, 0.5);
  placePart(piece, harbourProps, "beaconTower");
  piece.sheen(halo(4.2, [0.58, 0.36, 0.14], 1.6), "own", { at: [0, 13.55, 0] });
  d.pointLight([0, 13.6, 0], TORCHLIGHT, { strength: 9, reach: 24, period: 3.8, piece });
}

/** A castle or a fortress gatehouse in silhouette on a far headland, out on `side`. */
function headland(d: Diorama, side: number) {
  const x = side * d.between(20, 26);
  if (d.random() < 0.5) {
    landmark(d, "hilltopCastle", {
      at: [x, 0.5, FAR - 6],
      tall: d.between(16, 22),
      turn: -side * 0.45,
    });
    return;
  }
  const fort = d.piece([x, 1.5, FAR - 4]);
  fort.body.rotation.y = -side * 0.45;
  fort.body.scale.set(1.6, 1.6, 1.6);
  placePart(fort, landmarks, "gothicGatehouse");
}

/** A cluster of sea stacks: the sea's cut them from one headland, dark and weeded where the tide reaches, whitened by birds at the top. */
function seaStack(d: Diorama, at: Vec3, scale: number) {
  const stack = d.piece(at);
  const [rock, weed, pale] = [linear("#5b5a62"), linear("#1d2620"), linear("#b9b4a6")];
  const colour = (point: Vec3) =>
    blend(weed, rock, Math.min(1, Math.max(0, (point[1] - 0.5) / (1.6 * scale))));
  const heads = 2 + d.roll(3);
  for (let head = 0; head < heads; head++) {
    const share = head === 0 ? 1 : d.between(0.28, 0.66);
    const angle = d.between(0, Math.PI * 2);
    const out = head === 0 ? 0 : scale * d.between(1.6, 2.8);
    pinnacle(stack, {
      at: [Math.cos(angle) * out, -1.2, Math.sin(angle) * out],
      radius: scale * (0.7 + share * 0.75),
      tall: scale * share * 7.2 + 1.2,
      colour,
      top: pale,
      lean: d.between(-0.5, 0.5) * scale,
      finish: "shale",
    });
  }
}

export default function harbour(d: Diorama, seed: string) {
  const hour = d.pick(["dawn", "dusk", "night"] as const satisfies readonly Hour[]);
  const weather = pickWeather(d, { clear: 0.28, mist: 0.42, rain: 0.18, storm: 0.12 });
  const { spec, mood } = outdoors(d, hour, { weather });
  // Push rim light up for crisp MTG chiaroscuro edge separation.
  d.light({ ...mood, rim: Math.min(1, mood.rim + 0.32) });
  sky(d, { ...spec, horizon: -2 });

  const pierWidth = d.between(4.5, 5.6);
  // The ship goes to the other side of the picture from the sun or moon, whose light lies along the open water.
  const shipSide: -1 | 1 = awayFromLight(spec);

  // Wide animated harbour water with calm painterly swells and rich dusk sky/sun reflections.
  const waterDeep = hour === "night" ? linear("#050d1e") : linear("#0c1f36");
  const waterGlint = linear({ dawn: "#f0b48c", dusk: "#ea9458", night: "#6c9ed8" }[hour]);
  // Its lamps lie along the water in long, broken paths.
  const lampSide: -1 | 1 = shipSide === 1 ? -1 : 1;
  const lampX = lampSide * (pierWidth / 2 - 0.15);
  const lampRow = [-8.4, -16.4, -24.4];
  const sea = d.flowingPiece([0, 0, 0], {
    speed: 0.52,
    scale: 0.34,
    shimmer: 0.72,
    glint: waterGlint,
    emissive: 0.08,
    waveAmp: weather === "storm" ? 0.34 : 0.2,
    chop: weather === "storm" ? 1.05 : 0.68,
    foam: weather === "storm" ? 0.48 : 0.22,
    lampColour: TORCHLIGHT,
    lamps: [
      ...lampRow.map((z) => ({
        at: [lampX + lampSide * 0.7, DECK_Y + 2.5, z] as Vec3,
        strength: 1.6,
      })),
      { at: [-shipSide * 4, DECK_Y + 2.4, -26], strength: 2 },
    ],
  });
  const waterSheet = plane({ width: 130, height: 115, widthSegments: 76, heightSegments: 100 });
  waterSheet.rotateX(-Math.PI / 2);
  waterSheet.translate(0, 0, -38);
  const noiseSeed = d.roll(9999);
  sea.glow(waterSheet, (at) => {
    const wave = fbm(at[0] * 0.22, at[2] * 0.22, noiseSeed);
    return blend(waterDeep, waterGlint, Math.max(0, wave - 0.44) * 0.55);
  });

  // Heavy weathered timber pier planks and pilings extending well behind the camera so it never cuts off.
  const pier = d.piece([0, 0, 0], { ground: true });
  const timber = linear("#48362a");
  for (let z = 14; z > -26; z -= 0.44) {
    pier.solid(
      box({ width: pierWidth, height: 0.14, depth: 0.38 }),
      shade(timber, d.between(-0.15, 0.11)),
      { at: [0, DECK_Y - 0.07, z], finish: "bark" },
    );
  }
  for (let z = 12; z > -25; z -= 3.4) {
    for (const side of [-1, 1] as const) {
      pier.solid(
        cylinder({ radiusTop: 0.19, radiusBottom: 0.22, height: 3.4, radialSegments: 8 }),
        shade(timber, -0.38),
        { at: [side * (pierWidth / 2 - 0.25), DECK_Y - 1.35, z], finish: "bark" },
      );
    }
  }

  // Ornate gothic streetlamps placed past the foreground UI zone so no pole bisects the title/buttons.
  for (const z of lampRow) dockLantern(d, [lampX, DECK_Y, z], lampSide);
  const shipAt: Vec3 = [shipSide * (pierWidth / 2 + 5.2), -0.1, -18.5];
  dockCargo(d, { pierWidth, shipSide, shipAt });
  // At the pier's head, a stone quay with a tavern on it, its windows lit for whoever comes ashore.
  const quayZ = -30;
  pier.solid(box({ width: 26, height: 1.6, depth: 9 }), linear("#4a4648"), {
    at: [0, DECK_Y - 0.8, quayZ],
    finish: "masonry",
  });
  const tavernX = lampSide * d.between(3.5, 6);
  landmark(d, "quaysideTavern", {
    at: [tavernX, DECK_Y, quayZ - 1.5],
    tall: d.between(6.5, 8),
    turn: d.between(-0.35, 0.35),
  });
  d.pointLight([tavernX, DECK_Y + 1.6, quayZ + 1.5], TORCHLIGHT, {
    strength: 6,
    reach: 12,
    period: 4.4,
  });

  // Out on the water, a few of: a moored ship, a beacon, a castle or fort on a headland, sea stacks.
  const out = [
    () => {
      mooredShip(d, shipAt, shipSide);
    },
    () => {
      beacon(d, -shipSide);
    },
    () => {
      headland(d, -shipSide);
    },
    () => {
      seaStack(d, [shipSide * d.between(20, 27), 0, FAR + 2], 1.3);
    },
    () => {
      seaStack(d, [-shipSide * d.between(24, 32), 0, FAR - 3], 1.5);
    },
  ];
  for (let left = d.roll(4); left > 0; left--) out.splice(d.roll(out.length), 1)[0]?.();

  // Low-angle framing with the water on one third and the pier on the other (top-centre clear).
  d.feature = [shipSide * 2.2, 4.8, -15.5];
  d.above = [0.25, 1.05];
  d.aside = [0.55, 1.95];
  d.third = 0.42;
  d.pullback = [5.8, 8.6];

  // Sea mist, thickening with distance.
  mistBanks(d, { tones: airTones(mood), near: -14, far: -58, count: 3, thick: 0.62 });
  applyWeather(d, weather, { mood });
  if (hour === "night" && weather === "clear") shootingStar(d, { horizon: -2 });
  if (d.random() < 0.65) {
    flushingFlock(d, {
      at: [shipSide * 4, 8.5, -16],
      kind: "birds",
      colour: linear("#d8dce4"),
      count: 6,
    });
  } else {
    distantSilhouette(d, { from: [-24, 10, -32], to: [24, 12, -30], kind: "wing" });
  }

  const halfPier = Math.max(0.8, pierWidth / 2 - 0.65);
  party(d, [dockSpot(-0.6, -0.9), dockSpot(-2.4, 0.8), dockSpot(-4.6, -0.5), dockSpot(-6.8, 0.7)], {
    seed,
    daylight: false,
    formations: ["column", "line", "huddle"],
    owl: false,
    clampX: (x) => Math.max(-halfPier, Math.min(halfPier, x)),
    scouts: Array.from({ length: 12 }, (): Vec3 => [
      d.between(-5, 5),
      DECK_Y + d.between(1.4, 5.2),
      d.between(-24, -9),
    ]),
  });
}
