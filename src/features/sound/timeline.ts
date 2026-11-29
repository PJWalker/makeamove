/*
 * Where shared music is at any moment, as plain integers so every device
 * works it out the same way from the same stored state. Nobody has to write
 * "the next track has started": a playing queue is anchored to the shared
 * clock, and each device reads the track and offset off that anchor.
 * Proved with LemmaScript: the spot is always inside a real track, it is the
 * exact place `elapsed` reaches, and every control the GM uses (pause, resume,
 * play a track, seek, change repeat) lands where it says.
 *
 * Times are milliseconds. `elapsed` counts from the start of the queue, or,
 * when repeating one track, from the start of that track.
 */

export type Repeat = "off" | "queue" | "track";

export interface Playback {
  playing: boolean;
  /** While playing: the shared-clock time at which `elapsed` was 0. */
  anchor: number;
  /** While paused: `elapsed` when it was paused. */
  held: number;
  repeat: Repeat;
  /** The track that repeats on its own, when `repeat` is "track". */
  track: number;
}

/** A place in the queue: a track and how far into it, or index -1 once a non-repeating queue has finished. */
export interface Spot {
  index: number;
  offset: number;
}

/**
 * How long the first `count` tracks last together.
 * @public Used by the proofs' specs.
 */
export function before(durations: number[], count: number): number {
  //@ verify
  //@ requires 0 <= count && count <= durations.length
  //@ decreases count
  if (count === 0) return 0;
  return before(durations, count - 1) + durations[count - 1]!;
}

/** The track `left` falls in, counting from the start of track `index`, and how far into it. */
function walk(durations: number[], index: number, left: number): Spot {
  //@ verify
  //@ requires durations.length > 0 && forall(k: nat, k < durations.length ==> durations[k] > 0) && 0 <= index && index <= durations.length
  //@ requires 0 <= left && before(durations, index) + left < before(durations, durations.length)
  //@ ensures index <= \result.index && \result.index < durations.length
  //@ ensures 0 <= \result.offset && \result.offset < durations[\result.index]
  //@ ensures before(durations, \result.index) + \result.offset === before(durations, index) + left
  //@ decreases durations.length - index
  if (index >= durations.length) return { index: 0, offset: 0 };
  if (left < durations[index]!) return { index, offset: left };
  return walk(durations, index + 1, left - durations[index]!);
}

/** Where `elapsed` puts music that repeats as `p` does. */
export function locate(durations: number[], p: Playback, elapsed: number): Spot {
  //@ verify
  //@ requires durations.length > 0 && forall(k: nat, k < durations.length ==> durations[k] > 0)
  //@ requires 0 <= p.track && p.track < durations.length && elapsed >= 0
  //@ ensures before(durations, durations.length) > 0
  //@ ensures \result.index === -1 || (0 <= \result.index && \result.index < durations.length && 0 <= \result.offset && \result.offset < durations[\result.index])
  //@ ensures p.repeat === "track" ==> \result.index === p.track && \result.offset === elapsed % durations[p.track]
  //@ ensures p.repeat === "queue" ==> \result.index >= 0 && before(durations, \result.index) + \result.offset === elapsed % before(durations, durations.length)
  //@ ensures p.repeat === "off" ==> (\result.index === -1) === (elapsed >= before(durations, durations.length))
  //@ ensures p.repeat === "off" && \result.index >= 0 ==> before(durations, \result.index) + \result.offset === elapsed
  if (p.repeat === "track") return { index: p.track, offset: elapsed % durations[p.track]! };
  const total = before(durations, durations.length);
  if (p.repeat === "queue") return walk(durations, 0, elapsed % total);
  if (elapsed >= total) return { index: -1, offset: 0 };
  return walk(durations, 0, elapsed);
}

/** How far the music has got at shared-clock time `now`. */
export function elapsedAt(p: Playback, now: number): number {
  //@ verify
  //@ ensures \result >= 0
  return p.playing ? Math.max(0, now - p.anchor) : Math.max(0, p.held);
}

/** The music held where it is at `now`. */
export function pausedAt(p: Playback, now: number): Playback {
  //@ verify
  //@ ensures !\result.playing && \result.held === elapsedAt(p, now)
  //@ ensures \result.repeat === p.repeat && \result.track === p.track
  return { playing: false, anchor: 0, held: elapsedAt(p, now), repeat: p.repeat, track: p.track };
}

/** The music playing on from where it is at `now`. */
export function resumedAt(p: Playback, now: number): Playback {
  //@ verify
  //@ ensures \result.playing && elapsedAt(\result, now) === elapsedAt(p, now)
  //@ ensures \result.repeat === p.repeat && \result.track === p.track
  return {
    playing: true,
    anchor: now - elapsedAt(p, now),
    held: 0,
    repeat: p.repeat,
    track: p.track,
  };
}

/** The music moved to `elapsed` at `now`, still playing or paused as it was. */
export function soughtTo(p: Playback, elapsed: number, now: number): Playback {
  //@ verify
  //@ requires elapsed >= 0
  //@ ensures elapsedAt(\result, now) === elapsed && \result.playing === p.playing
  //@ ensures \result.repeat === p.repeat && \result.track === p.track
  if (p.playing)
    return { playing: true, anchor: now - elapsed, held: 0, repeat: p.repeat, track: p.track };
  return { playing: false, anchor: 0, held: elapsed, repeat: p.repeat, track: p.track };
}

/** The `elapsed` that puts music repeating as `p` does at `spot`. */
function elapsedFor(durations: number[], p: Playback, spot: Spot): number {
  //@ verify
  //@ requires durations.length > 0 && forall(k: nat, k < durations.length ==> durations[k] > 0)
  //@ requires 0 <= spot.index && spot.index < durations.length
  //@ requires 0 <= spot.offset && spot.offset < durations[spot.index]
  //@ ensures \result >= 0
  //@ ensures p.repeat === "track" ==> \result === spot.offset
  //@ ensures p.repeat !== "track" ==> \result === before(durations, spot.index) + spot.offset
  //@ ensures p.repeat !== "track" ==> \result < before(durations, durations.length)
  if (p.repeat === "track") return spot.offset;
  return before(durations, spot.index) + spot.offset;
}

/** A place in the queue, at a moment: where the GM sends the music. */
export interface Cue {
  index: number;
  offset: number;
  now: number;
}

/**
 * The music at `cue`, still playing or paused, and repeating, as `p` was.
 * Playing a track from its start, seeking within it, and changing how the
 * queue repeats (staying where the music is) are all moves to a cue.
 */
export function movedTo(durations: number[], p: Playback, cue: Cue): Playback {
  //@ verify
  //@ requires durations.length > 0 && forall(k: nat, k < durations.length ==> durations[k] > 0)
  //@ requires 0 <= cue.index && cue.index < durations.length
  //@ requires 0 <= cue.offset && cue.offset < durations[cue.index]
  //@ ensures \result.playing === p.playing && \result.repeat === p.repeat && \result.track === cue.index
  //@ ensures locate(durations, \result, elapsedAt(\result, cue.now)).index === cue.index
  //@ ensures locate(durations, \result, elapsedAt(\result, cue.now)).offset === cue.offset
  const spot = { index: cue.index, offset: cue.offset };
  return soughtTo(
    { playing: p.playing, anchor: p.anchor, held: p.held, repeat: p.repeat, track: cue.index },
    elapsedFor(durations, p, spot),
    cue.now,
  );
}

/** The track `step` places on from `index` (-1 back, 1 on), wrapping around the queue. */
export function stepped(count: number, index: number, step: number): number {
  //@ verify
  //@ requires count > 0 && 0 <= index && index < count && (step === 1 || step === -1)
  //@ ensures 0 <= \result && \result < count
  //@ ensures count > 1 ==> \result !== index
  if (step === 1) return index === count - 1 ? 0 : index + 1;
  return index === 0 ? count - 1 : index - 1;
}
