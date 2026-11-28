import { arrayOf, isBoolean, isNumber, isString, objectOf, oneOf } from "../../lib/guards";
import type { Guard } from "../../lib/guards";
import { collection, lww, record } from "../../data/schema";
import type { Root } from "../../data/schema";
import type { Playback } from "./timeline";

/*
 * The campaign's sound: the GM's playlists of music, the soundboard of
 * one-shot effects, and what music is playing for everyone. Audio files live
 * in the blob store by hash, like images; only these references are synced.
 */

/** An audio file in the blob store. */
export interface AudioReference {
  hash: string;
  mime: string;
  /** Whole milliseconds; at least 1. */
  duration: number;
}

export interface Track {
  name: string;
  playlist: string;
  order: string;
  audio: AudioReference;
}

export interface SoundEffect {
  name: string;
  order: string;
  audio: AudioReference;
  /** 0 to 1, set by the GM. */
  volume: number;
}

/** A track as it was queued: a copy, so editing or deleting the playlist doesn't jump the music. */
export interface QueuedTrack {
  track: string;
  name: string;
  audio: AudioReference;
}

/** What music is playing for everyone (timeline.ts reads where it's got to). */
export interface Music {
  /** The playlist the queue came from, if it's still there. */
  playlist: string;
  queue: QueuedTrack[];
  playback: Playback;
}

const isWhole: Guard<number> = (v): v is number => isNumber(v) && Number.isInteger(v);

export const isAudio: Guard<AudioReference> = objectOf({
  hash: (v: unknown): v is string => isString(v) && /^[\da-f]{64}$/.test(v),
  mime: isString,
  duration: (v: unknown): v is number => isWhole(v) && v > 0,
});

const isTrack: Guard<Track> = objectOf({
  name: isString,
  playlist: isString,
  order: isString,
  audio: isAudio,
});

const isSoundEffect: Guard<SoundEffect> = objectOf({
  name: isString,
  order: isString,
  audio: isAudio,
  volume: isNumber,
});

const isPlayback: Guard<Playback> = objectOf({
  playing: isBoolean,
  anchor: isWhole,
  held: isWhole,
  repeat: oneOf("off", "queue", "track"),
  track: isWhole,
});

const isQueuedTrack: Guard<QueuedTrack> = objectOf({
  track: isString,
  name: isString,
  audio: isAudio,
});

/** Music whose playback points into its queue. */
const isMusic = (v: unknown): v is Music =>
  objectOf({ playlist: isString, queue: arrayOf(isQueuedTrack), playback: isPlayback })(v) &&
  v.queue.length > 0 &&
  v.playback.track >= 0 &&
  v.playback.track < v.queue.length;

export const soundShape = {
  playlists: collection(lww(objectOf({ name: isString, order: isString })), "playlist"),
  tracks: collection(lww(isTrack), "track"),
  soundboard: collection(lww(isSoundEffect), "sound effect"),
  sound: record({
    /** Nothing queued when missing. */
    music: lww(isMusic),
    /** The music's volume for everyone, 0 to 1. */
    volume: lww(isNumber).or(0.6),
  }),
};

export type SoundMaps = Root<typeof soundShape>;
