import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import { doubleSkew, quickest } from "./clockSkew";
import type { Probe } from "./clockSkew";

/*
 * A clock the whole table agrees on, so music starts and sound effects land
 * at the same moment everywhere. Device clocks can be seconds apart, so the
 * table keeps time by one device's clock (the reference: a GM, whose device
 * starts the music) and every other device works out how far its own clock
 * is from that one, from timed round trips (clockSkew.ts).
 *
 * Every few seconds (every second, until one answers) each device probes its peers; each peer answers with its
 * device id and when the probe reached it. The quickest of the last few round
 * trips to a device gives the skew to it.
 */

const PROBE = 0;
const ANSWER = 1;
/** Probes go out every second until a peer answers, then every five. */
const TICK_MS = 1000;
const SETTLED_TICKS = 5;
const KEPT = 8;

export interface ClockLink {
  sendClock(data: Uint8Array, peer?: string): void;
  peerIds(): string[];
  onClock: ((data: Uint8Array, from: string) => void) | null;
}

interface Heard {
  device: string;
  probes: Probe[];
}

export class PeerClock {
  #link: ClockLink | null = null;
  #timer: ReturnType<typeof setInterval> | null = null;
  /** What each peer has answered, by peer id. */
  readonly #heard = new Map<string, Heard>();
  /** The skew last used, kept while no reference is reachable. */
  #lastSkew = 0;

  /**
   * @param self this device's id
   * @param isReference whether a device keeps the table's time (a GM's)
   */
  constructor(
    private readonly self: () => string,
    private readonly isReference: (device: string) => boolean,
    private readonly local: () => number = Date.now,
  ) {}

  attach(link: ClockLink) {
    this.detach();
    this.#link = link;
    link.onClock = (data, from) => {
      this.#receive(data, from);
    };
    this.#probe();
    let ticks = 0;
    this.#timer = setInterval(() => {
      ticks++;
      if (this.#heard.size === 0 || ticks % SETTLED_TICKS === 0) this.#probe();
    }, TICK_MS);
  }

  detach() {
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = null;
    if (this.#link) this.#link.onClock = null;
    this.#link = null;
    this.#heard.clear();
  }

  /** The table's time, in ms: the reference device's clock, as best this device can tell. */
  now(): number {
    return this.local() + this.#skew();
  }

  /** How far the reference's clock runs ahead of this device's. */
  #skew(): number {
    const self = this.self();
    const candidates = [...this.#heard.values()].filter((h) => this.isReference(h.device));
    const [reference] = candidates.toSorted((a, b) => (a.device < b.device ? -1 : 1));
    // This device keeps the time when it's the first reference online.
    if (this.isReference(self) && (!reference || self < reference.device))
      return (this.#lastSkew = 0);
    if (reference) {
      const best = reference.probes[quickest(reference.probes)]!;
      this.#lastSkew = Math.round(doubleSkew(best) / 2);
    }
    return this.#lastSkew;
  }

  #probe() {
    const link = this.#link;
    if (!link) return;
    const peers = new Set(link.peerIds());
    for (const peer of this.#heard.keys()) if (!peers.has(peer)) this.#heard.delete(peer);
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, PROBE);
    encoding.writeFloat64(enc, this.local());
    link.sendClock(encoding.toUint8Array(enc));
  }

  #receive(data: Uint8Array, from: string) {
    try {
      const dec = decoding.createDecoder(data);
      const type = decoding.readVarUint(dec);
      const sent = decoding.readFloat64(dec);
      if (type === PROBE) this.#answer(sent, from);
      else if (type === ANSWER) this.#heardBack(dec, sent, from);
    } catch {
      // A garbled message from a peer: ignore it.
    }
  }

  #answer(sent: number, peer: string) {
    const arrived = this.local();
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, ANSWER);
    encoding.writeFloat64(enc, sent);
    encoding.writeVarString(enc, this.self());
    encoding.writeFloat64(enc, arrived);
    encoding.writeFloat64(enc, this.local());
    this.#link?.sendClock(encoding.toUint8Array(enc), peer);
  }

  #heardBack(dec: decoding.Decoder, sent: number, from: string) {
    const device = decoding.readVarString(dec);
    const arrived = decoding.readFloat64(dec);
    const replied = decoding.readFloat64(dec);
    const returned = this.local();
    if (![sent, arrived, replied].every((t) => Number.isFinite(t)) || returned < sent) return;
    const heard = this.#heard.get(from);
    const probe = { sent, arrived, replied, returned };
    const probes = heard?.device === device ? [...heard.probes, probe].slice(-KEPT) : [probe];
    this.#heard.set(from, { device, probes });
  }
}
