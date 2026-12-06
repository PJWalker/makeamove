/* eslint-disable @typescript-eslint/no-magic-numbers */
import { Outline, cutOut } from "./outline";
import { cone, cylinder, sphere } from "./solids";
import { Spline, tube } from "./tube";
import { burstAt } from "./diorama";
import { HEAT, halo, shine } from "./fire";
import type { Glow } from "./fire";
import { blend, linear, shade } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { lumpy } from "./props";

/*
 * A dragon curled on its hoard: a long body coiling round from the tail to
 * the shoulders, clad in overlapping scales, darker along the back and
 * crossed by broad plates along the belly; a ridge of spines; folded wings;
 * and a horned head with a hinged jaw, raised on its neck. It looks about the
 * lair, and every eight seconds turns somewhere new and breathes there: fire,
 * frost or acid, as its kind does.
 */

interface Kind {
  /** Its scales, its belly, its darkest scales and spines, and its eyes. */
  hide: [string, string, string, string];
  breath: Glow;
  /** The light its breath throws on the lair. */
  light: string;
}

const FROST: Glow = [
  [0, [0, 0, 0]],
  [0.3, [0.08, 0.3, 0.6]],
  [0.6, [0.5, 1.1, 1.7]],
  [1, [2.4, 2.8, 3]],
];
const ACID: Glow = [
  [0, [0, 0, 0]],
  [0.3, [0.12, 0.45, 0.02]],
  [0.6, [0.6, 1.5, 0.1]],
  [1, [2, 2.8, 1.1]],
];

const KINDS: Kind[] = [
  { hide: ["#7a2626", "#c8804a", "#2a1414", "#ffd04a"], breath: HEAT, light: "#ff8a2a" },
  { hide: ["#2a5a3a", "#b8a860", "#142a1a", "#d8ff4a"], breath: ACID, light: "#9aff4a" },
  { hide: ["#34406e", "#a8b4d0", "#161a30", "#8ae8ff"], breath: FROST, light: "#8ad0ff" },
  { hide: ["#6a5a2a", "#d8c07a", "#2a2010", "#ff8a2a"], breath: HEAT, light: "#ffa040" },
];

/** A curve through `points`, each less `from`. */
const curve = (points: Vec3[], from: Vec3 = [0, 0, 0]) =>
  new Spline(points.map(([x, y, z]) => [x - from[0], y - from[1], z - from[2]]));

/** A smooth tube along `line` whose radius runs from `from` at its start to `to` at its end. */
function tapered(line: Spline, [from, to]: [number, number]) {
  const [segments, around] = [40, 12];
  return tube(line, { segments, radius: 1, around }).moved((at, index) => {
    const along = Math.floor(index / (around + 1)) / segments;
    const centre = line.pointAt(along);
    const radius = from + (to - from) * along;
    return [
      centre[0] + (at[0] - centre[0]) * radius,
      centre[1] + (at[1] - centre[1]) * radius,
      centre[2] + (at[2] - centre[2]) * radius,
    ];
  });
}

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

interface Scaling {
  /** How much fatter it is in the middle. */
  swell?: number;
  /** Its scales, its belly, and the dark between scales. */
  colours: Vec3[];
  /** How long a scale is. */
  size?: number;
}

/**
 * A scaled limb or body along `line`, its radius running from `from` to `to`:
 * rows of overlapping scales, each raised at its rounded free edge towards
 * the start and tucked under the next towards the end, paler at that edge and
 * dark in the gaps between, and broad plates across its underside. Carries
 * its own colours.
 */
function scaly(
  line: Spline,
  [from, to]: [number, number],
  { swell = 0, colours: [hide, belly, dark], size = 0.32 }: Scaling,
) {
  if (!hide || !belly || !dark) throw new RangeError("A dragon's hide needs three colours.");
  const { length } = line;
  const segments = Math.ceil((length / size) * 6);
  const [around, rowsAround] = [56, 14];
  const solid = tube(line, { segments, radius: 1, around });
  const colours = new Float32Array(solid.count * 3);
  for (let index = 0; index < solid.count; index++) {
    const along = Math.floor(index / (around + 1)) / segments;
    const centre = line.pointAt(along);
    const out = solid.normalAt(index);
    const radius = from + (to - from) * along + Math.sin(along * Math.PI) * swell;
    const underneath = smooth(-0.3, -0.6, out[1]);
    // Scales: offset by half in alternate rows, their free edges rounded.
    const u = (along * length) / size;
    const row = Math.floor(u);
    const v = ((index % (around + 1)) / around) * rowsAround + (row % 2) * 0.5;
    const edge = u - row - 0.5 * (2 * (v - Math.floor(v) - 0.5)) ** 2;
    const scale = smooth(0, 0.1, edge) * (1 - 0.6 * Math.max(0, edge));
    // Belly plates: broad bands straight across.
    const band = (along * length) / (size * 1.4);
    const across = band - Math.floor(band);
    const plate = smooth(0, 0.08, across) * (1 - 0.5 * across);
    const raised = scale + (plate - scale) * underneath;
    const lift = radius * (1 + (0.07 - underneath * 0.03) * raised);
    solid.put(index, [
      centre[0] + out[0] * lift,
      centre[1] + out[1] * lift,
      centre[2] + out[2] * lift,
    ]);
    const back = blend(hide, shade(hide, -0.35), smooth(0.4, 0.9, out[1]));
    const skin = blend(back, belly, underneath);
    const lit = blend(shade(skin, -0.9), skin, 0.35 + 0.65 * raised);
    const rim = edge > 0.02 && edge < 0.12 && underneath < 0.5 ? 0.5 : 0;
    colours.set(blend(blend(lit, shade(skin, 0.4), rim), dark, (1 - raised) * 0.25), index * 3);
  }
  solid.colours = colours;
  return solid.computeNormals();
}

/** A folded wing: a membrane between long fingers, its edge scalloped between them, held close. */
function wing(piece: Piece, [membrane, bone]: [Vec3, Vec3], side: -1 | 1) {
  const shape = new Outline();
  shape.moveTo(0, 0);
  shape.lineTo(1.2, 2.6);
  shape.quadraticCurveTo([1.7, 1.9], [2.6, 1.9]);
  shape.quadraticCurveTo([2.7, 1.2], [3.4, 0.9]);
  shape.quadraticCurveTo([2.9, 0.3], [3.2, -0.4]);
  shape.quadraticCurveTo([1.6, 0.1], [0, 0]);
  const fingers: [number, number][] = [
    [1.2, 2.6],
    [2.6, 1.9],
    [3.4, 0.9],
    [3.2, -0.4],
  ];
  const at: Vec3 = [side * 0.6, 1.7, 0];
  const turn: Vec3 = [0.2, side === 1 ? 0.5 : Math.PI - 0.5, 0.6 * side];
  // Darker along the fingers, and veined between.
  const veined = (point: Vec3) => {
    const angle = Math.atan2(point[1], point[0]);
    const nearest = Math.min(...fingers.map(([x, y]) => Math.abs(angle - Math.atan2(y, x))));
    const vein = Math.abs(Math.sin(angle * 14)) ** 12 * 0.3;
    return blend(membrane, shade(membrane, -0.7), Math.min(1, smooth(0.25, 0, nearest) + vein));
  };
  piece.solid(cutOut(shape, { curveSegments: 12 }), (point) => veined(point), {
    at,
    turn,
    size: 1.1,
  });
  for (const [x, y] of fingers) {
    piece.solid(cone({ radius: 0.07, height: Math.hypot(x, y), radialSegments: 8 }), bone, {
      at,
      turn: [turn[0], turn[1], turn[2] - Math.atan2(x, y)],
      size: 1.1,
    });
  }
}

/** The colours of a dragon's head: its scales, its belly, its darkest parts, its eyes, and its horns and teeth. */
type Face = [Vec3, Vec3, Vec3, Vec3, Vec3];

/** The head: a long, lumpy skull with heavy brows, swept horns and a fringe of spikes. Returns its hinged lower jaw. */
function skull(head: Piece, [hide, belly, dark, eye, ivory]: Face) {
  const d = head.diorama;
  head.solid(
    lumpy(sphere({ radius: 0.55, widthSegments: 32, heightSegments: 24 }), 0.08, {
      seed: d.roll(999),
      scale: 5,
    }),
    hide,
    {
      size: [0.95, 0.78, 1.05],
    },
  );
  const snout = cylinder({
    radiusTop: 0.24,
    radiusBottom: 0.42,
    height: 1.3,
    radialSegments: 20,
    heightSegments: 8,
  });
  snout.rotateX(Math.PI / 2);
  head.solid(lumpy(snout, 0.05, { seed: d.roll(999), scale: 4 }), hide, {
    at: [0, 0.02, 0.78],
    size: [1, 0.55, 1],
  });
  const jaw = head.part([0, -0.16, 0.1]);
  const chin = cylinder({
    radiusTop: 0.18,
    radiusBottom: 0.34,
    height: 1.2,
    radialSegments: 16,
    heightSegments: 6,
  });
  chin.rotateX(Math.PI / 2);
  jaw.solid(chin, (at) => blend(belly, hide, smooth(-0.15, 0, at[1])), {
    at: [0, -0.08, 0.66],
    size: [0.9, 0.36, 1],
  });
  for (const side of [-1, 1]) {
    // Teeth, along both jaws.
    for (let tooth = 0; tooth < 5; tooth++) {
      const z = 0.5 + tooth * 0.2;
      const across = side * (0.21 - tooth * 0.025);
      head.solid(cone({ radius: 0.03, height: 0.14 - tooth * 0.012, radialSegments: 6 }), ivory, {
        at: [across, -0.12, z],
        turn: [Math.PI, 0, 0],
      });
      jaw.solid(cone({ radius: 0.025, height: 0.1, radialSegments: 6 }), ivory, {
        at: [across * 0.9, 0.02, z],
      });
    }
    // Heavy brows over glowing, slitted eyes, and nostrils.
    head.solid(
      sphere({ radius: 0.15, widthSegments: 16, heightSegments: 10 }),
      shade(hide, -0.25),
      {
        at: [side * 0.25, 0.27, 0.28],
        size: [1.2, 0.5, 1.7],
        turn: [0.2, side * 0.3, 0],
      },
    );
    head.glow(sphere({ radius: 0.08, widthSegments: 12, heightSegments: 8 }), eye, {
      at: [side * 0.3, 0.16, 0.36],
      size: [0.7, 0.45, 1],
    });
    head.glow(sphere({ radius: 0.02, widthSegments: 6, heightSegments: 6 }), [0, 0, 0], {
      at: [side * 0.355, 0.16, 0.38],
      size: [0.6, 1.6, 0.6],
    });
    head.solid(sphere({ radius: 0.035, widthSegments: 8, heightSegments: 6 }), dark, {
      at: [side * 0.1, 0.1, 1.38],
    });
    // Horns sweeping back, darkening to their tips.
    head.solid(
      tapered(
        curve([
          [side * 0.28, 0.32, -0.15],
          [side * 0.5, 0.6, -0.75],
          [side * 0.52, 0.5, -1.4],
          [side * 0.4, 0.62, -1.8],
        ]),
        [0.13, 0.01],
      ),
      (at) => blend(ivory, dark, smooth(-0.3, -1.6, at[2])),
    );
    // A fringe of spikes along the back of the jaw.
    for (let spike = 0; spike < 5; spike++) {
      head.solid(
        cone({ radius: 0.05 - spike * 0.006, height: 0.36 - spike * 0.04, radialSegments: 8 }),
        dark,
        {
          at: [side * (0.44 - spike * 0.02), -0.04 - spike * 0.06, -0.1 - spike * 0.12],
          turn: [-1.3, 0, side * 1.2],
        },
      );
    }
  }
  // A ridge of small spikes down the snout.
  for (let spike = 0; spike < 4; spike++) {
    head.solid(cone({ radius: 0.035, height: 0.12, radialSegments: 6 }), dark, {
      at: [0, 0.27 - spike * 0.03, 0.55 + spike * 0.22],
    });
  }
  return jaw;
}

/** The dragon's breath, from its jaws along +z: layers fading out from the hottest within, and billows at the far end. */
function breath(fire: Piece, glow: Glow) {
  const d = fire.diorama;
  const layers: [number, number, number][] = [
    [1, 5.5, 0.35],
    [0.65, 4.6, 0.5],
    [0.38, 3.6, 0.72],
    [0.16, 2.2, 0.95],
  ];
  for (const [radius, long, hottest] of layers) {
    fire.sheen(
      cone({ radius, height: long, radialSegments: 20, heightSegments: 10, openEnded: true }),
      (at) => shine(glow, hottest * (1 - Math.max(0, at[2]) / long) ** 0.6),
      { at: [0, 0, long / 2], turn: [-Math.PI / 2, 0, 0] },
    );
  }
  for (let puff = 0; puff < 7; puff++) {
    fire.sheen(halo(d.between(0.6, 1.1), shine(glow, 0.45), 1.4), "own", {
      at: [d.between(-0.7, 0.7), d.between(-0.5, 0.5), d.between(2.5, 5.5)],
    });
  }
}

/** Spines down the back, from the head along the neck and the coil to the tail. */
function spines([neck, body]: [Piece, Piece], [neckLine, coil]: [Spline, Spline], dark: Vec3) {
  for (let index = 0; index < 34; index++) {
    const along = index / 33;
    const onNeck = along < 0.25;
    const t = onNeck ? 1 - along * 4 : 1 - (along - 0.25) / 0.75;
    const at = (onNeck ? neckLine : coil).pointAt(t);
    const tall = onNeck ? 0.45 : 0.75 * (1 - along) + 0.15;
    const radius = onNeck ? 1.2 - t * 0.7 : 1.3 * t + 0.12;
    const base = at[1] + radius * 0.92;
    (onNeck ? neck : body).solid(
      cone({ radius: tall * 0.35, height: tall, radialSegments: 12, heightSegments: 2 }),
      (point) => blend(dark, shade(dark, 0.8), smooth(base, base + tall, point[1])),
      { at: [at[0], base + tall * 0.4, at[2]], size: [0.35, 1, 1], turn: [-0.4, 0, 0] },
    );
  }
}

/** Legs, planted in the gold: the forelegs before it and a haunch behind. */
function legs(piece: Piece, colours: Vec3[], ivory: Vec3) {
  const limbs: [Vec3[], number][] = [
    [
      [
        [-2.3, 1.4, 1.2],
        [-2.4, 0.6, 1.8],
        [-2.5, 0, 2.2],
      ],
      0.45,
    ],
    [
      [
        [-0.5, 1.4, 1.2],
        [0, 0.6, 1.8],
        [-0.1, 0, 2.2],
      ],
      0.45,
    ],
    [
      [
        [2.7, 1.2, -1.8],
        [3.6, 0.7, -1],
        [3.7, 0, -0.3],
      ],
      0.55,
    ],
  ];
  for (const [points, thick] of limbs) {
    piece.solid(scaly(curve(points), [thick, thick * 0.55], { colours, size: 0.18 }), "own");
    const foot = points.at(-1) ?? [0, 0, 0];
    for (const claw of [-1, 0, 1])
      piece.solid(cone({ radius: 0.06, height: 0.34, radialSegments: 8 }), ivory, {
        at: [foot[0] + claw * 0.15, 0.05, foot[2] + 0.25],
        turn: [Math.PI / 2 + 0.3, claw * 0.3, 0],
      });
  }
}

/** Repeatable numbers in [0, 1), one for each `n`, different for each `salt`. */
const hashed = (salt: number) => (n: number) => {
  const x = Math.sin(n * 127.1 + salt * 311.7) * 43_758.5453;
  return x - Math.floor(x);
};

/**
 * Where the head points at `seconds`, across and down: where it's breathing,
 * then glancing about, then turning to where it'll breathe next, with a
 * sweep as it breathes and a rear back before it does.
 */
function gaze(aim: (n: number) => [number, number], seconds: number) {
  const cycle = seconds / 8;
  const n = Math.floor(cycle);
  const along = cycle - n;
  const [now, glance, next] = [aim(n), aim(n + 0.25), aim(n + 1)];
  const looking = smooth(0.45, 0.55, along) * (1 - smooth(0.65, 0.75, along));
  const turning = smooth(0.75, 0.97, along);
  const toward = (axis: 0 | 1) => {
    const from = now[axis] + (glance[axis] - now[axis]) * looking;
    return from + (next[axis] - from) * turning;
  };
  const sweep = Math.sin(Math.min(along, 0.45) * 7) * 0.12 * (1 - looking);
  return { across: toward(0) + sweep, down: toward(1), rearing: smooth(0.85, 0.98, along) };
}

/** The dragon, its body coiled round `piece`'s origin, its head towards +z. */
export default function dragon(piece: Piece) {
  const d = piece.diorama;
  const kind = d.pick(KINDS);
  const [hide, belly, dark, eye] = kind.hide.map((hex) => linear(hex));
  if (!hide || !belly || !dark || !eye) return;
  const colours = [hide, belly, dark];
  const ivory = linear("#e8dcc0");
  // From the tail's tip, round behind, to the shoulders.
  const coil = curve([
    [3.6, 0.2, 2.4],
    [4.4, 0.3, 0],
    [3, 0.5, -2.6],
    [0, 0.8, -3.4],
    [-3, 0.9, -2.2],
    [-3.4, 1.1, 0.4],
    [-1.6, 1.4, 1.4],
  ]);
  piece.solid(scaly(coil, [0.12, 1.3], { swell: 0.3, colours }), "own");
  // The neck rises from the shoulders and turns as a whole; the head turns on it.
  const shoulder: Vec3 = [-1.6, 1.4, 1.4];
  const neck = piece.part(shoulder);
  const neckLine = curve(
    [
      [-1.6, 1.4, 1.4],
      [-0.6, 2.6, 2],
      [0, 3.4, 2.6],
      [0.2, 3.6, 3.4],
    ],
    shoulder,
  );
  neck.solid(scaly(neckLine, [1.2, 0.5], { colours, size: 0.24 }), "own");
  const head = neck.part([1.8, 2.2, 2]);
  const jaw = skull(head, [hide, belly, dark, eye, ivory]);
  spines([neck, piece], [neckLine, coil], dark);
  legs(piece, colours, ivory);
  for (const side of [-1, 1] as const) wing(piece, [shade(hide, -0.3), dark], side);
  const fire = head.part([0, -0.12, 1.5]);
  breath(fire, kind.breath);
  const flare = d.pointLight([0, 0, 3.6], linear(kind.light), {
    strength: 40,
    reach: 26,
    kind: "burst",
    piece: fire,
  });
  flare.castShadow = false;
  const random = hashed(d.between(0, 100));
  /** Where it turns to breathe in the `n`th burst: across, and down. */
  const aim = (n: number): [number, number] => [
    (random(n) - 0.5) * 1.8,
    random(n + 0.5) * 0.55 - 0.15,
  ];
  d.onPose((seconds) => {
    const { across, down, rearing } = gaze(aim, seconds);
    const roaring = Math.max(0, (burstAt(seconds) - 0.08) / 0.92);
    neck.body.rotation.set(down * 0.4 - rearing * 0.15, across * 0.55, 0);
    head.body.rotation.set(
      down * 0.6 - rearing * 0.3 + Math.sin(seconds * 0.8) * 0.03,
      across * 0.45,
      0,
    );
    jaw.body.rotation.x = 0.05 + roaring * 0.45 + rearing * 0.2;
    neck.body.scale = 1 + Math.sin(seconds * 0.8) * 0.015;
    fire.body.scale.set(
      0.3 + roaring * 0.7 + Math.sin(seconds * 31) * 0.04 * roaring,
      0.3 + roaring * 0.7,
      Math.max(0.001, roaring),
    );
    fire.body.visible = roaring > 0.02;
  });
}
