import type { CharacterView } from "../../features/characters/types";
import type { Roll } from "../../features/dice/notation";
import type { DataValue } from "../types";
import {
  autofails,
  chaosOf,
  chaosOn,
  effectiveThrees,
  resultOf,
  skillChaos,
  skillResult,
  threesOn,
} from "./dice";
import { SPONSORSHIP_DIE, hasOpened } from "./playwall";
import { QUALITIES, qaResource } from "./qualities";

/*
 * How a Triangle Agency roll is written and read. The formula carries
 * everything: the Quality as the d4s' (or d10's) label, the Playwall's extra
 * dice under their own names, and Burnout, QAs spent and the Sponsorship
 * Die's 3s as labelled numbers.
 */

export const BURNOUT = "Burnout";
export const QA = "QA";
export const SPONSORSHIP = "Sponsorship";
const SIX_SIDED = "Six-Sided Die";
const SPONSORSHIP_LABEL = "Sponsorship Die";
export const SKILL_CHECK_LABEL = "Skill: Check!";

const D8 = 8;
const D10 = 10;
const D20 = 20;
const MIN_FACE = 1;

export const SKILL_CHECK_ACTION = "skill-check";
export const ASK_THE_AGENCY = "ask-the-agency";

/** Roll modes: the Playwall's d6 and d10, which an Agent may choose before an ability roll. */
export const MODES = [
  { id: "d6", label: "With the d6", d6: true, d10: false },
  { id: "d10", label: "With the d10", d6: false, d10: true },
  { id: "d10-d6", label: "With the d10 and d6", d6: true, d10: true },
];

interface FormulaContext {
  stat: string | undefined;
  character: CharacterView;
  action?: { id: string } | undefined;
  campaign: Record<string, DataValue>;
  mode?: string | undefined;
}

/** A check's formula: six d4s with the Quality (or the d10), any extra dice, and the campaign's Burnout. */
export function formulaFor({ stat, character, action, campaign, mode }: FormulaContext) {
  const quality = QUALITIES.find((q) => q.id === stat);
  if (action?.id === SKILL_CHECK_ACTION) {
    const qa = quality ? (character.resources[qaResource(quality.id)] ?? 0) : 0;
    return `1d20[${SKILL_CHECK_LABEL}]+${String(qa)}[${quality?.name ?? QA} QA]`;
  }
  const name = quality?.name ?? "Roll";
  const chosen = MODES.find((m) => m.id === mode);
  const burnout = Math.max(0, Math.floor(Number(campaign["burnout"] ?? 0)));
  return [
    chosen?.d10 ? `1d10[${name}]` : `6d4[${name}]`,
    chosen?.d6 ? `+1d6[${SIX_SIDED}]` : "",
    action?.id === ASK_THE_AGENCY && hasOpened(character, SPONSORSHIP_DIE)
      ? `+1d8[${SPONSORSHIP_LABEL}]`
      : "",
    burnout ? `+${String(burnout)}[${BURNOUT}]` : "",
  ].join("");
}

/** The sum of a roll's numbers with this label: its Burnout, or the QAs spent on it. */
const chips = (roll: Roll | undefined, label: string) => {
  let sum = 0;
  for (const term of roll?.terms ?? [])
    if (term.kind === "flat" && term.label === label) sum += term.sign * term.value;
  return sum;
};

/** A d20 Skill: Check!: the die, and the QAs added to it. */
function readSkillCheck(roll: Roll, face: number) {
  const result = skillResult(face, roll.total - face);
  return {
    quality: undefined,
    skill: true,
    threes: 0,
    result,
    chaos: skillChaos(face, result),
    sponsor: 0,
  };
}

/**
 * What a roll comes to: the Quality it was made with, how many 3s count, its
 * result and its Chaos, and the 3s on a Sponsorship Die not yet included or
 * subtracted. QAs spent on a d10 roll turn the d10 up or down instead.
 */
export function readRoll(roll: Roll | undefined, natural: number[] = []) {
  const terms = roll?.terms.flatMap((term) => (term.kind === "dice" ? [term] : [])) ?? [];
  const first = terms[0]?.dice[0];
  if (roll && first?.sides === D20) return readSkillCheck(roll, first.value);
  const dice = roll
    ? terms.flatMap((term) => term.dice.filter((die) => !die.disabled))
    : natural.map((value) => ({ sides: 4, value }));
  const burnout = Math.max(0, chips(roll, BURNOUT));
  const qa = chips(roll, QA);
  const sponsored = chips(roll, SPONSORSHIP);
  const d10 = dice.some((die) => die.sides === D10);
  let rolled = 0;
  let kept = 0;
  let misses = 0;
  let sponsor = 0;
  let autofail = false;
  for (const die of dice) {
    if (die.sides === D8) {
      sponsor += threesOn(D8, die.value);
      continue;
    }
    const face = die.sides === D10 ? Math.min(Math.max(die.value + qa, MIN_FACE), D10) : die.value;
    rolled += threesOn(die.sides, die.value);
    kept += threesOn(die.sides, face);
    misses += chaosOn(die.sides, face);
    autofail ||= autofails(die.sides, face);
  }
  const threes = effectiveThrees(kept, burnout, (d10 ? 0 : qa) + sponsored);
  const result = resultOf({ rolled, kept: threes, d10, autofail });
  return {
    quality: terms[0]?.label,
    skill: false,
    threes,
    result,
    chaos: chaosOf(misses, burnout, result),
    sponsor: sponsored === 0 ? sponsor : 0,
  };
}

/** What a check's card shows in place of its total. */
export function summary(roll: Roll) {
  const { skill, threes, chaos } = readRoll(roll);
  const counted = skill ? String(roll.total) : `${String(threes)} × 3`;
  return `${counted} · ${String(chaos)} Chaos`;
}
