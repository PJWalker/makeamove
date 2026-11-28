import { useEffect, useState } from "react";
import type { Campaign } from "../campaign/campaign";
import { listening, setListening } from "../features/sound/listening";
import { musicOf, musicVolume, nowPlaying, playlistsOf, tracksIn } from "../features/sound/music";
import type { PlaylistView } from "../features/sound/music";
import type { Repeat } from "../features/sound/timeline";
import { useQuery } from "../ui/useQuery";
import { Button } from "../ui/Button";
import { CommitInput } from "../ui/CommitInput";
import { List, ListGroup, ListRow } from "../ui/List";
import { Segmented } from "../ui/Segmented";
import {
  IconAdd,
  IconDelete,
  IconMusic,
  IconMute,
  IconNextTurn,
  IconPause,
  IconPlay,
  IconPreviousTurn,
  IconRename,
  IconSound,
  IconStop,
} from "../ui/icons";
import { can } from "../workspace/commands/views";
import { useCampaign } from "../workspace/campaignContext";
import {
  addTrackCommand,
  deletePlaylistCommand,
  deleteTrackCommand,
  newPlaylist,
  playMusic,
  playTrackCommand,
  renamePlaylistCommand,
  renameTrackCommand,
  seekTrack,
  setMusicVolumeCommand,
  setRepeat,
  skipTrack,
  stopMusicCommand,
  toggleMute,
} from "../workspace/commands/sound";
import { Soundboard } from "./Soundboard";
import { nameOf, useAudioFiles } from "./useAudioFiles";

/*
 * Sound: what's playing for the table, and how loud it is here. The GM also
 * gets the controls, the playlists to play from and the soundboard; players
 * see only what's playing, so the GM's library isn't a spoiler.
 */

const time = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** The table's clock, re-read as it ticks so times count up. */
function useTableNow(): number {
  const context = useCampaign();
  const [now, setNow] = useState(() => context.campaign.connection.clock.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(context.campaign.connection.clock.now());
    }, 500);
    return () => {
      clearInterval(timer);
    };
  }, [context]);
  return now;
}

export function SoundPanel({ campaign }: { campaign: Campaign }) {
  const context = useCampaign();
  const gm = useQuery(campaign.members, () => can(context, newPlaylist, { name: "" }));
  return (
    <div className="sound-panel">
      <NowPlayingBar campaign={campaign} gm={gm} />
      <EngineNotice />
      <MyVolume />
      {gm && <Playlists campaign={campaign} />}
      {gm && <Soundboard campaign={campaign} />}
    </div>
  );
}

function EngineNotice() {
  const context = useCampaign();
  const status = useQuery(context.sound?.status);
  if (!context.sound) return <p className="sound-notice muted">This browser can’t play sound.</p>;
  if (status?.blocked)
    return (
      <p className="sound-notice">
        Your browser is holding the sound back. Click anywhere to hear it.
      </p>
    );
  if (status?.waiting)
    return <p className="sound-notice muted">Fetching “{status.waiting}” from another player…</p>;
  return null;
}

function NowPlayingBar({ campaign, gm }: { campaign: Campaign; gm: boolean }) {
  const context = useCampaign();
  const music = useQuery(campaign.sound, () => musicOf(campaign));
  const volume = useQuery(campaign.sound, () => musicVolume(campaign));
  const now = useTableNow();
  const playing = nowPlaying(music, now);
  const playlist = useQuery(campaign.playlists, () =>
    music ? campaign.playlists.view(music.playlist)?.name : undefined,
  );
  const repeat: Repeat = music?.playback.repeat ?? "queue";
  return (
    <section className="sound-now" aria-label="Now playing">
      <div className="sound-now-title">
        <IconMusic size={18} />
        <span className="sound-now-name">
          {playing?.queued.name ?? (music ? "Finished" : "No music")}
        </span>
        {playlist && <span className="muted">{playlist}</span>}
      </div>
      {playing && (
        <div className="sound-seek">
          <span className="sound-time">{time(playing.offset)}</span>
          <input
            type="range"
            min={0}
            max={playing.queued.audio.duration}
            value={playing.offset}
            disabled={!gm}
            aria-label="Position in track"
            onChange={(e) => {
              context.execute(seekTrack, { offset: Number(e.currentTarget.value) });
            }}
          />
          <span className="sound-time">{time(playing.queued.audio.duration)}</span>
        </div>
      )}
      {gm && (
        <>
          <div className="sound-controls">
            <Button
              variant="icon"
              icon={IconPreviousTurn}
              label="Previous Track"
              disabled={!music}
              onClick={() => context.execute(skipTrack, { step: -1 })}
            />
            <Button
              variant="primary"
              icon={music?.playback.playing ? IconPause : IconPlay}
              label={music?.playback.playing ? "Pause" : "Play"}
              disabled={!music}
              onClick={() => context.execute(playMusic, undefined)}
            />
            <Button
              variant="icon"
              icon={IconNextTurn}
              label="Next Track"
              disabled={!music}
              onClick={() => context.execute(skipTrack, { step: 1 })}
            />
            <Button
              variant="icon"
              icon={IconStop}
              label="Stop"
              disabled={!music}
              onClick={() => context.execute(stopMusicCommand, undefined)}
            />
            <Segmented
              label="Repeat"
              value={repeat}
              disabled={!music}
              options={[
                { id: "queue", label: "Playlist" },
                { id: "track", label: "Track" },
                { id: "off", label: "Once" },
              ]}
              onChange={(next) => context.execute(setRepeat, { repeat: next })}
            />
          </div>
          <label className="sound-slider">
            <span>Everyone</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(volume * 100)}
              aria-label="Music volume for everyone"
              onChange={(e) => {
                context.execute(setMusicVolumeCommand, {
                  volume: Number(e.currentTarget.value) / 100,
                });
              }}
            />
          </label>
        </>
      )}
    </section>
  );
}

function MyVolume() {
  const context = useCampaign();
  const mine = useQuery(listening, () => listening.value);
  return (
    <section className="sound-mine" aria-label="How loud it plays for you">
      <h3 className="sound-heading">
        For you
        <Button
          variant="ghost"
          icon={mine.muted ? IconMute : IconSound}
          pressed={mine.muted}
          onClick={() => context.execute(toggleMute, undefined)}
        >
          {mine.muted ? "Muted" : "Mute"}
        </Button>
      </h3>
      <label className="sound-slider">
        <span>Music</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(mine.music * 100)}
          disabled={mine.muted}
          onChange={(e) => {
            setListening({ music: Number(e.currentTarget.value) / 100 });
          }}
        />
      </label>
      <label className="sound-slider">
        <span>Effects</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(mine.effects * 100)}
          disabled={mine.muted}
          onChange={(e) => {
            setListening({ effects: Number(e.currentTarget.value) / 100 });
          }}
        />
      </label>
    </section>
  );
}

function Playlists({ campaign }: { campaign: Campaign }) {
  const context = useCampaign();
  const playlists = useQuery(campaign.playlists, () => playlistsOf(campaign));
  return (
    <section className="sound-section" aria-label="Playlists">
      <h3 className="sound-heading">
        Playlists
        <Button
          variant="ghost"
          icon={IconAdd}
          onClick={() => context.execute(newPlaylist, { name: `Playlist ${playlists.length + 1}` })}
        >
          New Playlist
        </Button>
      </h3>
      {playlists.length === 0 && (
        <p className="muted sound-empty">Make a playlist, then add music files to it.</p>
      )}
      {playlists.map((p) => (
        <PlaylistGroup key={p.id} campaign={campaign} playlist={p} />
      ))}
    </section>
  );
}

function PlaylistGroup({ campaign, playlist }: { campaign: Campaign; playlist: PlaylistView }) {
  const context = useCampaign();
  const [open, setOpen] = useState(true);
  const [renaming, setRenaming] = useState(false);
  const tracks = useQuery(campaign.tracks, () => tracksIn(campaign, playlist.id));
  const current = useQuery(campaign.sound, () => musicOf(campaign));
  const now = useTableNow();
  const playingTrack = nowPlaying(current, now)?.queued.track;
  const files = useAudioFiles((file, audio) => {
    context.execute(addTrackCommand, { playlist: playlist.id, name: nameOf(file), audio });
  });
  return (
    <ListGroup
      label={playlist.name}
      count={tracks.length}
      open={open}
      onToggle={() => {
        setOpen(!open);
      }}
      {...(renaming
        ? {
            replaceHead: (
              <CommitInput
                autoFocus
                value={playlist.name}
                aria-label="Playlist name"
                onCommit={(name) => {
                  if (name) context.execute(renamePlaylistCommand, { id: playlist.id, name });
                }}
                onBlur={() => {
                  setRenaming(false);
                }}
              />
            ),
          }
        : {})}
    >
      <List label={playlist.name}>
        {tracks.map((t) => (
          <TrackRow
            key={t.id}
            id={t.id}
            name={t.name}
            meta={time(t.audio.duration)}
            current={t.id === playingTrack}
            onPlay={() => context.execute(playTrackCommand, { playlist: playlist.id, track: t.id })}
          />
        ))}
      </List>
      <div className="sound-row-actions">
        {files.picker}
        <Button
          variant="ghost"
          icon={IconAdd}
          onClick={() => {
            files.choose();
          }}
        >
          Add Tracks
        </Button>
        <Button
          variant="ghost"
          icon={IconRename}
          onClick={() => {
            setRenaming(true);
          }}
        >
          Rename
        </Button>
        <Button
          variant="ghost"
          icon={IconDelete}
          onClick={() => context.execute(deletePlaylistCommand, { id: playlist.id })}
        >
          Delete
        </Button>
      </div>
      {files.error && <p className="sound-error">{files.error}</p>}
    </ListGroup>
  );
}

function TrackRow({
  id,
  name,
  meta,
  current,
  onPlay,
}: {
  id: string;
  name: string;
  meta: string;
  current: boolean;
  onPlay: () => void;
}) {
  const context = useCampaign();
  const [renaming, setRenaming] = useState(false);
  if (renaming)
    return (
      <li className="list-row">
        <CommitInput
          autoFocus
          value={name}
          aria-label="Track name"
          onCommit={(next) => {
            if (next) context.execute(renameTrackCommand, { id, name: next });
          }}
          onBlur={() => {
            setRenaming(false);
          }}
        />
      </li>
    );
  return (
    <ListRow
      name={name}
      meta={meta}
      selected={current}
      lead={<IconPlay size={16} />}
      onPick={onPlay}
      pick={{ "data-tip": "Play for everyone" }}
    >
      <Button
        variant="icon"
        icon={IconRename}
        label="Rename Track"
        onClick={() => {
          setRenaming(true);
        }}
      />
      <Button
        variant="icon"
        icon={IconDelete}
        label="Delete Track"
        onClick={() => context.execute(deleteTrackCommand, { id })}
      />
    </ListRow>
  );
}
