/* eslint-disable @typescript-eslint/no-magic-numbers */
import { icosahedron } from "./polyhedra";
import { box, cone, cylinder, plane, sphere } from "./solids";
import type { Diorama } from "./diorama";
import { linear } from "./kit";
import type { Vec3 } from "./kit";

/*
 * Sparse narrative beats that break steady-state loops during a 30-second
 * stay: a flock of bats or birds flushing from cover, a shooting star across
 * a night sky, a distant silhouette crossing a ridge or gliding overhead, and
 * loose snow or stones sloughing off a ledge.
 */

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** A flock of bats or birds that flushes out of `at` once per stay, banking across the view. */
export function flushingFlock(
  d: Diorama,
  {
    at,
    kind = "birds",
    colour = kind === "bats" ? linear("#161420") : linear("#262834"),
    count = 6,
  }: { at: Vec3; kind?: "bats" | "birds"; colour?: Vec3; count?: number },
) {
  const side = d.random() < 0.5 ? -1 : 1;
  const period = d.between(26, 36);
  const offset = d.between(0, period);
  const duration = d.between(4.5, 6.5);
  const root = d.piece(at);

  const flyers = Array.from({ length: count }, (_, index) => {
    const flyer = root.part();
    const span = kind === "bats" ? d.between(0.26, 0.4) : d.between(0.32, 0.52);
    flyer.solid(sphere({ radius: span * 0.14, widthSegments: 6, heightSegments: 5 }), colour, {
      size: [0.8, 0.7, 1.8],
    });
    const leftWing = flyer.part([-span * 0.1, 0, 0]);
    const rightWing = flyer.part([span * 0.1, 0, 0]);
    const wingShape = plane({ width: span * 0.75, height: span * 0.34 });
    wingShape.rotateX(-Math.PI / 2);
    leftWing.solid(wingShape, colour, { at: [-span * 0.36, 0, 0] });
    rightWing.solid(wingShape, colour, { at: [span * 0.36, 0, 0] });
    return {
      flyer,
      leftWing,
      rightWing,
      delay: index * d.between(0.08, 0.18),
      spread: [d.between(-1.4, 1.4), d.between(-0.5, 1.2), d.between(-1.2, 1.2)] as Vec3,
      flapRate: kind === "bats" ? d.between(15, 20) : d.between(10, 14),
      flapPhase: d.between(0, 6),
    };
  });

  d.onPose((seconds) => {
    const cycle = (seconds + offset) % period;
    const active = cycle < duration + 1.4;
    root.body.visible = active;
    if (!active) return;
    for (const item of flyers) {
      const t = (cycle - item.delay) / duration;
      const shown = t > 0 && t < 1;
      item.flyer.body.visible = shown;
      if (!shown) continue;
      const arc = Math.sin(t * Math.PI);
      const x = side * t * 18 + item.spread[0] * (0.3 + t);
      const y = t * 5.2 + arc * 2.1 + item.spread[1] * t;
      const z = (kind === "bats" ? 8 : -6) * t + item.spread[2];
      item.flyer.hinge.position.set(x, y, z);
      item.flyer.body.rotation.set(-0.18, side > 0 ? 0.9 : -0.9, -side * 0.28);
      const flap = Math.sin(seconds * item.flapRate + item.flapPhase) * 0.75;
      item.leftWing.body.rotation.z = flap;
      item.rightWing.body.rotation.z = -flap;
    }
  });
}

/** A bright shooting star streaking across a clear night sky once per stay. */
export function shootingStar(d: Diorama, { horizon = 0 }: { horizon?: number } = {}) {
  const sky = d.skyPiece();
  const side = d.random() < 0.5 ? -1 : 1;
  const startX = side * d.between(8, 38);
  const startY = horizon + d.between(32, 54);
  const part = sky.part([startX, startY, -75]);
  const length = d.between(5, 8.5);
  part.sheen(cone({ radius: 0.14, height: length, radialSegments: 5 }), linear("#fff4d8"), {
    turn: [0, 0, side * 1.12],
  });
  sky.finish();
  const period = d.between(24, 34);
  const offset = d.between(0, period);
  const duration = 1.15;
  d.onPose((seconds) => {
    const t = ((seconds + offset) % period) / duration;
    const shown = t >= 0 && t <= 1;
    part.body.visible = shown;
    if (!shown) return;
    part.hinge.position.set(startX - side * t * 34, startY - t * 18, -75);
    const fade = Math.sin(clamp01(t) * Math.PI);
    part.body.scale.set(fade, fade, 1);
  });
}

/** A distant silhouette — a winged shadow or lone traveller — crossing from `from` to `to` once per stay. */
export function distantSilhouette(
  d: Diorama,
  {
    from,
    to,
    kind = "wing",
    colour = linear("#0d0e18"),
  }: { from: Vec3; to: Vec3; kind?: "figure" | "wing"; colour?: Vec3 },
) {
  const piece = d.piece(from);
  const mover = piece.part();
  let leftWing: ReturnType<typeof mover.part> | undefined;
  let rightWing: ReturnType<typeof mover.part> | undefined;
  if (kind === "wing") {
    mover.solid(sphere({ radius: 0.3, widthSegments: 8, heightSegments: 6 }), colour, {
      size: [0.8, 0.5, 2.4],
    });
    const blade = plane({ width: 2.2, height: 0.85 });
    blade.rotateX(-Math.PI / 2);
    leftWing = mover.part([-0.25, 0, 0]);
    rightWing = mover.part([0.25, 0, 0]);
    leftWing.solid(blade, colour, { at: [-1.05, 0, 0] });
    rightWing.solid(blade, colour, { at: [1.05, 0, 0] });
  } else {
    mover.solid(
      cylinder({ radiusTop: 0.18, radiusBottom: 0.34, height: 1.45, radialSegments: 10 }),
      colour,
      { at: [0, 0.72, 0] },
    );
    mover.solid(sphere({ radius: 0.16, widthSegments: 8, heightSegments: 6 }), colour, {
      at: [0, 1.58, 0],
    });
  }
  const period = d.between(28, 38);
  const offset = d.between(0, period);
  const duration = kind === "wing" ? d.between(7, 10) : d.between(9, 13);
  const heading = Math.atan2(to[0] - from[0], to[2] - from[2]);

  d.onPose((seconds) => {
    const t = ((seconds + offset) % period) / duration;
    const shown = t >= 0 && t <= 1;
    mover.body.visible = shown;
    if (!shown) return;
    const x = (to[0] - from[0]) * t;
    const y =
      (to[1] - from[1]) * t +
      (kind === "wing"
        ? Math.sin(t * Math.PI * 2) * 0.6
        : Math.abs(Math.sin(seconds * 5.2)) * 0.08);
    const z = (to[2] - from[2]) * t;
    mover.hinge.position.set(x, y, z);
    mover.body.rotation.y = heading;
    if (leftWing && rightWing) {
      const flap = Math.sin(seconds * 3.8) * 0.42;
      leftWing.body.rotation.z = flap;
      rightWing.body.rotation.z = -flap;
    }
  });
}

/** Loose pebbles or snow clumps sloughing off a high ledge or branch once per stay. */
export function fallingDebris(
  d: Diorama,
  {
    at,
    colour = linear("#9aa4b4"),
    count = 8,
    drop = 5,
  }: { at: Vec3; colour?: Vec3; count?: number; drop?: number },
) {
  const piece = d.piece(at);
  const chunks = Array.from({ length: count }, () => {
    const chunk = piece.part();
    const r = d.between(0.035, 0.09);
    chunk.solid(
      d.random() < 0.5
        ? icosahedron({ radius: r, detail: 0 })
        : box({ width: r * 1.4, height: r, depth: r * 1.2 }),
      colour,
    );
    return {
      chunk,
      delay: d.between(0, 0.55),
      vx: d.between(-0.6, 0.6),
      vz: d.between(-0.4, 0.4),
      spin: d.between(-4, 4),
    };
  });
  const period = d.between(22, 32);
  const offset = d.between(0, period);
  const duration = 2.1;

  d.onPose((seconds) => {
    const cycle = (seconds + offset) % period;
    const active = cycle < duration + 0.7;
    piece.body.visible = active;
    if (!active) return;
    for (const item of chunks) {
      const t = (cycle - item.delay) / duration;
      const shown = t > 0 && t < 1;
      item.chunk.body.visible = shown;
      if (!shown) continue;
      item.chunk.hinge.position.set(item.vx * t * 1.6, -drop * t * t, item.vz * t * 1.6);
      item.chunk.body.rotation.set(seconds * item.spin, seconds * item.spin * 0.7, 0);
      const fade = 1 - clamp01((t - 0.75) / 0.25);
      item.chunk.body.scale.set(fade, fade, fade);
    }
  });
}
