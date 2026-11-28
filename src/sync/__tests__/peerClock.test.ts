import { describe, expect, it } from "vite-plus/test";
import * as Y from "yjs";
import { PeerClock } from "../peerClock";
import { SyncSession } from "../session";
import { MemoryRoom } from "./memoryRoom";

const isGm = (device: string) => device === "gm";

describe("the table's shared clock", () => {
  it("keeps a player's time by the GM's clock, however far apart the devices' clocks are", async () => {
    const room = new MemoryRoom();
    const gmSession = new SyncSession(new Y.Doc(), room.join("gm-peer"));
    const playerSession = new SyncSession(new Y.Doc(), room.join("player-peer"));
    let wall = 1_000_000;
    // The player's clock runs 42 seconds slow.
    const gm = new PeerClock(
      () => "gm",
      isGm,
      () => wall,
    );
    const player = new PeerClock(
      () => "player",
      isGm,
      () => wall - 42_000,
    );
    gm.attach(gmSession);
    player.attach(playerSession);
    await room.settle();
    wall += 5;
    expect(gm.now()).toBe(wall);
    expect(Math.abs(player.now() - gm.now())).toBeLessThanOrEqual(1);
    gm.detach();
    player.detach();
  });

  it("leaves a device on its own clock while no GM is online", () => {
    const clock = new PeerClock(
      () => "player",
      () => false,
      () => 123,
    );
    expect(clock.now()).toBe(123);
  });
});
