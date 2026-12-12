//@ backend dafny
/*
 * Reading a Triangle Agency roll. Six d4s, where each 3 is a success, or a
 * d10 in their place, which counts its own number of 3s unless it shows a 3.
 * The Playwall's d6 adds a 3 for a 3 and two for a 6. Burnout takes 3s away
 * (and adds to Chaos); Quality Assurances spent after the roll add or remove
 * them. Exactly three is Triscendence, and seven rolled is UNL3ASH; neither
 * makes Chaos. The d20 Skill: Check! succeeds over 10. Proved with LemmaScript.
 */

export type TriangleResult = "failure" | "success" | "triscendence" | "unl3ash";

/** The face that counts as a success, and how many of them make Triscendence. */
const TRIANGLE = 3;
/** A d6's or d8's 6 counts as two 3s. */
const DOUBLE_TRIANGLE = 6;
/** How many 3s rolled at once make UNL3ASH. */
const UNL3ASH = 7;
/** A Skill: Check! that shows this fails outright. */
const FUMBLE = 7;
/** A Skill: Check! succeeds over this. */
const SKILL_TARGET = 10;
/** The extra dice, by their sides. */
const D6 = 6;
const D8 = 8;
const D10 = 10;

/** The 3s one die shows: a 3, or two on a d6's or d8's 6; a d10 shows its own number of them, unless that's 3. */
export function threesOn(sides: number, value: number): number {
  //@ verify
  //@ requires value >= 0
  //@ ensures \result >= 0
  //@ ensures sides === 4 ==> (\result === 1 <==> value === 3) && \result <= 1
  //@ ensures sides === 10 && value === 3 ==> \result === 0
  //@ ensures sides === 10 && value !== 3 ==> \result === value
  if (sides === D10) return value === TRIANGLE ? 0 : value;
  if (value === TRIANGLE) return 1;
  if (value === DOUBLE_TRIANGLE && (sides === D6 || sides === D8)) return 2;
  return 0;
}

/** The Chaos one die makes: a d10 its number, a d8 none, and any other die one unless it shows a 3. */
export function chaosOn(sides: number, value: number): number {
  //@ verify
  //@ requires value >= 0
  //@ ensures \result >= 0
  //@ ensures sides === 4 ==> (\result === 0 <==> value === 3)
  //@ ensures sides === 10 ==> \result === value
  if (sides === D10) return value;
  if (sides === D8) return 0;
  return threesOn(sides, value) > 0 ? 0 : 1;
}

/** Whether a die fails the roll outright: a d10 showing 3. */
export function autofails(sides: number, value: number): boolean {
  //@ verify
  //@ ensures \result <==> sides === 10 && value === 3
  return sides === D10 && value === TRIANGLE;
}

/** The 3s a roll counts: those rolled, less Burnout (never below none), plus the QA spent on it, never below none. */
export function effectiveThrees(threes: number, burnout: number, qa: number): number {
  //@ verify
  //@ requires threes >= 0 && burnout >= 0
  //@ ensures \result >= 0
  //@ ensures burnout >= threes && qa <= 0 ==> \result === 0
  //@ ensures burnout <= threes && threes - burnout + qa >= 0 ==> \result === threes - burnout + qa
  const kept = Math.max(threes - burnout, 0);
  return Math.max(kept + qa, 0);
}

/** What a roll's dice came to. */
export interface Pool {
  /** The 3s the dice showed, before anything adjusts them. */
  rolled: number;
  /** The 3s that count, after Burnout and QAs. */
  kept: number;
  /** Rolled with the d10, which can't reach Triscendence. */
  d10: boolean;
  /** The d10 showed a 3. */
  autofail: boolean;
}

/**
 * What a roll means: a failure if the d10 showed a 3 or no 3s count, UNL3ASH
 * if seven 3s were rolled, Triscendence on exactly three without the d10, and
 * otherwise a success.
 */
export function resultOf(pool: Pool): TriangleResult {
  //@ verify
  //@ ensures pool.autofail ==> \result === "failure"
  //@ ensures !pool.autofail && pool.rolled === 7 ==> \result === "unl3ash"
  //@ ensures \result === "triscendence" <==> !pool.autofail && pool.rolled !== 7 && !pool.d10 && pool.kept === 3
  //@ ensures \result === "failure" <==> pool.autofail || (pool.rolled !== 7 && pool.kept <= 0)
  if (pool.autofail) return "failure";
  if (pool.rolled === UNL3ASH) return "unl3ash";
  if (!pool.d10 && pool.kept === TRIANGLE) return "triscendence";
  return pool.kept > 0 ? "success" : "failure";
}

/** The Chaos a roll makes: its dice's, plus the Burnout; none on Triscendence or UNL3ASH. */
export function chaosOf(misses: number, burnout: number, result: TriangleResult): number {
  //@ verify
  //@ requires misses >= 0 && burnout >= 0
  //@ ensures \result >= 0
  //@ ensures result === "triscendence" || result === "unl3ash" ==> \result === 0
  //@ ensures result === "success" || result === "failure" ==> \result === misses + burnout
  if (result === "triscendence" || result === "unl3ash") return 0;
  return misses + burnout;
}

/** A Skill: Check!: a 3 is Triscendence, a 7 fails, and otherwise it succeeds if the d20 and the QAs come to over 10. */
export function skillResult(face: number, qa: number): TriangleResult {
  //@ verify
  //@ ensures face === 3 ==> \result === "triscendence"
  //@ ensures face === 7 ==> \result === "failure"
  //@ ensures face !== 3 && face !== 7 ==> (\result === "success" <==> face + qa > 10)
  //@ ensures \result !== "unl3ash"
  if (face === TRIANGLE) return "triscendence";
  if (face === FUMBLE) return "failure";
  return face + qa > SKILL_TARGET ? "success" : "failure";
}

/** The Chaos a Skill: Check! makes: the d20's number, if it failed. */
export function skillChaos(face: number, result: TriangleResult): number {
  //@ verify
  //@ requires face >= 0
  //@ ensures \result >= 0
  //@ ensures result === "failure" ==> \result === face
  //@ ensures result !== "failure" ==> \result === 0
  return result === "failure" ? face : 0;
}
