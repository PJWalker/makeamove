//@ backend dafny
/*
 * Reading a Triangle Agency roll: six d4s, where each 3 is a success. Burnout
 * takes 3s away (and adds to Chaos), and Quality Assurances spent after the
 * roll add or remove 3s. Exactly three is Triscendence, which makes no Chaos.
 * Proved with LemmaScript.
 */

export type TriangleResult = "failure" | "success" | "triscendence";

/** The face that counts as a success, and how many of them make Triscendence. */
const TRIANGLE = 3;

/** How many of the dice show 3. */
export function countThrees(values: readonly number[]): number {
  //@ verify
  //@ ensures 0 <= \result && \result <= values.length
  let count = 0;
  let i = 0;
  while (i < values.length) {
    //@ invariant 0 <= i && i <= values.length
    //@ invariant 0 <= count && count <= i
    //@ decreases values.length - i
    if (values[i] === TRIANGLE) count++;
    i++;
  }
  return count;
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

/** What a count of 3s means: exactly three is Triscendence, any other is a success, none a failure. */
export function resultOf(threes: number): TriangleResult {
  //@ verify
  //@ ensures \result === "triscendence" <==> threes === 3
  //@ ensures \result === "failure" <==> threes <= 0
  if (threes === TRIANGLE) return "triscendence";
  return threes > 0 ? "success" : "failure";
}

/** The Chaos a roll makes: one for each die that isn't a 3, plus the Burnout; none on Triscendence. */
export function chaosOf(misses: number, burnout: number, triscendence: boolean): number {
  //@ verify
  //@ requires misses >= 0 && burnout >= 0
  //@ ensures \result >= 0
  //@ ensures triscendence ==> \result === 0
  //@ ensures !triscendence ==> \result === misses + burnout
  if (triscendence) return 0;
  return misses + burnout;
}
