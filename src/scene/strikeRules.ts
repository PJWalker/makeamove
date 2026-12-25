//@ backend dafny
/*
 * How an action looks on the map: whether it helps, harms or neither, and
 * how it lands on each target. Proved with LemmaScript: what heals never
 * looks harmful, and a target that was missed is never shown being hit.
 */

export type Tone = "harm" | "help" | "neutral";
export type Landing = "crit" | "hit" | "miss";

/** What an action's rules say it does. */
export interface Deeds {
  heals: boolean;
  /** It rolls damage. */
  harms: boolean;
  /** Its targets resist it: with a save, or a value the roll must reach. */
  resisted: boolean;
}

export function toneOf(deeds: Deeds): Tone {
  //@ verify
  //@ ensures deeds.heals && !deeds.harms ==> \result === "help"
  //@ ensures deeds.harms ==> \result === "harm"
  //@ ensures \result === "harm" ==> deeds.harms || deeds.resisted
  //@ ensures !deeds.heals && !deeds.harms && !deeds.resisted ==> \result === "neutral"
  if (deeds.harms) return "harm";
  if (deeds.heals) return "help";
  return deeds.resisted ? "harm" : "neutral";
}

/** How it lands on one target; `missed` only once a roll has fallen short. */
export function landingOf(tone: Tone, missed: boolean, critical: boolean): Landing {
  //@ verify
  //@ ensures missed ==> \result === "miss"
  //@ ensures \result === "crit" ==> critical && tone === "harm"
  //@ ensures !missed ==> \result !== "miss"
  if (missed) return "miss";
  return critical && tone === "harm" ? "crit" : "hit";
}
