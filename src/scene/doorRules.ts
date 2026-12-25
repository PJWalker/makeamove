//@ backend dafny
/*
 * Who sees a door. Walls and doors are the GM's, but once players have seen
 * a door open they know it's there. Proved with LemmaScript: a door is never
 * shown to a player, nor given away, unless it has stood open in their
 * characters' sight or the GM chose to show it, so a secret door stays secret.
 */

/** What players know of a door: nothing yet, that it's there, or nothing whatever happens (the GM's choice). */
export type DoorKnown = "known" | "secret" | "unfound";

/** Whether a door shows to this device. */
export function doorShows(gm: boolean, door: boolean, known: DoorKnown): boolean {
  //@ verify
  //@ ensures !door ==> !\result
  //@ ensures !gm && known !== "known" ==> !\result
  //@ ensures door && (gm || known === "known") ==> \result
  return door && (gm || known === "known");
}

/** What players know of a door, given whether it's open and in their characters' sight. */
export function doorLearned(known: DoorKnown, open: boolean, inSight: boolean): DoorKnown {
  //@ verify
  //@ ensures known !== "unfound" ==> \result === known
  //@ ensures \result === "known" && known !== "known" ==> open && inSight
  //@ ensures doorShows(false, true, \result) && !doorShows(false, true, known) ==> open && inSight
  //@ ensures doorLearned(\result, open, inSight) === \result
  if (known === "unfound" && open && inSight) return "known";
  return known;
}
