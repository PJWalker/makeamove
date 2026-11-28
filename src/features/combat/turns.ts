//@ backend dafny
/*
 * Moving the turn along the initiative order, as positions in it. `index` is
 * whose turn it is, or -1 when it is no one's. Proved with LemmaScript.
 */

import type { Duration } from "../characters/types";

export interface Turn {
  index: number;
  round: number;
}

/** Step back a turn, wrapping to the previous round; there is nothing before round 1's first turn. */
export function stepBack(count: number, at: Turn): Turn {
  //@ verify
  //@ requires count > 0 && at.index >= -1 && at.index < count
  //@ ensures \result.index >= -1 && \result.index < count
  //@ ensures at.index <= 0 && at.round <= 1 ==> \result.index === at.index && \result.round === at.round
  //@ ensures at.index > 0 ==> \result.index === at.index - 1 && \result.round === at.round
  if (at.index <= 0 && at.round <= 1) return at;
  if (at.index <= 0) return { index: count - 1, round: at.round - 1 };
  return { index: at.index - 1, round: at.round };
}

/** Pass the turn to the next in order; after the last, a new round starts with the first. */
export function stepForward(count: number, at: Turn): Turn {
  //@ verify
  //@ requires count > 0 && at.index >= -1 && at.index < count
  //@ ensures \result.index >= 0 && \result.index < count
  //@ ensures at.index === count - 1 ? \result.index === 0 && \result.round === at.round + 1 : \result.round === at.round
  //@ ensures at.index >= 0 && at.index < count - 1 ==> \result.index === at.index + 1
  //@ ensures at.index < 0 ==> \result.index === 0
  //@ ensures at.index >= 0 && at.round >= 1 ==> stepBack(count, \result).index === at.index && stepBack(count, \result).round === at.round
  const wraps = at.index === count - 1;
  if (wraps) return { index: 0, round: at.round + 1 };
  return { index: at.index < 0 ? 0 : at.index + 1, round: at.round };
}

/** Who takes the turn when the one at `index` leaves: the next in order, or no one if they were alone. */
export function passedOn(count: number, index: number): number {
  //@ verify
  //@ requires count > 0 && index >= 0 && index < count
  //@ ensures count === 1 ? \result === -1 : \result >= 0 && \result < count && \result !== index
  if (count === 1) return -1;
  return index === count - 1 ? 0 : index + 1;
}

export type TickPoint = "end" | "start";

export interface DurationEntry {
  condition: string;
  rounds: number;
  of: string;
  tick: TickPoint;
}

export interface TickEntriesResult {
  left: DurationEntry[];
  expired: string[];
}

export function tickEntry(
  entry: DurationEntry,
  combatant: string,
  tick: TickPoint,
): DurationEntry | null {
  //@ verify
  //@ ensures (entry.of !== combatant || entry.tick !== tick) ==> \result === entry
  //@ ensures entry.of === combatant && entry.tick === tick && entry.rounds > 1 ==> \result !== null && \result.condition === entry.condition && \result.of === entry.of && \result.tick === entry.tick && \result.rounds === entry.rounds - 1
  //@ ensures entry.of === combatant && entry.tick === tick && entry.rounds <= 1 ==> \result === null
  if (entry.of !== combatant || entry.tick !== tick) return entry;
  if (entry.rounds > 1) return { ...entry, rounds: entry.rounds - 1 };
  return null;
}

/** Count down duration entries that tick at this point of `combatant`'s turn. */
export function tickDurationEntries(
  entries: readonly DurationEntry[],
  combatant: string,
  tick: TickPoint,
): TickEntriesResult {
  //@ verify
  //@ ensures \result.left.length + \result.expired.length === entries.length
  //@ ensures forall(i, 0 <= i && i < \result.left.length && \result.left[i].of === combatant && \result.left[i].tick === tick ==> \result.left[i].rounds >= 1)
  let left: DurationEntry[] = [];
  let expired: string[] = [];
  let i = 0;
  while (i < entries.length) {
    //@ invariant 0 <= i && i <= entries.length
    //@ invariant left.length + expired.length === i
    //@ invariant forall(k, 0 <= k && k < left.length && left[k].of === combatant && left[k].tick === tick ==> left[k].rounds >= 1)
    //@ decreases entries.length - i
    const entry = entries[i]!;
    const next = tickEntry(entry, combatant, tick);
    if (next === null) expired = [...expired, entry.condition];
    else left = [...left, next];
    i++;
  }
  return { left, expired };
}

/**
 * Count down the durations that tick at this point of this combatant's turn.
 * Returns the durations left and the conditions that ran out.
 */
export function tickDurations(
  durations: Record<string, Duration>,
  combatant: string,
  tick: TickPoint,
): { left: Record<string, Duration>; expired: string[] } {
  const entries: DurationEntry[] = Object.entries(durations).map(([condition, d]) => ({
    condition,
    rounds: d.rounds,
    of: d.of,
    tick: d.tick,
  }));
  const { left: leftEntries, expired } = tickDurationEntries(entries, combatant, tick);
  const left: Record<string, Duration> = {};
  for (const entry of leftEntries) {
    left[entry.condition] = {
      rounds: entry.rounds,
      of: entry.of,
      tick: entry.tick,
    };
  }
  return { left, expired };
}
