//@ backend dafny
/*
 * Pure state transitions for an artifact's progress track (inventory.ts):
 * marking progress, unlocking moves when the track fills, and clearing marks.
 * Proved with LemmaScript.
 */

export type ArtifactUnlockMode = "choose" | "sequential-replace" | "sequential";

export interface ArtifactTrackState {
  progress: number;
  unlocked: string[];
}

export interface ArtifactTrackSpec {
  capacity: number;
  unlockMode: ArtifactUnlockMode;
  unlockIds: string[];
}

function hasId(ids: readonly string[], target: string): boolean {
  //@ verify
  //@ ensures \result <==> exists(i, 0 <= i && i < ids.length && ids[i] === target)
  let i = 0;
  while (i < ids.length) {
    //@ invariant 0 <= i && i <= ids.length
    //@ invariant forall(k, 0 <= k && k < i ==> ids[k] !== target)
    //@ decreases ids.length - i
    if (ids[i] === target) return true;
    i++;
  }
  return false;
}

function availableUnlocks(unlockIds: readonly string[], unlocked: readonly string[]): string[] {
  //@ verify
  //@ ensures forall(i, 0 <= i && i < \result.length ==> !exists(u, 0 <= u && u < unlocked.length && unlocked[u] === \result[i]))
  let out: string[] = [];
  let i = 0;
  while (i < unlockIds.length) {
    //@ invariant 0 <= i && i <= unlockIds.length
    //@ invariant forall(k, 0 <= k && k < out.length ==> !exists(u, 0 <= u && u < unlocked.length && unlocked[u] === out[k]))
    //@ decreases unlockIds.length - i
    const id = unlockIds[i]!;
    if (!hasId(unlocked, id)) out = [...out, id];
    i++;
  }
  return out;
}

/** Advance an artifact track by one mark, returning null when the mark is rejected. */
export function stepArtifactTrack(
  state: ArtifactTrackState,
  spec: ArtifactTrackSpec,
  unlockId: string,
): ArtifactTrackState | null {
  //@ verify
  //@ requires spec.capacity >= 1
  //@ requires 0 <= state.progress && state.progress <= spec.capacity
  //@ requires forall(i, forall(j, 0 <= i && i < j && j < state.unlocked.length ==> state.unlocked[i] !== state.unlocked[j]))
  //@ ensures state.progress >= spec.capacity ==> \result === null
  //@ ensures \result !== null ==> 0 <= \result.progress && \result.progress <= spec.capacity
  //@ ensures \result !== null ==> forall(i, forall(j, 0 <= i && i < j && j < \result.unlocked.length ==> \result.unlocked[i] !== \result.unlocked[j]))
  //@ ensures state.progress + 1 < spec.capacity ==> \result !== null && \result.progress === state.progress + 1 && \result.unlocked === state.unlocked
  if (state.progress >= spec.capacity) return null;
  const nextProgress = state.progress + 1;
  if (nextProgress < spec.capacity) {
    return { progress: nextProgress, unlocked: state.unlocked };
  }
  const available = availableUnlocks(spec.unlockIds, state.unlocked);
  if (available.length === 0) {
    return { progress: spec.capacity, unlocked: state.unlocked };
  }
  if (spec.unlockMode === "choose") {
    if (unlockId === "" || !hasId(available, unlockId)) return null;
    return { progress: 0, unlocked: [...state.unlocked, unlockId] };
  }
  const selected = available[0]!;
  return {
    progress: 0,
    unlocked: spec.unlockMode === "sequential-replace" ? [selected] : [...state.unlocked, selected],
  };
}

/** Clear `amount` marks from an artifact track, or return null if out of range. */
export function clearArtifactProgress(progress: number, amount: number): number | null {
  //@ verify
  //@ requires progress >= 0
  //@ ensures \result === null <==> amount < 1 || amount > progress
  //@ ensures \result !== null ==> \result === progress - amount && 0 <= \result && \result < progress
  if (amount < 1 || amount > progress) return null;
  return progress - amount;
}
