import type { Awareness } from "y-protocols/awareness";

import { clampUserColour, isColour, oklabToHex } from "../lib/colour";
import type { Point } from "./grid";

/** A member's colour, derived from their device id so every peer agrees on it. */
export function colourFor(id: string): string {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  const h = ((Math.abs(hash) % 360) * Math.PI) / 180;
  return oklabToHex({ L: 0.7, a: 0.13 * Math.cos(h), b: 0.13 * Math.sin(h) });
}

/** The colour a device shows as: its own choice, else one derived from its id. */
export const colourOf = (d: { id: string; colour?: string }) =>
  d.colour ? clampUserColour(d.colour) : colourFor(d.id);

/** How long a ping ripples, in ms. */
export const PING_MS = 2600;

/** How long a laser trail takes to fade, in ms. */
export const TRAIL_MS = 1100;

export interface Ruler {
  a: Point;
  b: Point;
}

/** What one member is doing on the current scene. */
export interface PresenceMark {
  id: string;
  name: string;
  colour: string;
  self: boolean;
  cursor: Point | null;
  ping: { p: Point; startedAt: number } | null;
  ruler: Ruler | null;
  /** Token ids this member has targeted. */
  targets: string[];
  /** Recent laser-pointer points, newest last; t is local performance.now(). */
  trail: { x: number; y: number; t: number }[] | null;
}

interface LocalState {
  scene: string | null;
  cursor: Point | null;
  ping: { x: number; y: number; n: number } | null;
  ruler: Ruler | null;
  /** Token ids this member has targeted, on this scene. */
  targets?: string[];
  /** Flat x, y, age-in-ms triples, so peers can fade it on their own clocks. */
  trail: number[] | null;
  /** Bumps whenever the trail changes, so unrelated updates (cursor moves) don't restart its fade. */
  trailN?: number;
}

/** A peer's awareness state: who they are, and what they're doing. */
interface PeerState {
  user?: { id: string; name: string; colour?: string };
  presence?: LocalState;
}

/**
 * Cursors, pings, rulers and targets. Everything here is ephemeral: it rides on Yjs
 * awareness, so it reaches peers while they're connected and is never stored.
 * With no connection it still tracks this device's own pings and rulers.
 */
export class Presence {
  private awareness: Awareness | null = null;
  private local: LocalState = { scene: null, cursor: null, ping: null, ruler: null, trail: null };
  private readonly listeners = new Set<() => void>();
  /** When each peer's latest ping first reached us, so animation uses our own clock. */
  private readonly seen = new Map<string, { n: number; startedAt: number }>();
  private pingCount = 0;
  /** When each peer's latest trail update reached us, to age its points locally. */
  private readonly trailSeen = new Map<string, { n: number | undefined; at: number }>();
  private trailCount = 0;
  private localTrail: { x: number; y: number; t: number }[] = [];
  private localPing: { p: Point; startedAt: number } | null = null;

  attach(awareness: Awareness) {
    this.awareness = awareness;
    awareness.on("change", this.emit);
    awareness.setLocalStateField("presence", this.local);
  }

  detach() {
    this.awareness?.off("change", this.emit);
    this.awareness = null;
  }

  subscribe(function_: () => void) {
    this.listeners.add(function_);
    return () => this.listeners.delete(function_);
  }

  private readonly emit = () => {
    for (const function_ of this.listeners) function_();
  };

  private publish(patch: Partial<LocalState>) {
    this.local = { ...this.local, ...patch };
    this.awareness?.setLocalStateField("presence", this.local);
    this.emit();
  }

  setScene(scene: string | null) {
    this.localTrail = [];
    this.publish({ scene, cursor: null, ping: null, ruler: null, targets: [], trail: null });
    this.localPing = null;
  }

  setCursor(cursor: Point | null) {
    this.publish({ cursor });
  }

  setRuler(ruler: Ruler | null) {
    this.publish({ ruler });
  }

  /** The tokens this device has targeted on its current scene. */
  targets(): string[] {
    return this.local.targets ?? [];
  }

  setTargets(targets: string[]) {
    this.publish({ targets });
  }

  ping(p: Point) {
    this.localPing = { p, startedAt: performance.now() };
    this.publish({ ping: { x: p.x, y: p.y, n: ++this.pingCount } });
  }

  /** Add a point to the laser trail; the first one replaces the ping ripple. */
  trailTo(...points: Point[]) {
    const now = performance.now();
    this.localPing = null;
    for (const p of points) this.localTrail.push({ ...p, t: now });
    this.publishTrail(now, { ping: null });
  }

  /** Send the final trail so peers can finish fading it. */
  endTrail() {
    if (this.localTrail.length > 0) this.publishTrail(performance.now());
  }

  private publishTrail(now: number, extra?: Partial<LocalState>) {
    this.localTrail = this.localTrail.filter((q) => now - q.t < TRAIL_MS);
    this.publish({
      trailN: ++this.trailCount,
      trail: this.localTrail.flatMap((q) => [q.x, q.y, Math.round(now - q.t)]),
      ...extra,
    });
  }

  /** Everyone on `scene`, this device included. */
  marks(
    scene: string,
    selfId: string,
    selfName: string,
    selfColour = colourFor(selfId),
  ): PresenceMark[] {
    const now = performance.now();
    const marks: PresenceMark[] = [];
    const mine = this.local;
    marks.push({
      id: selfId,
      name: selfName,
      colour: selfColour,
      self: true,
      cursor: null,
      ping: this.localPing && now - this.localPing.startedAt < PING_MS ? this.localPing : null,
      ruler: mine.scene === scene ? mine.ruler : null,
      targets: mine.scene === scene ? (mine.targets ?? []) : [],
      trail: this.localTrail.length > 0 ? this.localTrail : null,
    });
    const states = this.awareness?.getStates();
    if (!states) return marks;
    for (const [client, raw] of states) {
      if (client === this.awareness!.clientID) continue;
      const { user, presence: p } = raw as PeerState;
      if (!user || !p || p.scene !== scene) continue;
      const key = String(client);
      marks.push({
        id: user.id,
        name: user.name,
        colour: isColour(user.colour) ? user.colour : colourFor(user.id),
        self: false,
        cursor: p.cursor,
        ping: this.remotePing(key, p, now),
        ruler: p.ruler,
        targets: p.targets ?? [],
        trail: this.remoteTrail(key, p, now),
      });
    }
    return marks;
  }

  /** A peer's ping while it ripples, timed from when it first reached us. */
  private remotePing(key: string, p: LocalState, now: number): PresenceMark["ping"] {
    if (!p.ping) return null;
    let seen = this.seen.get(key);
    if (!seen || seen.n !== p.ping.n) {
      seen = { n: p.ping.n, startedAt: now };
      this.seen.set(key, seen);
    }
    if (now - seen.startedAt >= PING_MS) return null;
    return { p: { x: p.ping.x, y: p.ping.y }, startedAt: seen.startedAt };
  }

  /** A peer's laser trail, its points aged from when the latest update reached us. */
  private remoteTrail(key: string, p: LocalState, now: number): PresenceMark["trail"] {
    if (!p.trail?.length) return null;
    let seen = this.trailSeen.get(key);
    if (!seen || seen.n !== p.trailN) {
      seen = { n: p.trailN, at: now };
      this.trailSeen.set(key, seen);
    }
    const trail: { x: number; y: number; t: number }[] = [];
    for (let index = 0; index + 2 < p.trail.length; index += 3) {
      const t = seen.at - p.trail[index + 2]!;
      if (now - t < TRAIL_MS) trail.push({ x: p.trail[index]!, y: p.trail[index + 1]!, t });
    }
    return trail;
  }
}
