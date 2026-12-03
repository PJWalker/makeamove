/* eslint-disable @typescript-eslint/no-magic-numbers */
import { palette } from "./sculpt";
import type { Sculptor } from "./sculpt";
import { add, cross, hex, MOTION, normalize, scale, sub } from "./splat";
import type { Vec3 } from "./splat";

/*
 * A dragon on its hoard: coiled round on itself, tail wrapped about, wings
 * folded along its back. Asleep, its head lies on the gold towards whoever
 * comes in, smoke curling from its nostrils, perhaps one eye open. Awake, it
 * rears its head and breathes fire, acid or frost at them. Each has its own
 * colours and size, and lies its own way round.
 */

const HIDES = [
  { scales: hex("#6a1a14"), belly: hex("#b0743a"), wing: hex("#3a1010") },
  { scales: hex("#1e4a26"), belly: hex("#a0a050"), wing: hex("#14301a") },
  { scales: hex("#1a1a22"), belly: hex("#4a4048"), wing: hex("#101016") },
  { scales: hex("#1e3a6a"), belly: hex("#8aa0b0"), wing: hex("#142444") },
  { scales: hex("#7a5a24"), belly: hex("#c8a860"), wing: hex("#4a3418") },
];
const HORN = palette(["#c8b890", "#a89878"]);
const EYE: Vec3 = [1.6, 0.9, 0.15];
/** What an awake dragon breathes: its colour, and the light it throws. */
const BREATHS = [
  { colour: [1.6, 0.6, 0.12] as Vec3, light: scale([1, 0.4, 0.1], 3) },
  { colour: [0.55, 1.5, 0.2] as Vec3, light: scale([0.4, 1, 0.15], 2.4) },
  { colour: [0.7, 1, 1.6] as Vec3, light: scale([0.5, 0.75, 1], 2.6) },
];

export interface Lair {
  /** Where it lies, the middle of its coil, on the floor of the lair. */
  at: Vec3;
  /** How far it's turned from facing the viewer, in radians. */
  turn: number;
  size: number;
  /** Who it's awake and breathing at, if anyone. */
  prey?: Vec3 | undefined;
}

/** Where its light is, and what colour. */
export interface Breath {
  at: Vec3;
  colour: Vec3;
  reach: number;
  bursting?: boolean;
}

/** A point along a spine of points, `t` of the way, and which way it runs there. */
function along(spine: readonly Vec3[], t: number): [Vec3, Vec3] {
  const place = Math.min(spine.length - 1.001, Math.max(0, t * (spine.length - 1)));
  const index = Math.floor(place);
  const from = spine[index] ?? [0, 0, 0];
  const to = spine[index + 1] ?? from;
  return [add(from, scale(sub(to, from), place - index)), normalize(sub(to, from))];
}

/** Lays the dragon down; returns the light of its breath, smouldering or blazing. */
export function dragon(sculpt: Sculptor, { at, turn, size, prey }: Lair): Breath {
  const { random, pick, tube, ellipsoid, patch, speck } = sculpt;
  // Lit from far off, so painted a little brighter than its hide really is.
  const hide = pick(HIDES);
  const scales = scale(hide.scales, 1.5);
  const belly = scale(hide.belly, 1.5);
  const wing = scale(hide.wing, 1.5);
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const place = ([x, y, z]: Vec3): Vec3 => add(at, scale([x * c + z * s, y, z * c - x * s], size));
  const curl = random() < 0.5 ? -1 : 1;
  const coil = (angle: number, radius: number, high: number): Vec3 => [
    Math.cos(angle) * radius * curl,
    high,
    Math.sin(angle) * radius,
  ];

  // The spine, from the tip of the tail round the coil to the base of the neck.
  const spine: Vec3[] = [];
  const thickness: number[] = [];
  // Not quite a full turn, so it reads as a body curled round, not a ring.
  const turns = 1.5 + random() * 0.4;
  for (let index = 0; index <= 40; index++) {
    const t = index / 40;
    const angle = Math.PI * (0.5 + turns * t);
    const radius = 4.2 - 2.2 * t;
    const thick =
      t < 0.45 ? 0.05 + (t / 0.45) * 0.4 : 0.45 + Math.sin(((t - 0.45) / 0.55) * Math.PI) * 0.15;
    // The tail lies flat; the body rises in a hump towards the shoulders.
    spine.push(coil(angle, radius, thick * 0.75 + Math.sin(t * Math.PI) * 0.5));
    thickness.push(thick);
  }
  const shoulder = spine.at(-1) ?? [0, 0, 0];
  const head: Vec3 = prey
    ? [curl * (0.2 + random() * 0.4), 1.7 + random() * 0.5, 3.1 + random() * 0.4]
    : [curl * (0.6 + random() * 0.8), 0.38, 3 + random() * 0.6];
  const crest = add(scale(add(shoulder, head), 0.5), [0, (prey ? 1.4 : 0.9) + random() * 0.4, 0]);
  for (let index = 1; index <= 10; index++) {
    const t = index / 10;
    const u = 1 - t;
    spine.push(add(add(scale(shoulder, u * u), scale(crest, 2 * u * t)), scale(head, t * t)));
    thickness.push(0.62 - t * 0.34);
  }

  for (let index = 0; index + 1 < spine.length; index++) {
    const [from, to] = [spine[index] ?? head, spine[index + 1] ?? head];
    const [thick, next] = [thickness[index] ?? 0.3, thickness[index + 1] ?? 0.3];
    tube(place(from), place(to), [thick * size, next * size], scales, {
      vary: 0.22,
      folds: 9,
      motion: MOTION.idle,
      phase: 0.4,
    });
    if (index % 2 === 0 && index > 4) {
      const ridge = add(from, [0, thick * 0.95, 0]);
      tube(
        place(ridge),
        place(add(ridge, [0, 0.08 + thick * 0.25, -0.12])),
        [thick * 0.16 * size, 0.003],
        wing,
        {
          motion: MOTION.idle,
          phase: 0.4,
        },
      );
    }
  }
  // The belly showing down the front of the neck.
  for (let index = 41; index + 1 < spine.length; index++) {
    const [from, to] = [spine[index] ?? head, spine[index + 1] ?? head];
    const low = (thickness[index] ?? 0.3) * 0.55;
    tube(
      place(add(from, [0, -low, 0.12])),
      place(add(to, [0, -low, 0.12])),
      [low * size, low * 0.9 * size],
      belly,
      {
        vary: 0.15,
        folds: 14,
      },
    );
  }

  // The head: skull, a long snout, the jaw beneath, and horns swept back.
  const [, forward] = along(spine, 1);
  const side = normalize(cross(forward, [0, 1, 0]));
  ellipsoid(place(head), [0.4 * size, 0.34 * size, 0.4 * size], scales, { vary: 0.2 });
  const snout = add(head, scale(forward, 0.75));
  tube(place(head), place(snout), [0.27 * size, 0.13 * size], scales, { folds: 8, vary: 0.2 });
  tube(
    place(add(head, [0, -0.14, 0])),
    place(add(snout, [0, -0.1, 0])),
    [0.2 * size, 0.09 * size],
    belly,
  );
  for (const flank of [-1, 1]) {
    const root = add(head, add(scale(side, flank * 0.17), [0, 0.2, -0.08]));
    const bend = add(
      root,
      add(scale(side, flank * 0.18), add(scale(forward, -0.45), [0, 0.25, 0])),
    );
    const tip = add(bend, add(scale(forward, -0.45), [0, -0.05, 0]));
    tube(place(root), place(bend), [0.07 * size, 0.045 * size], pick(HORN));
    tube(place(bend), place(tip), [0.045 * size, 0.004], pick(HORN));
    const eye = place(
      add(head, add(scale(side, flank * 0.27), add(scale(forward, 0.12), [0, 0.1, 0]))),
    );
    if (prey || random() < 0.3) {
      speck(eye, [0.05 * size, 0.022 * size, 0.05 * size], EYE, 0.9);
    } else {
      ellipsoid(eye, [0.05 * size, 0.012 * size, 0.05 * size], wing);
      // Sleeping dragon occasionally blinks one golden eye open to watch the party.
      if (flank === 1) {
        speck(eye, [0.055 * size, 0.024 * size, 0.055 * size], EYE, 0.95, {
          motion: MOTION.blink,
          phase: random(),
        });
      }
    }
  }
  const nostrils = place(add(snout, scale(forward, 0.05)));
  if (prey) return breathe(sculpt, { jaw: [head, snout], place, size, prey, belly });
  for (let index = 0; index < 50; index++) {
    speck(nostrils, 0.08 * size, [0.05, 0.045, 0.045], 0.12, {
      motion: MOTION.smoke,
      phase: random(),
      lit: true,
    });
  }
  speck(nostrils, 0.25 * size, [0.3, 0.08, 0.02], 0.4);

  // Wings folded along the back: bones fanned out from the shoulder, and the skin between them.
  const [wingRoot] = along(spine, 0.86);
  for (const flank of [-1, 1]) {
    const root = add(wingRoot, [flank * 0.35 * curl, 0.75, 0]);
    const bones = [0, 1, 2, 3].map((bone): Vec3 =>
      add(root, [flank * (0.6 + bone * 0.25) * curl, 0.5 - bone * 0.35, -1.4 - bone * 0.55]),
    );
    const elbow = add(root, [flank * 0.3 * curl, 0.9, -0.3]);
    tube(place(root), place(elbow), [0.1 * size, 0.07 * size], scales);
    for (const tip of bones) tube(place(elbow), place(tip), [0.05 * size, 0.012 * size], wing);
    for (let bone = 0; bone + 1 < bones.length; bone++) {
      const [first, second] = [
        sub(bones[bone] ?? elbow, elbow),
        sub(bones[bone + 1] ?? elbow, elbow),
      ];
      const facing = normalize(cross(first, second));
      for (let index = 0; index < 260; index++) {
        let [u, v] = [random(), random()];
        if (u + v > 1) [u, v] = [1 - u, 1 - v];
        const point = add(elbow, add(scale(first, u), scale(second, v)));
        patch(
          place(point),
          facing,
          first,
          [0.12 * size, 0.04 * size],
          scale(wing, 0.8 + random() * 0.4),
          0.8,
          0.4,
          MOTION.idle,
        );
      }
    }
  }

  // Forelegs out in front, claws in the gold.
  const [chest] = along(spine, 0.93);
  for (const flank of [-1, 1]) {
    const hip = add(chest, add(scale(side, flank * 0.55), [0, -0.1, 0]));
    const paw = add(hip, add(scale(forward, 0.9), add(scale(side, flank * 0.25), [0, -0.45, 0])));
    tube(place(hip), place(paw), [0.24 * size, 0.13 * size], scales, { folds: 6 });
    ellipsoid(place(paw), [0.18 * size, 0.1 * size, 0.2 * size], scales);
    for (let claw = -1; claw <= 1; claw++) {
      const root = add(paw, add(scale(forward, 0.16), scale(side, claw * 0.08)));
      tube(
        place(root),
        place(add(root, add(scale(forward, 0.14), [0, -0.08, 0]))),
        [0.025 * size, 0.002],
        pick(HORN),
      );
    }
  }
  return { at: add(nostrils, [0, 0.2, 0]), colour: scale([1, 0.35, 0.08], 2.2), reach: 7 };
}

/** The jaw hanging open, and a blast of fire, acid or frost from it at `prey`; returns its light. */
function breathe(
  sculpt: Sculptor,
  {
    jaw: [head, snout],
    place,
    size,
    prey,
    belly,
  }: { jaw: [Vec3, Vec3]; place: (p: Vec3) => Vec3; size: number; prey: Vec3; belly: Vec3 },
): Breath {
  const { random, spread, pick, tube, speck } = sculpt;
  const { colour, light } = pick(BREATHS);
  tube(
    place(add(head, [0, -0.2, 0])),
    place(add(snout, [0, -0.55, 0])),
    [0.18 * size, 0.08 * size],
    belly,
  );
  const mouth = place(add(snout, [0, -0.2, 0]));
  const heading = sub(prey, mouth);
  for (let index = 0; index < 700; index++) {
    speck(
      add(mouth, [spread(0.08), spread(0.08), spread(0.08)]),
      0.07 * size,
      scale(colour, 0.25 + random() * 0.25),
      0.7,
      { motion: MOTION.breath, phase: random(), heading },
    );
  }
  speck(mouth, 0.3 * size, scale(colour, 0.6), 0.8);
  return { at: add(mouth, scale(heading, 0.45)), colour: light, reach: 11, bursting: true };
}
