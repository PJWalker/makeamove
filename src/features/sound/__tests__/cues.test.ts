import { describe, expect, it } from "vite-plus/test";
import * as Y from "yjs";
import { applyAwarenessUpdate, Awareness, encodeAwarenessUpdate } from "y-protocols/awareness";
import { SoundCues } from "../cues";
import type { EffectPlay } from "../cues";

const isGm = (device: string) => device === "gm";
const now = () => 5000;
const audio = { hash: "a".repeat(64), mime: "audio/ogg", duration: 900 };

/** Two devices' awareness, each change passed straight to the other. */
function pair() {
  const a = new Awareness(new Y.Doc());
  const b = new Awareness(new Y.Doc());
  const relay = (from: Awareness, to: Awareness) => {
    from.on(
      "update",
      ({ added, updated }: { added: number[]; updated: number[] }, origin: unknown) => {
        if (origin !== "remote")
          applyAwarenessUpdate(to, encodeAwarenessUpdate(from, [...added, ...updated]), "remote");
      },
    );
  };
  relay(a, b);
  relay(b, a);
  return [a, b] as const;
}

describe("the soundboard", () => {
  it("plays the GM's sounds for everyone, once each, and ignores a player's", () => {
    const [gmSide, playerSide] = pair();
    const gm = new SoundCues(isGm, now);
    const player = new SoundCues(isGm, now);
    gmSide.setLocalStateField("user", { id: "gm" });
    playerSide.setLocalStateField("user", { id: "player" });
    gm.attach(gmSide);
    player.attach(playerSide);
    const heardByPlayer: EffectPlay[] = [];
    const heardByGm: EffectPlay[] = [];
    player.onPlay((p) => heardByPlayer.push(p));
    gm.onPlay((p) => heardByGm.push(p));

    gm.play(audio, 0.5);
    gmSide.setLocalStateField("cursor", { x: 1 });
    expect(heardByPlayer.map((p) => p.volume)).toEqual([0.5]);
    expect(heardByGm).toHaveLength(1);

    player.play(audio, 1);
    expect(heardByGm).toHaveLength(1);
  });
});
