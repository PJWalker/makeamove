import { isNothing, isNumber, isString, objectOf, oneOf } from "../../lib/guards";
import {
  addPlaylist,
  addSoundEffect,
  addTrack,
  deletePlaylist,
  deleteSoundEffect,
  deleteTrack,
  musicOf,
  pauseMusic,
  playTrack,
  renamePlaylist,
  renameTrack,
  repeatMusic,
  resumeMusic,
  seekMusic,
  setMusicVolume,
  skipMusic,
  soundEffectsOf,
  stopMusic,
  updateSoundEffect,
} from "../../features/sound/music";
import { isAudio } from "../../features/sound/schema";
import { listening, setListening } from "../../features/sound/listening";
import type { Availability } from "../../kernel/commands";
import { IconMute, IconPause, IconPlay, IconSound, IconStop } from "../../ui/icons";
import type { CampaignContext } from "../campaignContext";
import { command } from "./types";

/*
 * Sound: the GM runs the music and the soundboard for everyone; each player
 * sets how loud it plays for them. Playback changes aren't undoable: undoing
 * "pause" an hour later would make no sense to anyone listening.
 */

const now = (context: CampaignContext) => context.campaign.connection.clock.now();
const queued = (context: CampaignContext): Availability =>
  musicOf(context.campaign) !== undefined || "No music queued";
const isId = objectOf({ id: isString });
const REPEAT_TITLES = { off: "Don't Repeat", queue: "Repeat Playlist", track: "Repeat Track" };

export const playTrackCommand = command<{ playlist: string; track: string }>({
  id: "sound.playTrack",
  params: objectOf({ playlist: isString, track: isString }),
  title: "Play Track",
  icon: IconPlay,
  permission: "gm",
  undoGroup: false,
  run: (context, { playlist, track }) => {
    playTrack(context.campaign, playlist, track, now(context));
  },
});

export const playMusic = command({
  id: "sound.play",
  params: isNothing,
  title: (context) => (musicOf(context.campaign)?.playback.playing ? "Pause Music" : "Play Music"),
  aliases: ["pause", "resume", "music"],
  icon: IconPause,
  permission: "gm",
  available: queued,
  undoGroup: false,
  offers: () => [{ params: undefined }],
  run: (context) => {
    if (musicOf(context.campaign)?.playback.playing) pauseMusic(context.campaign, now(context));
    else resumeMusic(context.campaign, now(context));
  },
});

export const stopMusicCommand = command({
  id: "sound.stop",
  params: isNothing,
  title: "Stop Music",
  icon: IconStop,
  permission: "gm",
  available: queued,
  undoGroup: false,
  offers: () => [{ params: undefined }],
  run: ({ campaign }) => {
    stopMusic(campaign);
  },
});

export const skipTrack = command<{ step: -1 | 1 }>({
  id: "sound.skip",
  params: objectOf({ step: oneOf(1, -1) }),
  title: (_, { step }) => (step === 1 ? "Next Track" : "Previous Track"),
  permission: "gm",
  available: queued,
  undoGroup: false,
  offers: () => [{ params: { step: 1 } }, { params: { step: -1 } }],
  run: (context, { step }) => {
    skipMusic(context.campaign, step, now(context));
  },
});

export const seekTrack = command<{ offset: number }>({
  id: "sound.seek",
  params: objectOf({ offset: isNumber }),
  title: "Seek",
  permission: "gm",
  available: queued,
  undoGroup: false,
  run: (context, { offset }) => {
    seekMusic(context.campaign, offset, now(context));
  },
});

export const setRepeat = command<{ repeat: "off" | "queue" | "track" }>({
  id: "sound.repeat",
  params: objectOf({ repeat: oneOf("off", "queue", "track") }),
  title: (_, { repeat }) => REPEAT_TITLES[repeat],
  permission: "gm",
  available: queued,
  undoGroup: false,
  checked: (context, { repeat }) => musicOf(context.campaign)?.playback.repeat === repeat,
  offers: () => [
    { params: { repeat: "queue" } },
    { params: { repeat: "track" } },
    { params: { repeat: "off" } },
  ],
  run: (context, { repeat }) => {
    repeatMusic(context.campaign, repeat, now(context));
  },
});

export const setMusicVolumeCommand = command<{ volume: number }>({
  id: "sound.volume",
  params: objectOf({ volume: isNumber }),
  title: "Music Volume for Everyone",
  permission: "gm",
  undoGroup: "sound.volume",
  run: ({ campaign }, { volume }) => {
    setMusicVolume(campaign, volume);
  },
});

export const playSoundEffect = command<{ id: string }>({
  id: "sound.effect",
  params: isId,
  kind: "entry",
  title: (context, { id }) => context.campaign.soundboard.view(id)?.name ?? "Sound effect",
  source: "Soundboard",
  icon: IconSound,
  permission: "gm",
  available: (context, { id }) => context.campaign.soundboard.has(id) || "No such sound",
  transact: false,
  offers: (context) => soundEffectsOf(context.campaign).map((s) => ({ params: { id: s.id } })),
  run: (context, { id }) => {
    const effect = context.campaign.soundboard.view(id);
    if (effect) context.campaign.connection.cues.play(effect.audio, effect.volume);
  },
});

export const toggleMute = command({
  id: "sound.mute",
  params: isNothing,
  title: "Mute the Table's Sound",
  aliases: ["mute", "unmute", "silence"],
  icon: IconMute,
  transact: false,
  checked: () => listening.value.muted,
  offers: () => [{ params: undefined }],
  run: () => {
    setListening({ muted: !listening.value.muted });
  },
});

// The GM's library

export const newPlaylist = command<{ name: string }>({
  id: "sound.newPlaylist",
  params: objectOf({ name: isString }),
  title: "New Playlist",
  permission: "gm",
  run: ({ campaign }, { name }) => addPlaylist(campaign, name),
});

export const renamePlaylistCommand = command<{ id: string; name: string }>({
  id: "sound.renamePlaylist",
  params: objectOf({ id: isString, name: isString }),
  title: "Rename Playlist",
  permission: "gm",
  run: ({ campaign }, { id, name }) => {
    renamePlaylist(campaign, id, name);
  },
});

export const deletePlaylistCommand = command<{ id: string }>({
  id: "sound.deletePlaylist",
  params: isId,
  title: "Delete Playlist…",
  permission: "gm",
  danger: true,
  confirm: (context, { id }) => {
    const name = context.campaign.playlists.view(id)?.name ?? "this playlist";
    return {
      title: "Delete Playlist",
      body: `Delete ${name} and its tracks?`,
      subject: name,
      confirmLabel: "Delete",
      danger: true,
    };
  },
  run: ({ campaign }, { id }) => {
    deletePlaylist(campaign, id);
  },
});

export const addTrackCommand = command<{
  playlist: string;
  name: string;
  audio: { hash: string; mime: string; duration: number };
}>({
  id: "sound.addTrack",
  params: objectOf({ playlist: isString, name: isString, audio: isAudio }),
  title: "Add Track",
  permission: "gm",
  run: ({ campaign }, { playlist, name, audio }) => {
    addTrack(campaign, playlist, name, audio);
  },
});

export const renameTrackCommand = command<{ id: string; name: string }>({
  id: "sound.renameTrack",
  params: objectOf({ id: isString, name: isString }),
  title: "Rename Track",
  permission: "gm",
  run: ({ campaign }, { id, name }) => {
    renameTrack(campaign, id, name);
  },
});

export const deleteTrackCommand = command<{ id: string }>({
  id: "sound.deleteTrack",
  params: isId,
  title: "Delete Track",
  permission: "gm",
  danger: true,
  run: ({ campaign }, { id }) => {
    deleteTrack(campaign, id);
  },
});

export const addSoundEffectCommand = command<{
  name: string;
  audio: { hash: string; mime: string; duration: number };
}>({
  id: "sound.addEffect",
  params: objectOf({ name: isString, audio: isAudio }),
  title: "Add Sound Effect",
  permission: "gm",
  run: ({ campaign }, { name, audio }) => {
    addSoundEffect(campaign, name, audio);
  },
});

export const updateSoundEffectCommand = command<{ id: string; name?: string; volume?: number }>({
  id: "sound.updateEffect",
  params: objectOf({ id: isString }),
  title: "Change Sound Effect",
  permission: "gm",
  undoGroup: ({ id }) => `sound.effect.${id}`,
  run: ({ campaign }, { id, name, volume }) => {
    updateSoundEffect(campaign, id, {
      ...(isString(name) ? { name } : {}),
      ...(isNumber(volume) ? { volume: Math.min(1, Math.max(0, volume)) } : {}),
    });
  },
});

export const deleteSoundEffectCommand = command<{ id: string }>({
  id: "sound.deleteEffect",
  params: isId,
  title: "Delete Sound Effect",
  permission: "gm",
  danger: true,
  run: ({ campaign }, { id }) => {
    deleteSoundEffect(campaign, id);
  },
});

export const soundCommands = [
  playMusic,
  stopMusicCommand,
  skipTrack,
  setRepeat,
  toggleMute,
  playSoundEffect,
  playTrackCommand,
  seekTrack,
  setMusicVolumeCommand,
  newPlaylist,
  renamePlaylistCommand,
  deletePlaylistCommand,
  addTrackCommand,
  renameTrackCommand,
  deleteTrackCommand,
  addSoundEffectCommand,
  updateSoundEffectCommand,
  deleteSoundEffectCommand,
];
