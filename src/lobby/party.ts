/* eslint-disable @typescript-eslint/no-magic-numbers */
import { TORCHLIGHT } from "./fire";
import dwarf from "./members/dwarf";
import ranger from "./members/ranger";
import { WISPLIGHT } from "./members/shared";
import type { Hold } from "./members/shared";
import warrior from "./members/warrior";
import wizard from "./members/wizard";
import type { Sculptor } from "./sculpt";
import type { Light } from "./sceneRecipe";
import { add, MOTION, scale } from "./splat";
import type { Vec3 } from "./splat";

/*
 * The adventuring party, seen from behind: a warrior, a dwarf, a ranger and
 * a wizard. Every scene has them, making their way into it.
 */

/** The wizard's wisp: a bright core in a blue haze, with sparks circling it. */
function wisp({ random, speck }: Sculptor, at: Vec3, light: number) {
  speck(at, 0.04, [2, 2, 2], 1, { light });
  speck(at, 0.1, [0.6, 0.85, 1.4], 0.8, { light });
  speck(at, 0.32, scale(WISPLIGHT, 0.12), 0.5, { light });
  speck(at, 0.8, scale(WISPLIGHT, 0.04), 0.4, { light });
  for (let index = 0; index < 5; index++) {
    const angle = random() * Math.PI * 2;
    const radius = 0.16 + random() * 0.12;
    speck(
      add(at, [Math.cos(angle) * radius, (random() - 0.5) * 0.1, Math.sin(angle) * radius]),
      0.012,
      [0.9, 1.1, 1.5],
      0.9,
      {
        light,
        motion: MOTION.orbit,
        phase: random(),
      },
    );
  }
}

export const PARTY = ["warrior", "dwarf", "ranger", "wizard"];

const MEMBERS = [warrior, dwarf, ranger, wizard];
/** How likely each is to carry a light, and to have a weapon out, by night. */
const ODDS = [
  { torch: 0.55, weapon: 0.3 },
  { torch: 0.25, weapon: 0.35 },
  { torch: 0.45, weapon: 0.3 },
  { torch: 0.6, weapon: 0.25 },
];
const GLOWS: Omit<Light, "at" | "scouts">[] = [
  { colour: TORCHLIGHT, reach: 6, period: 3.7 },
  { colour: scale(TORCHLIGHT, 0.9), reach: 5.5, period: 4.1 },
  { colour: scale(TORCHLIGHT, 0.85), reach: 5.5, period: 4.6 },
  { colour: WISPLIGHT, reach: 7, period: 2.9 },
];
const STAFFLIGHT = { colour: scale(WISPLIGHT, 0.55), reach: 5, period: 2.2 };

export interface Outing {
  /** Where the wizard's wisp goes to look, if it's out. */
  scouts: Vec3[];
  /** In daylight torches are mostly put away, and none need be lit. */
  daylight?: boolean;
  /** The index of the party's first light, after any the scene has numbered already. */
  first?: number;
}

/**
 * Sets the party down at four places, shuffled, each facing a random way and
 * holding a light, a weapon, or nothing, and returns the lights they carry.
 * By night at least one of them carries one.
 */
export function party(
  sculpt: Sculptor,
  places: readonly [Vec3, Vec3, Vec3, Vec3],
  { scouts, daylight = false, first = 0 }: Outing,
): Light[] {
  const { random } = sculpt;
  const spots = [...places];
  for (let index = spots.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [spots[index], spots[swap]] = [spots[swap]!, spots[index]!];
  }
  const holds = ODDS.map(({ torch: lit, weapon }): Hold => {
    const roll = random();
    if (roll < lit * (daylight ? 0.15 : 1)) return "torch";
    return roll < lit + weapon ? "weapon" : "none";
  });
  if (!daylight && !holds.includes("torch")) holds[Math.floor(random() * holds.length)] = "torch";
  const lights: Light[] = [];
  for (const [index, member] of MEMBERS.entries()) {
    const hold = holds[index] ?? "none";
    const facing = random() < 0.5 ? -1 : 1;
    const at = member(sculpt, { at: spots[index]!, facing, hold, light: first + lights.length });
    if (!at) continue;
    const wizardly = index === 3;
    if (wizardly && hold === "torch") wisp(sculpt, at, first + lights.length);
    const glow = wizardly && hold === "weapon" ? STAFFLIGHT : (GLOWS[index] ?? STAFFLIGHT);
    lights.push({
      ...glow,
      at,
      scouts: wizardly && hold === "torch" ? scouts : [],
      shifting: wizardly,
    });
  }
  return lights;
}
