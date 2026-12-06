/* eslint-disable @typescript-eslint/no-magic-numbers */
import {
  CatmullRomCurve3,
  ConeGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from "three/webgpu";
import { burstAt } from "./diorama";
import { halo, heat } from "./fire";
import { blend, linear, shade } from "./kit";
import type { Piece, Vec3 } from "./kit";

/*
 * A dragon curled on its hoard: a long body coiling round from the tail to
 * the neck, scales darker along the back and paler on the belly, a ridge of
 * spines, folded wings, a horned head raised towards the party, and every
 * eight seconds a burst of fire from its jaws.
 */

const HIDES: [string, string, string][] = [
  ["#7a2626", "#c8804a", "#2a1a1a"],
  ["#2a5a3a", "#b8a860", "#1a2a1e"],
  ["#3a3a6a", "#9a8ab0", "#1a1a2e"],
  ["#6a5a2a", "#d8c07a", "#2a241a"],
];

/** A tube along `curve` whose radius runs from `from` at its start to `to` at its end. */
function tapered(curve: CatmullRomCurve3, [from, to]: [number, number], swell = 0) {
  const [segments, around] = [90, 10];
  const geometry = new TubeGeometry(curve, segments, 1, around, false);
  const position = geometry.getAttribute("position");
  const centre = new Vector3();
  const point = new Vector3();
  for (let index = 0; index < position.count; index++) {
    const along = Math.floor(index / (around + 1)) / segments;
    curve.getPointAt(along, centre);
    const radius = from + (to - from) * along + Math.sin(along * Math.PI) * swell;
    point.fromBufferAttribute(position, index).sub(centre).multiplyScalar(radius).add(centre);
    position.setXYZ(index, point.x, point.y, point.z);
  }
  return geometry;
}

/** A folded wing: a membrane between long fingers, held close against the body. */
function wing(piece: Piece, [membrane, bone]: [Vec3, Vec3], side: -1 | 1) {
  const shape = new Shape();
  shape.moveTo(0, 0);
  shape.lineTo(1.2, 2.6);
  shape.quadraticCurveTo(1.6, 1.6, 2.6, 1.9);
  shape.quadraticCurveTo(2.6, 1, 3.4, 0.9);
  shape.quadraticCurveTo(2.8, 0.2, 3.2, -0.4);
  shape.quadraticCurveTo(1.6, -0.2, 0, 0);
  const geometry = new ShapeGeometry(shape, 6);
  piece.solid(
    geometry,
    (at) => blend(membrane, shade(membrane, -0.6), Math.min(1, Math.abs(at.y) * 0.25)),
    {
      at: [side * 0.6, 1.7, 0],
      turn: [0.2, side === 1 ? 0.5 : Math.PI - 0.5, 0.6 * side],
      size: 1.1,
    },
  );
  for (const [x, y] of [
    [1.2, 2.6],
    [2.6, 1.9],
    [3.4, 0.9],
  ] as const) {
    piece.solid(new ConeGeometry(0.06, Math.hypot(x, y), 4), bone, {
      at: [side * 0.6, 1.7, 0],
      turn: [0.2, side === 1 ? 0.5 : Math.PI - 0.5, 0.6 * side - Math.atan2(x, y)],
      size: 1.1,
    });
  }
}

/** The dragon, its body coiled round `piece`'s origin, its head towards +z. Returns where its jaws are. */
export default function dragon(piece: Piece): Vec3 {
  const d = piece.diorama;
  const [hide, belly, dark] = d.pick(HIDES).map((hex) => linear(hex));
  if (!hide || !belly || !dark) return [0, 0, 0];
  const scaled = (at: { y: number }, low: number) =>
    blend(belly, hide, Math.min(1, Math.max(0, (at.y - low) * 0.9 + 0.3)));
  // From the tail's tip, round behind, to the shoulders.
  const coil = new CatmullRomCurve3([
    new Vector3(3.6, 0.2, 2.4),
    new Vector3(4.4, 0.3, 0),
    new Vector3(3, 0.5, -2.6),
    new Vector3(0, 0.8, -3.4),
    new Vector3(-3, 0.9, -2.2),
    new Vector3(-3.4, 1.1, 0.4),
    new Vector3(-1.6, 1.4, 1.4),
  ]);
  piece.solid(tapered(coil, [0.12, 1.3], 0.3), (at) => scaled(at, 0.6));
  // The neck, rising and turning towards the viewer, and the head on it.
  const neckCurve = new CatmullRomCurve3([
    new Vector3(-1.6, 1.4, 1.4),
    new Vector3(-0.6, 2.6, 2),
    new Vector3(0, 3.4, 2.6),
    new Vector3(0.2, 3.6, 3.4),
  ]);
  const breathing = piece.part();
  breathing.solid(tapered(neckCurve, [1.2, 0.5]), (at) => scaled(at, 2.4));
  const head = breathing.part([0.2, 3.6, 3.4]);
  head.solid(new SphereGeometry(0.62, 14, 10), hide, { size: [1, 0.8, 1.1] });
  head.solid(new ConeGeometry(0.46, 1.5, 8), hide, {
    at: [0, -0.08, 0.9],
    turn: [Math.PI / 2, 0, 0],
    size: [1.1, 1, 0.7],
  });
  head.solid(new ConeGeometry(0.38, 1.3, 8), belly, {
    at: [0, -0.34, 0.8],
    turn: [Math.PI / 2 + 0.12, 0, 0],
    size: [1, 1, 0.5],
  });
  for (const side of [-1, 1]) {
    head.solid(new ConeGeometry(0.12, 1.3, 6), dark, {
      at: [side * 0.34, 0.5, -0.5],
      turn: [-1.1, 0, side * 0.35],
    });
    head.solid(new ConeGeometry(0.07, 0.6, 5), dark, {
      at: [side * 0.48, 0.2, -0.3],
      turn: [-1.3, 0, side * 0.9],
    });
    head.glow(new SphereGeometry(0.08, 8, 6), linear("#ffd04a"), {
      at: [side * 0.32, 0.16, 0.42],
      size: [1, 0.5, 1],
    });
    head.solid(new ConeGeometry(0.05, 0.2, 4), linear("#f0e8d0"), {
      at: [side * 0.22, -0.42, 1.2],
      turn: [Math.PI, 0, 0],
    });
  }
  // Spines down the back, from the head to the tail.
  for (let index = 0; index < 26; index++) {
    const along = index / 25;
    const onNeck = along < 0.25;
    const at = onNeck
      ? neckCurve.getPointAt(1 - along * 4)
      : coil.getPointAt(1 - (along - 0.25) / 0.75);
    const tall = onNeck ? 0.45 : 0.75 * (1 - along) + 0.15;
    (onNeck ? breathing : piece).solid(new ConeGeometry(tall * 0.35, tall, 10, 2), dark, {
      at: [at.x, at.y + (onNeck ? 0.5 : 1.1 * (1 - along) + 0.15), at.z],
      size: [0.4, 1, 1],
      turn: [-0.4, 0, 0],
    });
  }
  // The forelegs, planted in the gold, and the wings folded over the coil.
  for (const side of [-1, 1] as const) {
    piece.solid(
      tapered(
        new CatmullRomCurve3([
          new Vector3(-1.4 + side * 0.9, 1.4, 1.2),
          new Vector3(-1.2 + side * 1.2, 0.6, 1.8),
          new Vector3(-1.2 + side * 1.3, 0, 2.2),
        ]),
        [0.45, 0.25],
      ),
      hide,
    );
    for (const claw of [-1, 0, 1])
      piece.solid(new ConeGeometry(0.06, 0.3, 4), linear("#e8dcc0"), {
        at: [-1.2 + side * 1.3 + claw * 0.14, 0.05, 2.45],
        turn: [Math.PI / 2, 0, 0],
      });
    wing(piece, [shade(hide, -0.3), dark], side);
  }
  // Smoke curling from the nostrils between bursts, and the bursts of fire.
  const fire = head.part([0, -0.2, 1.7]);
  // Layers of fire, the hottest innermost, each cooling and thinning towards its end.
  const tongues: [number, number, number][] = [
    [0.9, 5, 0.35],
    [0.6, 4.2, 0.5],
    [0.35, 3.2, 0.7],
    [0.15, 2, 0.95],
  ];
  for (const [radius, long, hottest] of tongues) {
    fire.sheen(
      new ConeGeometry(radius, long, 16, 8, true),
      (at) => heat(hottest * (1 - Math.max(0, at.z) / long) ** 0.6),
      { at: [0, 0, long / 2], turn: [-Math.PI / 2, 0, 0] },
    );
  }
  for (let puff = 0; puff < 6; puff++) {
    fire.sheen(halo(d.between(0.6, 1), heat(0.45), 1.4), "own", {
      at: [d.between(-0.6, 0.6), d.between(-0.4, 0.4), d.between(3, 5)],
    });
  }
  d.onPose((seconds) => {
    const burst = burstAt(seconds);
    const roaring = Math.max(0, (burst - 0.08) / 0.92);
    fire.body.scale.set(
      0.3 + roaring * 0.7 + Math.sin(seconds * 31) * 0.04 * roaring,
      0.3 + roaring * 0.7,
      Math.max(0.001, roaring),
    );
    fire.body.visible = roaring > 0.02;
    // Breathing in before the burst, then rearing with it.
    head.body.rotation.x = -0.25 * roaring + Math.sin(seconds * 0.8) * 0.03;
    breathing.body.scale.setScalar(1 + Math.sin(seconds * 0.8) * 0.015);
  });
  return [0.2, 3.4, 5.6];
}
