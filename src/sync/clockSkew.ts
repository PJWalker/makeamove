/*
 * How far a peer's clock is from this device's, from timed round trips
 * (the NTP way). This device notes when it sent a probe and when the answer
 * came back; the peer notes when the probe arrived and when it answered.
 * Proved with LemmaScript: whatever the real skew and however the network
 * splits the delay each way, the estimate is out by at most half the round
 * trip, so the quickest round trip gives the best estimate.
 */

/** One timed round trip, in ms: `sent` and `returned` on this device's clock, `arrived` and `replied` on the peer's. */
export interface Probe {
  sent: number;
  arrived: number;
  replied: number;
  returned: number;
}

/** How long a probe spent on the network, both ways together. */
export function roundTrip(p: Probe): number {
  //@ verify
  return p.returned - p.sent - (p.replied - p.arrived);
}

/**
 * Whether the peer's clock running `skew` ms ahead of this one is possible
 * given the probe: neither leg of the trip took negative time.
 * @public Used by the proofs' specs.
 */
export function possibleSkew(p: Probe, skew: number): boolean {
  //@ verify
  return p.arrived - skew >= p.sent && p.returned >= p.replied - skew;
}

/** Twice the estimated skew (kept whole, so it stays exact): how far the peer's clock runs ahead of this one. */
export function doubleSkew(p: Probe): number {
  //@ verify
  //@ ensures forall(skew: int, possibleSkew(p, skew) ==> \result - 2 * skew <= roundTrip(p) && 2 * skew - \result <= roundTrip(p))
  return p.arrived - p.sent + (p.replied - p.returned);
}

/** The probe with the quickest round trip, whose estimate is the tightest. */
export function quickest(probes: Probe[]): number {
  //@ verify
  //@ requires probes.length > 0
  //@ ensures 0 <= \result && \result < probes.length
  //@ ensures forall(k: nat, k < probes.length ==> roundTrip(probes[\result]) <= roundTrip(probes[k]))
  let best = 0;
  let index = 1;
  while (index < probes.length) {
    //@ invariant 1 <= index && index <= probes.length
    //@ invariant 0 <= best && best < probes.length
    //@ invariant forall(k: nat, k < index ==> roundTrip(probes[best]) <= roundTrip(probes[k]))
    //@ decreases probes.length - index
    if (roundTrip(probes[index]!) < roundTrip(probes[best]!)) best = index;
    index++;
  }
  return best;
}
