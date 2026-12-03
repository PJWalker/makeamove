/* eslint-disable @typescript-eslint/no-magic-numbers */
import { paintedBoulder, paintedRibbon, paintedTube } from "./envSculpt";
import { palette } from "./sculpt";
import type { Sculptor } from "./sculpt";
import { add, cross, hex, MOTION, normalize, scale, sub } from "./splat";
import type { Vec3 } from "./splat";

/*
 * A dragon on its hoard: coiled round on itself, tail wrapped about, wings
 * folded along its back. Sculpted with form-aligned scale rows, dorsal crest
 * plates, taut ribbed wing membranes, horned skull and clawed forelegs.
 */

const HIDES = [
  { scales: hex("#6a1a14"), belly: hex("#b0743a"), wing: hex("#3a1010") },
  { scales: hex("#1e4a26"), belly: hex("#a0a050"), wing: hex("#14301a") },
  { scales: hex("#1a1a22"), belly: hex("#4a4048"), wing: hex("#101016") },
  { scales: hex("#1e3a6a"), belly: hex("#8aa0b0"), wing: hex("#142444") },
  { scales: hex("#7a5a24"), belly: hex("#c8a860"), wing: hex("#4a3418") },
];
const HORN = palette(["#c8b890", "#a89878"]);
const EYE: Vec3 = [1.8, 1, 0.18];
const BREATHS = [
  { colour: [1.6, 0.6, 0.12] as Vec3, light: scale([1, 0.4, 0.1], 3) },
  { colour: [0.55, 1.5, 0.2] as Vec3, light: scale([0.4, 1, 0.15], 2.4) },
  { colour: [0.7, 1, 1.6] as Vec3, light: scale([0.5, 0.75, 1], 2.6) },
];

export interface Lair {
  at: Vec3;
  turn: number;
  size: number;
  prey?: Vec3 | undefined;
}

export interface Breath {
  at: Vec3;
  colour: Vec3;
  reach: number;
  bursting?: boolean;
}

function along(spine: readonly Vec3[], t: number): [Vec3, Vec3] {
  const place = Math.min(spine.length - 1.001, Math.max(0, t * (spine.length - 1)));
  const index = Math.floor(place);
  const from = spine[index] ?? [0, 0, 0];
  const to = spine[index + 1] ?? from;
  return [add(from, scale(sub(to, from), place - index)), normalize(sub(to, from))];
}

interface WingSpec {
  wingRoot: Vec3;
  curl: number;
  size: number;
  scales: Vec3;
  wing: Vec3;
  place: (p: Vec3) => Vec3;
}

/** Folded leathery wings: crisp finger bones and taut scalloped membrane fans. */
function dragonWings(sculpt: Sculptor, { wingRoot, curl, size, scales, wing, place }: WingSpec) {
  const { random, patch } = sculpt;
  for (const flank of [-1, 1]) {
    const root = add(wingRoot, [flank * 0.35 * curl, 0.75, 0]);
    const bones = [0, 1, 2, 3].map((bone): Vec3 =>
      add(root, [flank * (0.62 + bone * 0.26) * curl, 0.52 - bone * 0.36, -1.4 - bone * 0.55]),
    );
    const elbow = add(root, [flank * 0.3 * curl, 0.92, -0.3]);
    paintedTube(sculpt, {
      from: place(root),
      to: place(elbow),
      radii: [0.11 * size, 0.075 * size],
      colour: scales,
      rings: 3,
      columns: 4,
    });
    for (const tip of bones) {
      paintedTube(sculpt, {
        from: place(elbow),
        to: place(tip),
        radii: [0.055 * size, 0.014 * size],
        colour: wing,
        rings: 4,
        columns: 2,
      });
    }
    for (let bone = 0; bone + 1 < bones.length; bone++) {
      const [first, second] = [
        sub(bones[bone] ?? elbow, elbow),
        sub(bones[bone + 1] ?? elbow, elbow),
      ];
      const facing = normalize(cross(first, second));
      const chord = normalize(sub(second, first));
      for (let r = 0; r < 5; r++) {
        const rad = (r + 0.5) / 5;
        const cols = Math.max(2, Math.round(rad * 6));
        for (let k = 0; k < cols; k++) {
          const frac = (k + 0.5) / cols;
          const point = add(elbow, add(scale(first, rad * (1 - frac)), scale(second, rad * frac)));
          patch(
            place(point),
            facing,
            chord,
            [0.28 * size * (0.6 + rad * 0.7), 0.18 * size],
            scale(wing, 0.78 + rad * 0.3 + random() * 0.16),
            0.86,
            0.4,
            MOTION.idle,
            true,
          );
        }
      }
    }
  }
}

/** Lays the dragon down; returns the light of its breath, smouldering or blazing. */
export function dragon(sculpt: Sculptor, { at, turn, size, prey }: Lair): Breath {
  const { random, pick, speck } = sculpt;
  const hide = pick(HIDES);
  const scales = scale(hide.scales, 1.55);
  const belly = scale(hide.belly, 1.55);
  const wing = scale(hide.wing, 1.55);
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const place = ([x, y, z]: Vec3): Vec3 => add(at, scale([x * c + z * s, y, z * c - x * s], size));
  const curl = random() < 0.5 ? -1 : 1;

  const spine: Vec3[] = [];
  const thickness: number[] = [];
  const turns = 1.5 + random() * 0.4;
  for (let index = 0; index <= 24; index++) {
    const t = index / 24;
    const angle = Math.PI * (0.5 + turns * t);
    const radius = 4.2 - 2.2 * t;
    const thick =
      t < 0.45 ? 0.07 + (t / 0.45) * 0.4 : 0.47 + Math.sin(((t - 0.45) / 0.55) * Math.PI) * 0.16;
    spine.push([
      Math.cos(angle) * radius * curl,
      thick * 0.75 + Math.sin(t * Math.PI) * 0.52,
      Math.sin(angle) * radius,
    ]);
    thickness.push(thick);
  }
  const shoulder = spine.at(-1) ?? [0, 0, 0];
  const head: Vec3 = prey
    ? [curl * (0.2 + random() * 0.4), 1.75 + random() * 0.5, 3.1 + random() * 0.4]
    : [curl * (0.6 + random() * 0.8), 0.4, 3 + random() * 0.6];
  const crest = add(scale(add(shoulder, head), 0.5), [0, (prey ? 1.45 : 0.95) + random() * 0.4, 0]);
  const neckStart = spine.length;
  for (let index = 1; index <= 8; index++) {
    const t = index / 8;
    const u = 1 - t;
    spine.push(add(add(scale(shoulder, u * u), scale(crest, 2 * u * t)), scale(head, t * t)));
    thickness.push(0.62 - t * 0.34);
  }

  for (let index = 0; index + 1 < spine.length; index++) {
    const [from, to] = [spine[index] ?? head, spine[index + 1] ?? head];
    const [thick, next] = [thickness[index] ?? 0.3, thickness[index + 1] ?? 0.3];
    paintedTube(sculpt, {
      from: place(from),
      to: place(to),
      radii: [thick * size, next * size],
      colour: scales,
      rings: 2,
      columns: thick > 0.35 ? 6 : 4,
      folds: 7,
      vary: 0.2,
      motion: MOTION.idle,
      phase: 0.4,
      gradient: [0.95, 1.05],
    });
    if (index > 3 && index % 2 === 0) {
      const ridge = add(from, [0, thick * 0.94, 0]);
      paintedTube(sculpt, {
        from: place(ridge),
        to: place(add(ridge, [0, 0.12 + thick * 0.32, -0.14])),
        radii: [thick * 0.18 * size, 0.008],
        colour: wing,
        rings: 2,
        columns: 1,
        motion: MOTION.idle,
        phase: 0.4,
      });
    }
  }

  const bellyPts = spine
    .slice(neckStart - 1)
    .map((p, idx) => place(add(p, [0, -(thickness[neckStart - 1 + idx] ?? 0.3) * 0.55, 0.14])));
  paintedRibbon(sculpt, {
    points: bellyPts,
    radii: [0.34 * size, 0.18 * size],
    colour: belly,
    around: 3,
    segments: 10,
    vary: 0.14,
    motion: MOTION.idle,
    phase: 0.4,
  });

  const [, forward] = along(spine, 1);
  const side = normalize(cross(forward, [0, 1, 0]));
  paintedBoulder(sculpt, {
    centre: place(head),
    radii: [0.42 * size, 0.34 * size, 0.42 * size],
    colour: scales,
    vary: 0.18,
    detail: 1.2,
  });
  const snout = add(head, scale(forward, 0.78));
  paintedTube(sculpt, {
    from: place(head),
    to: place(snout),
    radii: [0.28 * size, 0.13 * size],
    colour: scales,
    folds: 6,
    vary: 0.18,
    rings: 4,
    columns: 5,
  });
  paintedTube(sculpt, {
    from: place(add(head, [0, -0.15, 0])),
    to: place(add(snout, [0, -0.1, 0])),
    radii: [0.21 * size, 0.09 * size],
    colour: belly,
    rings: 3,
    columns: 4,
  });
  for (const flank of [-1, 1]) {
    const root = add(head, add(scale(side, flank * 0.17), [0, 0.2, -0.08]));
    const bend = add(root, add(scale(side, flank * 0.2), add(scale(forward, -0.45), [0, 0.28, 0])));
    const tip = add(bend, add(scale(forward, -0.48), [0, -0.04, 0]));
    paintedRibbon(sculpt, {
      points: [place(root), place(bend), place(tip)],
      radii: [0.075 * size, 0.01 * size],
      colour: pick(HORN),
      around: 3,
      segments: 7,
      gradient: [0.85, 1.18],
    });
    const eye = place(
      add(head, add(scale(side, flank * 0.28), add(scale(forward, 0.14), [0, 0.1, 0]))),
    );
    if (prey || random() < 0.3) {
      speck(eye, [0.055 * size, 0.025 * size, 0.055 * size], EYE, 0.95);
    } else {
      paintedBoulder(sculpt, {
        centre: eye,
        radii: [0.055 * size, 0.015 * size, 0.055 * size],
        colour: wing,
        detail: 0.7,
      });
      if (flank === 1) {
        speck(eye, [0.06 * size, 0.026 * size, 0.06 * size], EYE, 0.95, {
          motion: MOTION.blink,
          phase: random(),
        });
      }
    }
  }
  const nostrils = place(add(snout, scale(forward, 0.05)));
  if (prey) return breathe(sculpt, { jaw: [head, snout], place, size, prey, belly });
  for (let index = 0; index < 32; index++) {
    speck(nostrils, 0.09 * size, [0.05, 0.045, 0.045], 0.14, {
      motion: MOTION.smoke,
      phase: random(),
      lit: true,
    });
  }
  speck(nostrils, 0.26 * size, [0.32, 0.09, 0.02], 0.45);

  const [wingRoot] = along(spine, 0.86);
  dragonWings(sculpt, { wingRoot, curl, size, scales, wing, place });

  const [chest] = along(spine, 0.93);
  for (const flank of [-1, 1]) {
    const hip = add(chest, add(scale(side, flank * 0.55), [0, -0.1, 0]));
    const paw = add(hip, add(scale(forward, 0.92), add(scale(side, flank * 0.25), [0, -0.45, 0])));
    paintedTube(sculpt, {
      from: place(hip),
      to: place(paw),
      radii: [0.24 * size, 0.13 * size],
      colour: scales,
      folds: 5,
      rings: 4,
      columns: 4,
    });
    paintedBoulder(sculpt, {
      centre: place(paw),
      radii: [0.18 * size, 0.1 * size, 0.2 * size],
      colour: scales,
    });
    for (let claw = -1; claw <= 1; claw++) {
      const root = add(paw, add(scale(forward, 0.16), scale(side, claw * 0.08)));
      paintedTube(sculpt, {
        from: place(root),
        to: place(add(root, add(scale(forward, 0.15), [0, -0.08, 0]))),
        radii: [0.026 * size, 0.004],
        colour: pick(HORN),
        rings: 2,
        columns: 1,
      });
    }
  }
  return { at: add(nostrils, [0, 0.2, 0]), colour: scale([1, 0.35, 0.08], 2.2), reach: 7 };
}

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
  const { random, spread, pick, speck } = sculpt;
  const { colour, light } = pick(BREATHS);
  paintedTube(sculpt, {
    from: place(add(head, [0, -0.2, 0])),
    to: place(add(snout, [0, -0.55, 0])),
    radii: [0.18 * size, 0.08 * size],
    colour: belly,
    rings: 3,
    columns: 4,
  });
  const mouth = place(add(snout, [0, -0.2, 0]));
  const heading = sub(prey, mouth);
  for (let index = 0; index < 240; index++) {
    speck(
      add(mouth, [spread(0.09), spread(0.09), spread(0.09)]),
      0.095 * size,
      scale(colour, 0.32 + random() * 0.3),
      0.78,
      { motion: MOTION.breath, phase: random(), heading },
    );
  }
  speck(mouth, 0.34 * size, scale(colour, 0.65), 0.85);
  return { at: add(mouth, scale(heading, 0.45)), colour: light, reach: 11, bursting: true };
}
