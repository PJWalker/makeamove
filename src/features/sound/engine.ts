import { store, watch } from "../../lib/store";
import { audioContext } from "../../media/audio";
import { loadBlob } from "../../media/images";
import type { PeerBlobs } from "../../media/images";
import { STALE_MS } from "./cues";
import type { EffectPlay, SoundCues } from "./cues";
import { listening } from "./listening";
import { musicOf, musicVolume, nowPlaying, soundEffectsOf } from "./music";
import type { NowPlaying } from "./music";
import type { SoundMaps } from "./schema";

/*
 * Plays the table's sound on this device. Music follows the shared playback
 * (music.ts) against the table's clock: each track is a media element,
 * routed through a gain so a change of track crossfades. Small drift is
 * eased out by nudging the playback rate; a jump (the GM seeking, or a
 * track ending) crossfades to a fresh voice at the right place. Effects are
 * decoded once and played as they're cued.
 */

const FADE_S = 1.5;
const TICK_MS = 250;
/** Drift eased out by playing slightly fast or slow. */
const NUDGE_MS = 60;
/** Drift beyond this is a jump: crossfade to the right place instead. */
const JUMP_MS = 1500;
const NUDGE_RATE = 0.03;

export interface EngineStatus {
  /** A track this device is still fetching from peers. */
  waiting: string | null;
  /** The browser won't start sound until the player touches the page. */
  blocked: boolean;
}

interface Voice {
  key: string;
  element: HTMLAudioElement;
  gain: GainNode;
  url: string | null;
  ready: boolean;
  gone: boolean;
}

/** Silence a voice for good and let its file go. */
function drop(voice: Voice) {
  voice.gone = true;
  voice.element.pause();
  voice.element.removeAttribute("src");
  voice.gain.disconnect();
  if (voice.url) URL.revokeObjectURL(voice.url);
}

const keyOf = (p: NowPlaying) => `${p.index}:${p.queued.track}:${p.queued.audio.hash}`;

export class SoundEngine {
  readonly status = store<EngineStatus>({ waiting: null, blocked: false });
  readonly #context: AudioContext;
  readonly #music: GainNode;
  readonly #effects: GainNode;
  readonly #buffers = new Map<string, Promise<AudioBuffer | null>>();
  #voice: Voice | null = null;
  readonly #stops: (() => void)[] = [];

  /** An engine, or null where the browser has no Web Audio. */
  static create(maps: SoundMaps, now: () => number, peers: PeerBlobs, cues: SoundCues) {
    const context = audioContext();
    return context ? new SoundEngine(context, maps, now, peers, cues) : null;
  }

  private constructor(
    context: AudioContext,
    private readonly maps: SoundMaps,
    private readonly now: () => number,
    private readonly peers: PeerBlobs,
    cues: SoundCues,
  ) {
    this.#context = context;
    this.#music = context.createGain();
    this.#effects = context.createGain();
    this.#music.connect(context.destination);
    this.#effects.connect(context.destination);

    const levels = () => {
      const { music, effects, muted } = listening.value;
      const at = context.currentTime;
      this.#music.gain.setTargetAtTime(muted ? 0 : music * musicVolume(maps), at, 0.05);
      this.#effects.gain.setTargetAtTime(muted ? 0 : effects, at, 0.05);
    };
    this.#stops.push(
      watch([listening], levels),
      maps.sound.observe(() => {
        levels();
        this.#prefetchMusic();
        this.#tick();
      }),
      maps.soundboard.observe(() => {
        this.#prefetchEffects();
      }),
      cues.onPlay((play) => void this.#playEffect(play)),
      peers.onAvailable(() => {
        this.#prefetchMusic();
        this.#prefetchEffects();
      }),
    );
    const timer = setInterval(() => {
      this.#tick();
    }, TICK_MS);
    this.#stops.push(() => {
      clearInterval(timer);
    });
    this.#prefetchMusic();
    this.#prefetchEffects();
    this.#tick();
  }

  dispose() {
    for (const stop of this.#stops.splice(0)) stop();
    if (this.#voice) drop(this.#voice);
    this.#voice = null;
    this.#music.disconnect();
    this.#effects.disconnect();
  }

  /** Bring what this device plays in line with what should be playing now. */
  #tick() {
    const target = nowPlaying(musicOf(this.maps), this.now());
    const voice = this.#voice;
    if (!target?.playing) {
      if (voice) this.#fadeOut(voice);
      this.#voice = null;
      this.#setStatus(null);
      return;
    }
    const drift = voice?.ready ? voice.element.currentTime * 1000 - target.offset : 0;
    if (voice?.key !== keyOf(target) || Math.abs(drift) > JUMP_MS) {
      if (voice) this.#fadeOut(voice);
      this.#voice = this.#start(target);
      return;
    }
    if (!voice.ready) return;
    if (voice.element.paused) this.#play(voice);
    // Ahead plays a touch slow, behind a touch fast, until it's back in step.
    const nudge = drift > 0 ? -NUDGE_RATE : NUDGE_RATE;
    voice.element.playbackRate = Math.abs(drift) < NUDGE_MS ? 1 : 1 + nudge;
    this.#setStatus(null);
  }

  #start(target: NowPlaying): Voice {
    const element = new Audio();
    element.preservesPitch = true;
    const gain = this.#context.createGain();
    gain.gain.value = 0;
    this.#context.createMediaElementSource(element).connect(gain);
    gain.connect(this.#music);
    const voice: Voice = {
      key: keyOf(target),
      element,
      gain,
      url: null,
      ready: false,
      gone: false,
    };
    this.#setStatus(target.queued.name);
    void loadBlob(target.queued.audio.hash, this.peers).then((blob) => {
      if (voice.gone) return;
      // Not on any device online yet: the next tick tries again once peers have it.
      if (!blob) {
        if (this.#voice === voice) this.#voice = null;
        drop(voice);
        return;
      }
      voice.url = URL.createObjectURL(blob);
      element.addEventListener(
        "loadedmetadata",
        () => {
          if (voice.gone) return;
          // Join where the music has got to by now, not where it was when the fetch began.
          const at = nowPlaying(musicOf(this.maps), this.now());
          element.currentTime = at && keyOf(at) === voice.key ? at.offset / 1000 : 0;
          voice.ready = true;
          this.#play(voice);
          gain.gain.setTargetAtTime(1, this.#context.currentTime, FADE_S / 4);
        },
        { once: true },
      );
      element.src = voice.url;
    });
    return voice;
  }

  #play(voice: Voice) {
    voice.element
      .play()
      .then(() => {
        this.#setBlocked(false);
      })
      .catch(() => {
        this.#setBlocked(true);
      });
  }

  #fadeOut(voice: Voice) {
    voice.gain.gain.setTargetAtTime(0, this.#context.currentTime, FADE_S / 4);
    setTimeout(() => {
      drop(voice);
    }, FADE_S * 1000);
  }

  #setStatus(waiting: string | null) {
    if (this.status.value.waiting !== waiting)
      this.status.value = { ...this.status.value, waiting };
  }

  #setBlocked(blocked: boolean) {
    if (this.status.value.blocked !== blocked)
      this.status.value = { ...this.status.value, blocked };
  }

  #prefetchMusic() {
    for (const q of musicOf(this.maps)?.queue ?? []) void loadBlob(q.audio.hash, this.peers);
  }

  #prefetchEffects() {
    for (const effect of soundEffectsOf(this.maps)) void this.#buffer(effect.audio.hash);
  }

  /** An effect's decoded sound, shared; a miss is tried again later, as a peer may have it by then. */
  #buffer(hash: string): Promise<AudioBuffer | null> {
    let p = this.#buffers.get(hash);
    if (!p) {
      p = this.#decode(hash);
      this.#buffers.set(hash, p);
      void p.then((b) => {
        if (!b) this.#buffers.delete(hash);
      });
    }
    return p;
  }

  async #decode(hash: string): Promise<AudioBuffer | null> {
    const blob = await loadBlob(hash, this.peers);
    if (!blob) return null;
    try {
      return await this.#context.decodeAudioData(await blob.arrayBuffer());
    } catch {
      return null;
    }
  }

  async #playEffect(play: EffectPlay) {
    if (listening.value.muted) return;
    const buffer = await this.#buffer(play.audio.hash);
    const late = (this.now() - play.at) / 1000;
    if (!buffer || late * 1000 > STALE_MS || late > buffer.duration) return;
    const source = this.#context.createBufferSource();
    source.buffer = buffer;
    const gain = this.#context.createGain();
    gain.gain.value = play.volume;
    source.connect(gain);
    gain.connect(this.#effects);
    source.addEventListener("ended", () => {
      gain.disconnect();
    });
    source.start(0, Math.max(0, late));
  }
}
