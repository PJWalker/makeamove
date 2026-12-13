/* eslint-disable @typescript-eslint/no-magic-numbers */
import { box, plane } from "../diorama/solids";
import { distantSilhouette, fallingDebris, flushingFlock, shootingStar } from "../diorama/beats";
import type { Diorama } from "../diorama/diorama";
import { flame, TORCHLIGHT } from "../diorama/fire";
import { blend, linear, shade } from "../diorama/kit";
import type { Piece, Vec3 } from "../diorama/kit";
import { landmark } from "../diorama/landmarks";
import { placePart } from "../diorama/meshPack";
import landmarks from "../diorama/meshes/sceneLandmarks.json";
import { fbm } from "../diorama/noise";
import { party } from "../diorama/party";
import { lumpy, rock } from "../diorama/props";
import { HOURS, outdoors, sky } from "../diorama/sky";
import { applyWeather, groundMist, pickWeather } from "../diorama/weather";

/*
 * A weathered stone bridge spanning a misty abyss: arched masonry piers
 * dropping into chasm fog, broken parapets, iron braziers flickering in the
 * wind, distant sheer cliff walls on either side, and a ruined gatehouse at
 * the far end.
 */

const FAR = -46;

/** A stone pier descending from the bridge deck into the chasm fog. */
function pier(d: Diorama, at: Vec3, { width, stone }: { width: number; stone: Vec3 }) {
  const piece = d.piece(at);
  piece.solid(
    lumpy(
      box({
        width: width + 0.6,
        height: 18,
        depth: 1.5,
        widthSegments: 2,
        heightSegments: 6,
        depthSegments: 2,
      }),
      0.04,
      {
        seed: d.roll(999),
        scale: 1.6,
      },
    ),
    (p) => blend(shade(stone, -0.45), stone, Math.min(1, Math.max(0, (p[1] + 14) / 14))),
    { at: [0, -9.2, 0], finish: "masonry" },
  );
  // Buttress caps on each side of the pier.
  for (const side of [-1, 1] as const) {
    piece.solid(box({ width: 0.75, height: 1.2, depth: 1.85 }), shade(stone, 0.12), {
      at: [side * (width / 2 + 0.35), -0.5, 0],
      finish: "masonry",
    });
  }
}

/** An ornate wrought-iron clawed brazier mounted on the bridge parapet. */
function postBrazier(piece: Piece, at: Vec3) {
  const d = piece.diorama;
  placePart(piece, landmarks, "gothicBrazier");
  flame(piece, [at[0], at[1] + 1.78, at[2]], 1.25);
  d.pointLight([at[0], at[1] + 2.1, at[2]], TORCHLIGHT, {
    strength: 5.2,
    reach: 11.5,
    period: d.between(3, 4.8),
    piece,
  });
}

/** Twin ruined gothic gatehouse towers with a shattered open-centre arch (preserving top-centre sky). */
function gatehouse(d: Diorama, at: Vec3) {
  const gate = d.piece(at);
  placePart(gate, landmarks, "gothicGatehouse");
  return [at[0], at[1] + 4.4, at[2]] as Vec3;
}

export default function bridge(d: Diorama, seed: string) {
  const hour = d.pick(HOURS);
  const weather = pickWeather(d, { clear: 0.35, mist: 0.35, rain: 0.15, storm: 0.15 });
  const { spec, mood } = outdoors(d, hour, { weather });
  d.light({ ...mood, rim: Math.min(1, mood.rim + 0.3) });
  sky(d, { ...spec, horizon: -8 });

  const width = d.between(3.4, 4.6);
  const curve = d.between(-0.045, 0.045);
  const archRise = d.between(0.9, 2.2);
  const span = (z: number) => Math.sin(z * curve) * 3.5;
  const deckY = (z: number) => Math.sin(Math.min(1, Math.max(0, -z / -FAR)) * Math.PI) * archRise;

  const stone = d.pick([linear("#6e6a72"), linear("#7c7268"), linear("#5c6470")]);
  const deck = d.piece([0, 0, 0], { ground: true });
  const surface = plane({ width, height: -FAR + 8, widthSegments: 8, heightSegments: 64 });
  surface.rotateX(-Math.PI / 2);
  surface.translate(0, 0, (FAR + 8) / 2);
  const noiseSeed = d.roll(9999);
  surface
    .moved(([x, , z]) => [
      x + span(z),
      deckY(z) + (fbm(x * 0.8, z * 0.8, noiseSeed) - 0.5) * 0.06,
      z,
    ])
    .computeNormals();
  deck.solid(
    surface,
    (at) => shade(stone, (fbm(at[0] * 1.4, at[2] * 1.4, noiseSeed + 1) - 0.5) * 0.35),
    { finish: "masonry" },
  );
  // Thick stone apron under the roadway.
  for (let z = 3; z > FAR; z -= 2.2) {
    const cx = span(z);
    const y = deckY(z);
    deck.solid(box({ width: width + 0.35, height: 0.85, depth: 2.3 }), shade(stone, -0.22), {
      at: [cx, y - 0.45, z],
      finish: "masonry",
    });
  }

  // Parapet walls with weathered gaps, plus iron braziers.
  let lights = 0;
  for (let z = 2; z > FAR + 2; z -= 2.4) {
    const cx = span(z);
    const y = deckY(z);
    for (const side of [-1, 1] as const) {
      const broken = d.random() < 0.22;
      const wallH = broken ? d.between(0.25, 0.55) : d.between(0.95, 1.15);
      deck.solid(
        box({ width: 0.38, height: wallH, depth: 2.25 }),
        shade(stone, d.between(-0.12, 0.12)),
        {
          at: [cx + side * (width / 2 - 0.12), y + wallH / 2, z],
          finish: "masonry",
        },
      );
      if (!broken && lights < 4 && z < -4 && z > -32 && d.random() < 0.22) {
        lights++;
        postBrazier(d.piece([cx + side * (width / 2 - 0.12), y + wallH, z]), [0, 0, 0]);
      }
    }
  }

  // Arched piers descending into the abyss.
  for (let z = -6; z > FAR; z -= 10) {
    pier(d, [span(z), deckY(z), z], { width, stone });
  }

  // Stepped rocky crags, ledges and buttress outcrops flanking the chasm (no flat vertical slabs).
  const cliffColour = shade(stone, -0.32);
  for (const side of [-1, 1] as const) {
    for (let z = -6; z > FAR - 14; z -= d.between(6.5, 9.5)) {
      const baseX = span(z) + side * d.between(13, 21);
      const crag = d.piece([baseX, -12, z]);
      for (let tier = 0; tier < 3; tier++) {
        const tierSize = d.between(3.4, 5.4) * (1 - tier * 0.18);
        const tierTall = d.between(1.6, 2.6);
        rock(crag, {
          at: [
            side * tier * d.between(0.4, 1) + d.between(-0.7, 0.7),
            tier * d.between(2.2, 3),
            d.between(-1.1, 1.1),
          ],
          size: tierSize,
          tall: tierTall,
          colour: shade(cliffColour, d.between(-0.18, 0.14) + tier * 0.08),
          top: shade(cliffColour, 0.28),
          finish: tier % 2 === 0 ? "shale" : "stone",
          faceted: true,
        });
      }
    }
  }
  // A tower on a stack of rock to one side, whole or fallen, giving the chasm its scale.
  const towerSide = d.random() < 0.5 ? -1 : 1;
  const towerZ = d.between(-30, -20);
  const towerX = span(towerZ) + towerSide * d.between(14, 18);
  const stack = d.piece([towerX, -14, towerZ]);
  rock(stack, {
    size: 4.2,
    tall: 2.4,
    colour: cliffColour,
    top: shade(cliffColour, 0.28),
    finish: "shale",
    faceted: true,
  });
  landmark(d, d.pick(["ruinedTowerTall", "ruinedTowerBroken", "watchtowerHouse"] as const), {
    at: [towerX, -14 + 4.2 * 2.4 * 1.2, towerZ],
    tall: d.between(7, 10),
    turn: d.between(0, Math.PI * 2),
  });
  // Distant misty chasm piers & ruined spans deep below for atmospheric depth.
  for (const [pz, pxOff, py] of [
    [-16, -7.5, -6.5],
    [-26, 8.2, -7.5],
    [-36, -6.2, -8],
  ] as const) {
    pier(d, [span(pz) + pxOff, py, pz], { width: 2.2, stone: shade(stone, -0.35) });
  }

  // Far gothic gatehouse with open broken arch keeping top-centre sky clear.
  const farZ = FAR + 3;
  d.feature = gatehouse(d, [span(farZ), deckY(farZ), farZ]);

  // Layered chasm mist drifting below the bridge deck, plus weather & beats.
  groundMist(d, {
    height: () => -4.6,
    colour: mood.haze.colour,
    count: 10,
    near: -8,
    far: -42,
  });
  groundMist(d, {
    height: () => -8.8,
    colour: blend(mood.haze.colour, mood.ambience.sky, 0.28),
    count: 10,
    near: -10,
    far: -46,
  });
  applyWeather(d, weather, { height: (_, z) => deckY(z), mistColour: mood.haze.colour });
  if (hour === "night" && weather === "clear") shootingStar(d, { horizon: -8 });
  if (d.random() < 0.55) {
    flushingFlock(d, { at: [span(-18) + 3, deckY(-18) - 2, -18], kind: "birds", count: 7 });
  } else {
    distantSilhouette(d, {
      from: [-22, 8, -28],
      to: [22, 11, -26],
      kind: "wing",
    });
  }
  fallingDebris(d, {
    at: [span(-12) + width / 2, deckY(-12) + 0.5, -12],
    colour: stone,
    drop: 10,
    count: 6,
  });

  const spot = (z: number, across: number): Vec3 => [span(z) + across, deckY(z), z];
  const halfRoad = Math.max(0.7, width / 2 - 0.65);
  d.aside = [0.7, 2.2];
  d.above = [1.4, 2.6];
  d.third = 0.33;
  d.pullback = [6.8, 11.2];
  party(d, [spot(-0.6, -0.55), spot(-2.4, 0.55), spot(-4.5, -0.4), spot(-6.5, 0.45)], {
    seed,
    daylight: hour === "day",
    formations: ["column", "line"],
    owl: false,
    clampX: (x, z) => span(z) + Math.max(-halfRoad, Math.min(halfRoad, x - span(z))),
    scouts: Array.from({ length: 12 }, (): Vec3 => {
      const z = d.between(-32, -10);
      return [span(z) + d.between(-4, 4), deckY(z) + d.between(1.2, 4.2), z];
    }),
  });
}
