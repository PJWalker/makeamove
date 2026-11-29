import { generateKeyBetween } from "fractional-indexing";
import { newId } from "../../lib/ids";
import { byOrder } from "../../lib/order";
import type { AudioReference, Music, QueuedTrack, SoundEffect, SoundMaps, Track } from "./schema";
import { elapsedAt, locate, movedTo, pausedAt, resumedAt, stepped } from "./timeline";
import type { Playback, Repeat, Spot } from "./timeline";

/*
 * The GM's sound library and the shared music, as changes to the campaign.
 * Where the music has got to is never written as it plays: every device
 * reads it off the playback's anchor (timeline.ts) against the shared clock.
 * `now` is always shared-clock time.
 */

export interface PlaylistView {
  id: string;
  name: string;
  order: string;
}
export type TrackView = Track & { id: string };
export type SoundEffectView = SoundEffect & { id: string };

/** What's playing at a moment: the queued track and how far into it, in ms. */
export interface NowPlaying {
  queued: QueuedTrack;
  index: number;
  offset: number;
  playing: boolean;
}

export const playlistsOf = (m: SoundMaps): PlaylistView[] =>
  m.playlists
    .views()
    .map(([id, p]) => ({ id, ...p }))
    .toSorted(byOrder);

export const tracksIn = (m: SoundMaps, playlist: string): TrackView[] =>
  m.tracks
    .views()
    .flatMap(([id, t]) => (t.playlist === playlist ? [{ id, ...t }] : []))
    .toSorted(byOrder);

export const soundEffectsOf = (m: SoundMaps): SoundEffectView[] =>
  m.soundboard
    .views()
    .map(([id, s]) => ({ id, ...s }))
    .toSorted(byOrder);

const lastOrder = (items: { order: string }[]) => items.at(-1)?.order ?? null;

export function addPlaylist(m: SoundMaps, name: string): string {
  const id = newId();
  m.playlists.set(id, { name, order: generateKeyBetween(lastOrder(playlistsOf(m)), null) });
  return id;
}

export function renamePlaylist(m: SoundMaps, id: string, name: string) {
  const p = m.playlists.view(id);
  if (p) m.playlists.set(id, { ...p, name });
}

/** Delete a playlist and its tracks. Music already queued from it plays on. */
export function deletePlaylist(m: SoundMaps, id: string) {
  for (const t of tracksIn(m, id)) m.tracks.delete(t.id);
  m.playlists.delete(id);
}

export function addTrack(m: SoundMaps, playlist: string, name: string, audio: AudioReference) {
  const order = generateKeyBetween(lastOrder(tracksIn(m, playlist)), null);
  m.tracks.set(newId(), { name, playlist, order, audio });
}

export function renameTrack(m: SoundMaps, id: string, name: string) {
  const t = m.tracks.view(id);
  if (t) m.tracks.set(id, { ...t, name });
}

export function deleteTrack(m: SoundMaps, id: string) {
  m.tracks.delete(id);
}

export function addSoundEffect(m: SoundMaps, name: string, audio: AudioReference) {
  const order = generateKeyBetween(lastOrder(soundEffectsOf(m)), null);
  m.soundboard.set(newId(), { name, order, audio, volume: 1 });
}

export function updateSoundEffect(
  m: SoundMaps,
  id: string,
  patch: Partial<Pick<SoundEffect, "name" | "volume">>,
) {
  const s = m.soundboard.view(id);
  if (s) m.soundboard.set(id, { ...s, ...patch });
}

export function deleteSoundEffect(m: SoundMaps, id: string) {
  m.soundboard.delete(id);
}

// The shared music

export const musicOf = (m: SoundMaps): Music | undefined => m.sound.get("music");

const durationsOf = (music: Music) => music.queue.map((q) => q.audio.duration);

/** Where `music` puts the playback at `now`; index -1 once a queue that doesn't repeat has finished. */
export function spotOf(music: Music, now: number): Spot {
  return locate(durationsOf(music), music.playback, elapsedAt(music.playback, now));
}

export function nowPlaying(music: Music | undefined, now: number): NowPlaying | null {
  if (!music) return null;
  const { index, offset } = spotOf(music, now);
  const queued = music.queue[index];
  return queued ? { queued, index, offset, playing: music.playback.playing } : null;
}

function setPlayback(m: SoundMaps, music: Music, playback: Playback) {
  m.sound.set("music", { ...music, playback });
}

/** Play a playlist from one of its tracks, repeating as the music did before. */
export function playTrack(m: SoundMaps, playlist: string, track: string, now: number) {
  const queue = tracksIn(m, playlist).map((t) => ({ track: t.id, name: t.name, audio: t.audio }));
  const index = queue.findIndex((q) => q.track === track);
  if (index === -1) return;
  const before = musicOf(m)?.playback;
  const start: Playback = {
    playing: true,
    anchor: now,
    held: 0,
    repeat: before?.repeat ?? "queue",
    track: 0,
  };
  const music: Music = { playlist, queue, playback: start };
  setPlayback(
    m,
    music,
    movedTo(durationsOf(music), resumedAt(start, now), { index, offset: 0, now }),
  );
}

export function pauseMusic(m: SoundMaps, now: number) {
  const music = musicOf(m);
  if (music?.playback.playing) setPlayback(m, music, pausedAt(music.playback, now));
}

/** Play on; a queue that had finished starts again from its first track. */
export function resumeMusic(m: SoundMaps, now: number) {
  const music = musicOf(m);
  if (!music || music.playback.playing) return;
  const spot = spotOf(music, now);
  const durations = durationsOf(music);
  const resumed = resumedAt(music.playback, now);
  setPlayback(
    m,
    music,
    spot.index === -1 ? movedTo(durations, resumed, { index: 0, offset: 0, now }) : resumed,
  );
}

export function stopMusic(m: SoundMaps) {
  m.sound.delete("music");
}

/** Move within the track that's playing, to `offset` ms into it. */
export function seekMusic(m: SoundMaps, offset: number, now: number) {
  const music = musicOf(m);
  if (!music) return;
  const { index } = spotOf(music, now);
  const queued = music.queue[index];
  if (!queued) return;
  const at = Math.min(Math.max(0, Math.round(offset)), queued.audio.duration - 1);
  setPlayback(m, music, movedTo(durationsOf(music), music.playback, { index, offset: at, now }));
}

/** The next (1) or previous (-1) track in the queue, from its start. */
export function skipMusic(m: SoundMaps, step: -1 | 1, now: number) {
  const music = musicOf(m);
  if (!music) return;
  const { index } = spotOf(music, now);
  const from = index === -1 ? music.queue.length - 1 : index;
  const next = stepped(music.queue.length, from, step);
  setPlayback(
    m,
    music,
    movedTo(durationsOf(music), music.playback, { index: next, offset: 0, now }),
  );
}

/** Change how the queue repeats, staying where the music is. */
export function repeatMusic(m: SoundMaps, repeat: Repeat, now: number) {
  const music = musicOf(m);
  if (!music || music.playback.repeat === repeat) return;
  const spot = spotOf(music, now);
  const changed = { ...music.playback, repeat };
  setPlayback(
    m,
    music,
    spot.index === -1
      ? { playing: false, anchor: 0, held: 0, repeat, track: 0 }
      : movedTo(durationsOf(music), changed, { ...spot, now }),
  );
}

export const musicVolume = (m: SoundMaps): number => m.sound.get("volume");

export function setMusicVolume(m: SoundMaps, volume: number) {
  m.sound.set("volume", Math.min(1, Math.max(0, volume)));
}
