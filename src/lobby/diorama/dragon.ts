/* eslint-disable @typescript-eslint/no-magic-numbers */
import { breathMaterial, setBreathState } from "./celBits";
import { Outline, cutOut } from "./outline";
import { icosahedron } from "./polyhedra";
import { cone, cylinder, sphere } from "./solids";
import { Spline, tube } from "./tube";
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
 * lair, and every eight seconds rears back with its gullet glowing, turns
 * somewhere new, and unleashes a roaring torrent of fire, frost or acid.
 */

interface Kind {
  /** Its scales, its belly, its darkest scales and spines, and its eyes. */
  hide: [string, string, string, string];
  breath: Glow;
  /** The light its breath throws on the lair. */
  light: string;
  /** The dark soot, freezing mist or choking vapour billowing round the breath. */
  smoke: string;
}

const FROST: Glow = [
  [0, [0, 0, 0]],
  [0.25, [0.05, 0.22, 0.65]],
  [0.55, [0.35, 1.05, 1.95]],
  [0.8, [1.4, 2.2, 2.8]],
  [1, [2.6, 3.0, 3.3]],
];
const ACID: Glow = [
  [0, [0, 0, 0]],
  [0.25, [0.08, 0.45, 0.02]],
  [0.55, [0.55, 1.65, 0.08]],
  [0.8, [1.5, 2.5, 0.45]],
  [1, [2.4, 3.1, 1.4]],
];

const KINDS: Kind[] = [
  {
    hide: ["#7a2626", "#c8804a", "#2a1414", "#ffd04a"],
    breath: HEAT,
    light: "#ff7a1a",
    smoke: "#1a0c0a",
  },
  {
    hide: ["#2a5a3a", "#b8a860", "#142a1a", "#d8ff4a"],
    breath: ACID,
    light: "#9aff3a",
    smoke: "#0d1a0a",
  },
  {
    hide: ["#34406e", "#a8b4d0", "#161a30", "#8ae8ff"],
    breath: FROST,
    light: "#6ac8ff",
    smoke: "#0c182c",
  },
  {
    hide: ["#6a5a2a", "#d8c07a", "#2a2010", "#ff8a2a"],
    breath: HEAT,
    light: "#ff902a",
    smoke: "#1c100c",
  },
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

/**
 * An open-ended organic jet shell from the jaws (z = 0) along +z to `long`,
 * widening from `start` to `end`, rising slightly with thermal buoyancy and
 * warped slightly so it never reads as a rigid geometric cone.
 */
function jetShell(
  [start, end]: [number, number],
  long: number,
  { rise = 0.2, warp = 0.08, seed = 0 } = {},
) {
  const shell = cylinder({
    radiusTop: start,
    radiusBottom: end,
    height: long,
    radialSegments: 26,
    heightSegments: 22,
    openEnded: true,
  });
  shell.rotateX(-Math.PI / 2);
  shell.translate(0, 0, long / 2);
  return shell
    .moved((at) => {
      const along = Math.min(1, Math.max(0, at[2] / long));
      const angle = Math.atan2(at[1], at[0]);
      const ripple =
        1 +
        warp *
          along *
          (Math.sin(angle * 3 + along * 9 + seed) * 0.6 +
            Math.cos(angle * 5 - along * 14 + seed * 2) * 0.4);
      return [at[0] * ripple, at[1] * ripple + along * along * rise, at[2]];
    })
    .computeNormals();
}

/** Where a breath burst is in its 8-second cycle: inhale buildup, roar, advancing wavefront, and detaching tail. */
function breathPhase(seconds: number) {
  const along = ((seconds / 8) % 1 + 1) % 1;
  const charge = smooth(0.8, 0.99, along);
  const head = smooth(0, 0.075, along) * 1.12;
  const tail = smooth(0.36, 0.5, along) * 1.12;
  const smokeTail = smooth(0.41, 0.58, along) * 1.12;
  const fire = smooth(0, 0.035, along) * (1 - smooth(0.34, 0.49, along));
  const smoke = smooth(0.01, 0.06, along) * (1 - smooth(0.4, 0.58, along));
  const flicker =
    1 + Math.sin(seconds * 29) * 0.14 + Math.sin(seconds * 47) * 0.08 + Math.sin(seconds * 71) * 0.05;
  return { charge, head, tail, smokeTail, fire, smoke, flicker };
}

/**
 * The dragon's breath, erupting from deep inside its jaws along +z:
 *   - an incandescent furnace glow in the throat & nostrils that ignites during the inhale;
 *   - a dark billowing mantle of soot, freezing mist or choking fumes wrapping the blast;
 *   - layered turbulent volumetric jet shells that surge forward and detach as the jaws close;
 *   - 3D billowing fireballs & smoke clouds racing outward along the torrent;
 *   - high-velocity embers, ice shards or acid droplets streaking past the plume.
 * Returns its pose updater.
 */
function buildBreath(head: Piece, kind: Kind) {
  const d = head.diorama;
  const smokeColour = linear(kind.smoke);
  const jetLength = 8.8;
  const smokeLength = 9.4;

  const jetMat = d.adopt(breathMaterial({ length: jetLength, speed: 14.5, swirl: 0.6 }));
  const smokeMat = d.adopt(
    breathMaterial({ length: smokeLength, speed: 9.5, smoke: true, swirl: 0.45 }),
  );
  const puffJetMat = d.adopt(breathMaterial({ length: 0, speed: 7, swirl: 0.75 }));
  const puffSmokeMat = d.adopt(breathMaterial({ length: 0, speed: 4.5, smoke: true, swirl: 0.5 }));

  // Inner throat furnace & nostril flares that ignite as the dragon rears back.
  const maw = head.part([0, -0.1, 0.42]);
  maw.sheen(
    lumpy(sphere({ radius: 0.24, widthSegments: 14, heightSegments: 10 }), 0.12, {
      seed: d.roll(999),
      scale: 4,
    }),
    shine(kind.breath, 0.95),
    { size: [0.95, 0.7, 1.5] },
  );
  maw.sheen(halo(0.55, shine(kind.breath, 0.65), 1.8), "own", { at: [0, -0.02, 0.45] });
  const nostrils = head.part([0, 0.1, 1.38]);
  for (const side of [-1, 1]) {
    nostrils.sheen(halo(0.14, shine(kind.breath, 0.75), 1.8), "own", { at: [side * 0.1, 0, 0.04] });
  }

  // Origin deep between the fangs so the torrent pours straight from the gullet.
  const origin: Vec3 = [0, -0.1, 0.72];

  // Dark smoke / freezing mist / corrosive vapour mantle drawn behind the additive inferno.
  const smokePart = head.part(origin, { additive: smokeMat });
  smokePart.sheen(
    jetShell([0.2, 2.25], smokeLength, { rise: 0.75, warp: 0.14, seed: d.between(0, 10) }),
    (at) => {
      const along = Math.min(1, Math.max(0, at[2] / smokeLength));
      const warm = smooth(0.15, 0.55, along) * (1 - smooth(0.65, 1, along));
      return blend(smokeColour, shade(shine(kind.breath, 0.28), -1.8), warm * 0.35);
    },
  );

  // Layered roaring jet shells: broad ragged tongues outside, searing incandescent core within.
  const fire = head.part(origin, { additive: jetMat });
  const shells: {
    radii: [number, number];
    long: number;
    hottest: number;
    rise: number;
    warp: number;
  }[] = [
    { radii: [0.18, 1.85], long: jetLength, hottest: 0.42, rise: 0.48, warp: 0.15 },
    { radii: [0.16, 1.45], long: 7.8, hottest: 0.58, rise: 0.34, warp: 0.13 },
    { radii: [0.13, 1.05], long: 6.8, hottest: 0.78, rise: 0.2, warp: 0.1 },
    { radii: [0.08, 0.44], long: 4.5, hottest: 1, rise: 0.06, warp: 0.06 },
  ];
  for (const shell of shells) {
    fire.sheen(
      jetShell(shell.radii, shell.long, {
        rise: shell.rise,
        warp: shell.warp,
        seed: d.between(0, 10),
      }),
      (at) => {
        const along = Math.min(1, Math.max(0, at[2] / shell.long));
        return shine(kind.breath, shell.hottest * (1 - along * 0.88) ** 0.55);
      },
    );
  }

  // Animated 3D billowing fireballs & dark smoke clouds tumbling outward through the torrent.
  const plumes: {
    part: Piece;
    smoke: boolean;
    speed: number;
    phase: number;
    spread: [number, number];
    rise: number;
    size: [number, number];
    spin: [number, number, number];
    reach: number;
  }[] = [];
  for (let index = 0; index < 16; index++) {
    const isSmoke = index < 6;
    const part = head.part(origin, { additive: isSmoke ? puffSmokeMat : puffJetMat });
    const heat = isSmoke ? 0 : d.between(0.45, 0.88);
    part.sheen(
      lumpy(sphere({ radius: 1, widthSegments: 12, heightSegments: 9 }), 0.26, {
        seed: d.roll(999),
        scale: 3.4,
      }),
      isSmoke ? smokeColour : shine(kind.breath, heat),
    );
    const angle = d.between(0, Math.PI * 2);
    const off = d.between(isSmoke ? 0.55 : 0.1, isSmoke ? 1.45 : 0.95);
    plumes.push({
      part,
      smoke: isSmoke,
      speed: d.between(isSmoke ? 0.75 : 1.15, isSmoke ? 1.15 : 1.75),
      phase: index / 16 + d.between(-0.04, 0.04),
      spread: [Math.cos(angle) * off, Math.sin(angle) * off],
      rise: d.between(isSmoke ? 0.6 : 0.25, isSmoke ? 1.4 : 0.85),
      size: isSmoke ? [0.28, d.between(1.2, 1.75)] : [0.16, d.between(0.75, 1.35)],
      spin: [d.between(-2.4, 2.4), d.between(-2.4, 2.4), d.between(-2.4, 2.4)],
      reach: isSmoke ? smokeLength : jetLength,
    });
  }

  // High-velocity embers, frost shards or acid droplets blasting out of the jaws.
  const streaks: {
    part: Piece;
    speed: number;
    phase: number;
    dir: [number, number];
    reach: number;
    drop: number;
    smoulder: boolean;
  }[] = [];
  for (let index = 0; index < 24; index++) {
    const smoulder = index < 6;
    const part = head.part(origin);
    const radius = smoulder ? d.between(0.025, 0.045) : d.between(0.03, 0.065);
    const shape = smoulder
      ? icosahedron({ radius, detail: 0 })
      : cone({ radius, height: radius * d.between(5, 9), radialSegments: 5 });
    part.sheen(shape, shine(kind.breath, d.between(0.65, 1)), {
      turn: smoulder ? [0, 0, 0] : [Math.PI / 2, 0, 0],
    });
    const angle = d.between(0, Math.PI * 2);
    const coneSpread = smoulder ? d.between(0.15, 0.45) : d.between(0.35, 2.2);
    streaks.push({
      part,
      speed: smoulder ? d.between(0.45, 0.85) : d.between(1.35, 2.45),
      phase: d.between(0, 10),
      dir: [Math.cos(angle) * coneSpread, Math.sin(angle) * coneSpread],
      reach: smoulder ? d.between(0.9, 1.7) : d.between(6.5, 10.6),
      drop: smoulder ? d.between(-0.7, -0.3) : d.between(-0.6, 0.8),
      smoulder,
    });
  }

  // Two dynamic lights: a furnace inside the jaws illuminating fangs & snout, and a violent plume light lighting the lair.
  const lightColour = linear(kind.light);
  const mawLight = d.pointLight([0, -0.05, 0.85], lightColour, {
    strength: 18,
    reach: 12,
    kind: "steady",
    piece: head,
  });
  mawLight.castShadow = false;
  const plumeLight = d.pointLight([0, 0.25, 4.4], lightColour, {
    strength: 58,
    reach: 30,
    kind: "steady",
    piece: fire,
  });
  plumeLight.castShadow = false;

  return (seconds: number) => {
    const { charge, head: waveHead, tail, smokeTail, fire: fireAmp, smoke: smokeAmp, flicker } =
      breathPhase(seconds);

    // Furnace glow in throat & nostrils: smoulders quietly, flares on inhale, blazes during roar.
    const furnace = Math.min(1, 0.14 + charge * 0.78 + fireAmp * 0.95) * (0.9 + flicker * 0.1);
    maw.body.scale = 0.45 + furnace * 0.85;
    nostrils.body.scale = 0.25 + (charge * 0.95 + fireAmp * 0.7) * (0.85 + flicker * 0.15);
    nostrils.body.visible = charge > 0.05 || fireAmp > 0.05;

    // Update turbulent jet & smoke shaders.
    const fireVisible = fireAmp > 0.005;
    const smokeVisible = smokeAmp > 0.005;
    fire.body.visible = fireVisible;
    smokePart.body.visible = smokeVisible;
    setBreathState(jetMat, seconds, fireAmp * flicker, waveHead, tail);
    setBreathState(smokeMat, seconds, smokeAmp * 0.95, waveHead, smokeTail);
    setBreathState(puffJetMat, seconds, fireAmp * flicker * 0.92, 1, 0);
    setBreathState(puffSmokeMat, seconds, smokeAmp * 0.85, 1, 0);

    // Animate 3D billowing fireballs & smoke clouds racing outward inside the active wavefront.
    for (const plume of plumes) {
      const active = plume.smoke ? smokeAmp : fireAmp;
      const tTail = plume.smoke ? smokeTail : tail;
      if (active <= 0.01) {
        plume.part.body.visible = false;
        continue;
      }
      const t = (((seconds * plume.speed + plume.phase) % 1) + 1) % 1;
      const inWave = smooth(tTail - 0.08, tTail + 0.08, t) * (1 - smooth(waveHead - 0.08, waveHead + 0.06, t));
      const envelope = smooth(0, 0.14, t) * (1 - smooth(0.72, 1, t)) * inWave;
      plume.part.body.visible = envelope > 0.02;
      if (!plume.part.body.visible) continue;
      const z = 0.4 + t * plume.reach;
      const spreadScale = t ** 0.85;
      plume.part.body.position.set(
        plume.spread[0] * spreadScale,
        plume.spread[1] * spreadScale + t * t * plume.rise,
        z,
      );
      const radius = (plume.size[0] + (plume.size[1] - plume.size[0]) * t ** 0.7) * (0.35 + 0.65 * envelope);
      plume.part.body.scale = radius;
      plume.part.body.rotation.set(
        seconds * plume.spin[0] + plume.phase * 6,
        seconds * plume.spin[1],
        seconds * plume.spin[2],
      );
    }

    // Animate streaming embers / frost shards / acid droplets & smouldering nostril sparks.
    for (const streak of streaks) {
      const t = (((seconds * streak.speed + streak.phase) % 1) + 1) % 1;
      if (streak.smoulder) {
        const show = 0.25 + charge * 0.75 + fireAmp * 0.4;
        streak.part.body.visible = show > 0.1;
        streak.part.body.position.set(
          streak.dir[0] * t + Math.sin(seconds * 4 + streak.phase) * 0.08,
          0.1 + t * -streak.drop + streak.dir[1] * t * 0.5,
          0.55 + t * streak.reach,
        );
        streak.part.body.scale = (1 - t) * show;
        continue;
      }
      const inWave =
        fireAmp > 0.02 &&
        t >= tail * 0.85 &&
        t <= Math.min(1, waveHead * 1.05);
      streak.part.body.visible = inWave;
      if (!inWave) continue;
      streak.part.body.position.set(
        streak.dir[0] * t,
        streak.dir[1] * t - t * t * streak.drop,
        0.5 + t * streak.reach,
      );
      const fade = smooth(0, 0.08, t) * (1 - smooth(0.68, 1, t)) * fireAmp;
      streak.part.body.scale = Math.max(0.01, fade * 1.25);
    }

    // Dynamic lighting: throat glows during inhale, plume violently illuminates the cavern during roar.
    mawLight.intensity *= 0.08 + charge * 0.65 + fireAmp * 0.9 * flicker;
    plumeLight.intensity *= fireAmp * flicker;
    plumeLight.position.z = 2.4 + Math.min(1, waveHead) * 2.6;

    return { roaring: fireAmp, charge, flicker };
  };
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
  const poseBreath = buildBreath(head, kind);
  const random = hashed(d.between(0, 100));
  /** Where it turns to breathe in the `n`th burst: across, and down. */
  const aim = (n: number): [number, number] => [
    (random(n) - 0.5) * 1.8,
    random(n + 0.5) * 0.55 - 0.15,
  ];
  d.onPose((seconds) => {
    const { across, down, rearing } = gaze(aim, seconds);
    const { roaring, charge } = poseBreath(seconds);
    const tremor = Math.sin(seconds * 43) * 0.022 * roaring;
    neck.body.rotation.set(down * 0.4 - rearing * 0.18 - roaring * 0.05, across * 0.55, 0);
    head.body.rotation.set(
      down * 0.6 - rearing * 0.34 - roaring * 0.08 + Math.sin(seconds * 0.8) * 0.03 + tremor,
      across * 0.45 + Math.sin(seconds * 31) * 0.015 * roaring,
      0,
    );
    jaw.body.rotation.x = 0.05 + roaring * 0.58 + charge * 0.22 + tremor * 1.4;
    neck.body.scale = 1 + Math.sin(seconds * 0.8) * 0.015 + charge * 0.035;
  });
}
