import type { Awareness } from "y-protocols/awareness";
import { newId } from "../../lib/ids";
import { isNumber, isString, objectOf } from "../../lib/guards";
import { isAudio } from "./schema";
import type { AudioReference } from "./schema";

/*
 * Soundboard plays. A sound effect is a moment, not state, so it rides on
 * awareness like a ping: the GM's device lists its last few plays, stamped
 * with the table's clock, and each peer plays the ones it hasn't heard yet,
 * if they're recent. Plays from anyone but a GM are ignored.
 */

export interface EffectPlay {
  id: string;
  audio: AudioReference;
  volume: number;
  /** When it was played, on the table's clock. */
  at: number;
}

/** Plays older than this when they arrive are skipped: the moment has passed. */
export const STALE_MS = 3000;
const KEPT = 6;

const isPlay = objectOf({ id: isString, audio: isAudio, volume: isNumber, at: isNumber });

interface PeerState {
  user?: { id?: string };
  soundboard?: { plays?: unknown };
}

export class SoundCues {
  #awareness: Awareness | null = null;
  #plays: EffectPlay[] = [];
  readonly #heard = new Set<string>();
  readonly #listeners = new Set<(play: EffectPlay) => void>();

  constructor(
    private readonly isGm: (device: string) => boolean,
    private readonly now: () => number,
  ) {}

  attach(awareness: Awareness) {
    this.#awareness = awareness;
    awareness.on("change", this.#check);
  }

  detach() {
    this.#awareness?.off("change", this.#check);
    this.#awareness = null;
  }

  /** Be told of each play to sound here, the GM's own included. */
  onPlay(listener: (play: EffectPlay) => void): () => void {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  }

  /** Play an effect for everyone. */
  play(audio: AudioReference, volume: number) {
    const now = this.now();
    const play = { id: newId(), audio, volume, at: now };
    this.#heard.add(play.id);
    this.#plays = [...this.#plays.filter((p) => now - p.at < STALE_MS), play].slice(-KEPT);
    this.#awareness?.setLocalStateField("soundboard", { plays: this.#plays });
    this.#emit(play);
  }

  readonly #check = () => {
    const awareness = this.#awareness;
    if (!awareness) return;
    const now = this.now();
    for (const [client, raw] of awareness.getStates()) {
      if (client === awareness.clientID) continue;
      const state = raw as PeerState;
      const plays: unknown = state.soundboard?.plays;
      if (!Array.isArray(plays) || !state.user?.id || !this.isGm(state.user.id)) continue;
      for (const play of plays) {
        if (!isPlay(play) || this.#heard.has(play.id)) continue;
        this.#heard.add(play.id);
        if (Math.abs(now - play.at) < STALE_MS) this.#emit(play);
      }
    }
  };

  #emit(play: EffectPlay) {
    for (const listener of this.#listeners) listener(play);
  }
}
