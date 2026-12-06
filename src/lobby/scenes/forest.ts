/* eslint-disable @typescript-eslint/no-magic-numbers */
import { icosahedron } from "../diorama/polyhedra";
import { cylinder, plane } from "../diorama/solids";
import type { Diorama } from "../diorama/diorama";
import { ground } from "../diorama/ground";
import { blend, linear, shade } from "../diorama/kit";
import type { Piece, Vec3 } from "../diorama/kit";
import { fbm, relief } from "../diorama/noise";
import { party } from "../diorama/party";
import { lumpy, rock, shaft } from "../diorama/props";
import strays from "../diorama/strays";
import { birch, deadTree, fern, meadow, mushroom, oak, pine, tuft } from "../diorama/trees";
import { HOURS, outdoors, sky } from "../diorama/sky";
import type { Hour } from "../diorama/sky";

/*
 * A forest: the party following a winding trail beside a wandering woodland
 * stream between broad oaks, tiered pines and pale birches, by day, at dusk
 * or by night, in summer green or autumn gold, with ferns, wildflowers,
 * mushrooms and mossy logs underfoot, shafts of light slanting through the
 * leaves, and pulsing fireflies after dark.
 */

const FAR = -55;

const SEASONS = [
  {
    grass: ["#6a9a34", "#58862e", "#7ea83e", "#4a7a30"],
    leaves: ["#3f8034", "#2f6a34", "#5a923a"],
    pines: "#1f5236",
  },
  {
    grass: ["#8e8a36", "#7a6e30", "#a0943e", "#62602e"],
    leaves: ["#c0602a", "#d8963a", "#a8402a"],
    pines: "#264e36",
  },
];

function woodlandStream(
  d: Diorama,
  {
    brook,
    height,
    hour,
    knoll,
    moss,
  }: {
    brook: (z: number) => number;
    height: (x: number, z: number) => number;
    hour: Hour;
    knoll: number;
    moss: Vec3;
  },
) {
  const stream = d.piece([0, 0, 0], { ground: true });
  const streamDepth = 58;
  const waterRibbon = plane({
    width: 2.3,
    height: streamDepth,
    widthSegments: 10,
    heightSegments: 96,
  });
  waterRibbon.rotateX(-Math.PI / 2);
  waterRibbon.translate(0, 0, -streamDepth / 2 + 4);
  waterRibbon
    .moved(([x, , z]) => {
      const cx = brook(z) + x;
      const bed = height(brook(z), z);
      return [cx, bed + 0.24, z];
    })
    .computeNormals();
  let waterDeep = linear("#0e2038");
  let waterGlint = linear("#4a78a8");
  if (hour === "day") {
    waterDeep = linear("#245268");
    waterGlint = linear("#96c8d8");
  } else if (hour === "dusk") {
    waterDeep = linear("#38425e");
    waterGlint = linear("#d89068");
  }
  stream.solid(
    waterRibbon,
    (at) => {
      const ripple = fbm(at[0] * 1.4, at[2] * 0.55, knoll + 5);
      const edge = Math.min(1, Math.abs(at[0] - brook(at[2])) / 1.15);
      return blend(waterDeep, waterGlint, Math.max(0, ripple - 0.35) * 1.1 + edge * 0.25);
    },
    { finish: "metal" },
  );
  for (let z = 1; z > -30; z -= d.between(1.8, 3.2)) {
    const side = d.random() < 0.5 ? -1 : 1;
    const bx = brook(z) + side * d.between(0.85, 1.35);
    rock(d.piece([bx, height(bx, z) - 0.04, z]), {
      size: d.between(0.2, 0.45),
      colour: linear("#686870"),
      top: moss,
      tall: d.between(0.45, 0.8),
    });
  }
}

function mossyLog(piece: Piece) {
  const d = piece.diorama;
  const length = d.between(2, 3.4);
  piece.body.rotation.y = d.between(0, Math.PI);
  piece.solid(
    lumpy(
      cylinder({
        radiusTop: 0.26,
        radiusBottom: 0.34,
        height: length,
        radialSegments: 10,
        heightSegments: 6,
      }),
      0.14,
      { seed: d.roll(999), scale: 3.5 },
    ),
    linear("#5a4030"),
    { at: [0, 0.24, 0], turn: [0, 0, Math.PI / 2] },
  );
  for (let cushion = 0; cushion < 4; cushion++) {
    const along = d.between(-length * 0.35, length * 0.35);
    piece.solid(
      lumpy(icosahedron({ radius: d.between(0.2, 0.34), detail: 2 }), 0.24, {
        seed: d.roll(999),
        scale: 5,
      }),
      shade(linear("#4a7a34"), d.between(-0.2, 0.2)),
      { at: [along, 0.46, d.between(-0.1, 0.1)], size: [1.5, 0.42, 0.9] },
    );
  }
}

function fireflies(
  d: Diorama,
  { trail, height }: { trail: (z: number) => number; height: (x: number, z: number) => number },
) {
  const fireflyColour = linear("#d8ff6a");
  for (let index = 0; index < 16; index++) {
    const z = d.between(-20, 1);
    const x = trail(z) + d.between(-5.5, 5.5);
    const piece = d.piece([x, height(x, z) + d.between(0.45, 2.2), z]);
    const fly = piece.part();
    fly.glow(icosahedron({ radius: 0.015, detail: 0 }), [2.2, 2.6, 0.9]);
    const glowLight = d.pointLight([0, 0, 0], fireflyColour, {
      strength: 1.5,
      reach: 3.6,
      kind: "steady",
      piece: fly.hinge,
    });
    const baseStrength = glowLight.intensity;
    const glint = d.between(0, 20);
    const pace = d.between(0.85, 1.45);
    d.onPose((seconds) => {
      const t = seconds * 0.4 + glint;
      fly.hinge.position.set(
        Math.sin(t) * 0.55,
        Math.sin(t * 1.7) * 0.28,
        Math.cos(t * 0.8) * 0.45,
      );
      const pulse = Math.max(0, Math.sin(seconds * pace + glint * 3)) ** 2.2;
      glowLight.intensity = baseStrength * pulse;
      const size = 0.25 + pulse * 0.95;
      fly.body.scale.set(size, size, size);
    });
  }
}

export default function forest(d: Diorama, seed: string) {
  const hour = d.pick(HOURS);
  const season = d.pick(SEASONS);
  const { spec, mood } = outdoors(d, hour);
  d.light(hour === "day" ? { ...mood, haze: { ...mood.haze, colour: linear("#9cc0b4") } } : mood);
  sky(d, spec);
  const bend = d.between(2, 4) * (d.random() < 0.5 ? -1 : 1);
  const phase = d.between(0, 6);
  const trail = (z: number) => Math.sin(z * 0.07 + phase) * bend - Math.sin(phase) * bend;
  const brookSide = d.random() < 0.5 ? -1 : 1;
  const brook = (z: number) =>
    trail(z) + brookSide * (3.8 + Math.sin(z * 0.14 + phase * 1.3) * 1.4);
  const knoll = d.roll(9999);
  const height = (x: number, z: number) => {
    const off = Math.abs(x - trail(z));
    const toBrook = Math.abs(x - brook(z));
    const away = Math.min(1, Math.max(0, (off - 1.5) / 6));
    const channel = Math.max(0, 1 - toBrook / 1.55) ** 2 * 0.55;
    return relief([x, z], knoll, 0.5 + away * 1.1) + Math.max(0, off - 3) ** 1.3 * 0.08 - channel;
  };
  const grass = season.grass.map((hex) => linear(hex));
  const dirt = [linear("#8a6a44"), linear("#76583a")];
  const pebbleBank = linear("#5c5a52");
  const night = hour === "night" ? -0.6 : 0;
  ground(d, {
    height,
    far: FAR - 10,
    colour: (at) => {
      const off = Math.abs(at[0] - trail(at[2]));
      const toBrook = Math.abs(at[0] - brook(at[2]));
      const patch = fbm(at[0] * 0.18, at[2] * 0.18, knoll + 1);
      if (toBrook < 1.35 + patch * 0.35)
        return shade(blend(pebbleBank, dirt[1]!, patch * 0.5), night - 0.15);
      if (off < 1.1 + patch * 0.8) return shade(dirt[patch > 0.5 ? 0 : 1] ?? dirt[0]!, night);
      return shade(
        grass[Math.min(grass.length - 1, Math.floor(patch * grass.length * 1.2))] ?? grass[0]!,
        night,
      );
    },
  });
  woodlandStream(d, { brook, height, hour, knoll, moss: shade(grass[0]!, night) });
  const leaves = season.leaves.map((hex) => linear(hex));
  const pines = linear(season.pines);
  const ground_ = (x: number, z: number): Vec3 => [x, height(x, z) - 0.05, z];
  for (let z = 1; z > FAR; z -= d.between(1.6, 3)) {
    for (const side of [-1, 1]) {
      const near = z > -4;
      const x = trail(z) + side * (near ? d.between(6.5, 9) : d.between(3.5, 16));
      if (Math.abs(x - brook(z)) < 1.8) continue;
      const piece = d.piece(ground_(x, z));
      const kind = d.random();
      const size = near ? d.between(1.2, 1.5) : d.between(0.8, 1.3);
      if (kind < 0.4) oak(piece, { height: 7 * size, leaves: d.pick(leaves) });
      else if (kind < 0.72) pine(piece, { height: 8 * size, leaves: pines });
      else if (kind < 0.92) birch(piece, { height: 7 * size, leaves: shade(d.pick(leaves), 0.4) });
      else deadTree(piece, { height: 5 * size });
      const sway = d.between(0, 6);
      d.onPose((seconds) => {
        piece.body.rotation.z = Math.sin(seconds * 0.8 + sway) * 0.012;
      });
    }
  }
  for (let x = -60; x < 60; x += d.between(3, 6)) {
    const piece = d.piece(ground_(x, FAR - d.between(0, 6)));
    pine(piece, { height: d.between(9, 14), leaves: pines });
  }
  const blades = grass.map((tone) => shade(tone, -0.1 + night));
  for (let z = 2; z > -26; z -= 4) {
    for (let x = -14; x <= 14; x += 4) {
      meadow(d, [trail(z) + x + d.between(-1, 1), 0, z + d.between(-1, 1)], {
        spread: 4.5,
        count: z > -10 ? 70 : 40,
        colours: blades,
        height,
        keep: (gx, gz) =>
          Math.abs(gx - trail(gz)) > 1.3 + fbm(gx * 0.18, gz * 0.18, knoll + 1) * 0.8 &&
          Math.abs(gx - brook(gz)) > 1.35,
      });
    }
  }
  const blooms =
    season === SEASONS[0]
      ? ["#f0d85a", "#c888e8", "#e86858", "#f4efe0"].map((hex) => linear(hex))
      : ["#e88830", "#d44828", "#f0c048", "#a83828"].map((hex) => linear(hex));
  for (let index = 0; index < 34; index++) {
    const z = d.between(FAR * 0.6, 3);
    const side = d.random() < 0.5 ? -1 : 1;
    const x = trail(z) + side * d.between(1.5, 6.2);
    const piece = d.piece(ground_(x, z));
    const roll = d.random();
    if (roll < 0.32)
      fern(piece, [0, 0, 0], { colour: shade(d.pick(grass), -0.2), size: d.between(0.8, 1.4) });
    else if (roll < 0.54) {
      for (let blade = 0; blade < 4; blade++)
        tuft(piece, [d.between(-0.5, 0.5), 0, d.between(-0.4, 0.4)], {
          colour: d.pick(grass),
          size: 1.4,
        });
      for (let dab = 0; dab < 5; dab++) {
        piece.solid(
          icosahedron({ radius: d.between(0.035, 0.065), detail: 0 }),
          shade(d.pick(blooms), night * 0.6),
          { at: [d.between(-0.55, 0.55), d.between(0.18, 0.42), d.between(-0.45, 0.45)] },
        );
      }
    } else if (roll < 0.72)
      rock(piece, {
        size: d.between(0.3, 0.75),
        colour: linear("#7a7480"),
        top: linear("#6a9a44"),
      });
    else if (roll < 0.88) mossyLog(piece);
    else {
      for (let cap = 0; cap < 4; cap++) {
        mushroom(piece, [d.between(-0.3, 0.3), 0, d.between(-0.3, 0.3)], {
          cap: hour === "night" ? linear("#6ae0c8") : linear("#c8382a"),
          size: d.between(0.8, 1.6),
          glows: hour === "night",
        });
      }
    }
  }
  if (hour !== "night") {
    const ray = hour === "day" ? linear("#5a6040") : linear("#6a4020");
    const slant = d.between(0.25, 0.45) * (d.random() < 0.5 ? -1 : 1);
    for (let index = 0; index < 4; index++) {
      const z = d.between(-30, -6);
      const piece = d.piece([trail(z) + d.between(-5, 5), 0, z]);
      shaft(piece, {
        at: [0, 7, 0],
        width: d.between(1.4, 2.6),
        long: 16,
        colour: ray,
        turn: [0, 0, slant],
      });
    }
  }
  if (hour === "night") fireflies(d, { trail, height });
  const spot = (z: number, across = d.between(-1.1, 1.1)): Vec3 => {
    const at = z + d.between(-0.6, 0.6);
    return ground_(trail(at) + across, at);
  };
  strays(d, () => spot(-10 - d.random() * 6), { soil: true });
  d.aside = [0.2, 1.5];
  d.third = 0.33;
  party(d, [spot(-0.6, -1), spot(-2.4, 1), spot(-4.8, -0.6), spot(-7.2, 0.8)], {
    daylight: hour === "day",
    seed,
    scouts: Array.from({ length: 12 }, () => {
      const z = d.between(-28, -9);
      return [trail(z) + d.between(-3, 3), d.between(1.2, 3.6), z] as Vec3;
    }),
  });
}
