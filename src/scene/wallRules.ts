//@ backend dafny
/*
 * When walls show, and when they can be picked. Proved with LemmaScript:
 * players never see or pick one, the GM always sees doors, other walls show to
 * the GM only while they can be selected or built, and the Select tool picks
 * exactly the walls that show.
 */

/** What decides whether a wall shows on this device. */
export interface WallSight {
  gm: boolean;
  /** It's a door, which the GM opens and shuts in play. */
  door: boolean;
  /** The Select tool is in use. */
  selecting: boolean;
  /** The Select tool's options let it pick walls. */
  picksWalls: boolean;
  /** The Walls tool is in use. */
  building: boolean;
}

/** The part of that which depends on the tool in use. */
export type WallMode = Pick<WallSight, "building" | "picksWalls" | "selecting">;

/** Whether a wall can be picked; `anySort` is false with a tool that picks only the sort of thing it makes. */
export function wallPicks(s: WallSight, anySort: boolean): boolean {
  //@ verify
  //@ ensures !s.gm ==> !\result
  //@ ensures !s.door && !s.picksWalls ==> !\result
  //@ ensures s.selecting && !s.building && anySort ==> \result === wallShows(s)
  return s.gm && anySort && (s.door || s.picksWalls);
}

/** Whether a wall shows. */
export function wallShows(s: WallSight): boolean {
  //@ verify
  //@ ensures !s.gm ==> !\result
  //@ ensures s.gm && s.door ==> \result
  //@ ensures s.gm && s.selecting && s.picksWalls ==> \result
  //@ ensures s.gm && s.building ==> \result
  //@ ensures \result && !s.door ==> s.building || (s.selecting && s.picksWalls)
  return s.gm && (s.door || s.building || (s.selecting && s.picksWalls));
}
