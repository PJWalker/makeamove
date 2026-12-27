/* eslint-disable @typescript-eslint/no-magic-numbers */
import buildBreath from "./breath";
import { HEAT } from "./fire";
import type { Glow } from "./fire";
import { linear, shade } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { placeTinted } from "./meshPack";
import dragonModel from "./meshes/dragon.json";

/*
 * A dramatic Blender-sculpted dragon curled on its hoard: a muscular coiled
 * body with ribbed ventral armor and serrated dorsal spines, massive bat-like
 * scalloped wings arched over its flanks, a sinuous S-curved neck, and a
 * ferocious horned reptilian skull with interlocking fangs and a hinged jaw.
 * Every eight seconds it rears back with its gullet glowing, turns somewhere
 * new, and unleashes a roaring torrent of fire, frost, or acid.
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
  [1, [2.6, 3, 3.3]],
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
    hide: ["#882422", "#d08a4c", "#261212", "#ffd44a"],
    breath: HEAT,
    light: "#ff7a1a",
    smoke: "#1a0c0a",
  },
  {
    hide: ["#265c3a", "#bca85c", "#122818", "#d8ff4a"],
    breath: ACID,
    light: "#9aff3a",
    smoke: "#0d1a0a",
  },
  {
    hide: ["#303e74", "#a8b8d6", "#141830", "#8ae8ff"],
    breath: FROST,
    light: "#6ac8ff",
    smoke: "#0c182c",
  },
  {
    hide: ["#745e28", "#dec47a", "#2a2010", "#ff8a2a"],
    breath: HEAT,
    light: "#ff902a",
    smoke: "#1c100c",
  },
];

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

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
  const ivory = linear("#ece0c4");
  const hornTint = linear("#cbb892");

  // Coiled body, ventral armor plates, dorsal spines, claws, and arched bat wings.
  placeTinted(piece, { model: dragonModel, part: "body_hide", tint: hide });
  placeTinted(piece, { model: dragonModel, part: "body_belly", tint: belly });
  placeTinted(piece, { model: dragonModel, part: "body_spines", tint: dark });
  placeTinted(piece, { model: dragonModel, part: "body_claws", tint: ivory });
  placeTinted(piece, { model: dragonModel, part: "wings_bone", tint: dark });
  placeTinted(piece, { model: dragonModel, part: "wings_membrane", tint: shade(hide, -0.35) });

  // Articulated neck rising from the shoulders.
  const shoulder: Vec3 = [-1.6, 1.4, 1.4];
  const neck = piece.part(shoulder);
  placeTinted(neck, { model: dragonModel, part: "neck_hide", tint: hide });
  placeTinted(neck, { model: dragonModel, part: "neck_belly", tint: belly });
  placeTinted(neck, { model: dragonModel, part: "neck_spines", tint: dark });

  // Articulated horned skull & hinged lower jaw.
  const head = neck.part([1.8, 2.2, 2]);
  placeTinted(head, { model: dragonModel, part: "head_hide", tint: hide });
  placeTinted(head, { model: dragonModel, part: "head_horns", tint: hornTint });
  placeTinted(head, { model: dragonModel, part: "head_spines", tint: dark });
  placeTinted(head, { model: dragonModel, part: "head_fangs", tint: ivory });
  placeTinted(head, { model: dragonModel, part: "head_eyes", tint: eye });

  const jaw = head.part([0, -0.1, 0.06]);
  placeTinted(jaw, { model: dragonModel, part: "jaw_hide", tint: hide });
  placeTinted(jaw, { model: dragonModel, part: "jaw_fangs", tint: ivory });

  // Warm hoard under-lighting & subtle cool rim accent so the dragon's sculpted scales, horns, and arched wings read dramatically.
  d.pointLight([0, 1.4, 3.2], linear("#ffb454"), {
    strength: 17,
    reach: 14,
    period: 4.2,
    piece,
  });
  d.pointLight([-1.2, 6.4, -1.6], linear("#6a94d8"), {
    strength: 17,
    reach: 18,
    period: 7.5,
    kind: "steady",
    piece,
  });

  const poseBreath = buildBreath(head, kind);
  const random = hashed(d.between(0, 100));
  /** Where it turns to breathe in the `n`th burst: across, and down, so that it pours onto the floor ahead of the party, clear of the title. */
  const aim = (n: number): [number, number] => [
    (random(n) - 0.5) * 1.05,
    random(n + 0.5) * 0.16 + 0.6,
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
