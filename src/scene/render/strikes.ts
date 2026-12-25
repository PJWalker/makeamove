import type { Graphics } from "pixi.js";
import { arch, clamp01, easeOut, mix, span } from "../ease";
import type { Point } from "../grid";
import type { Matter, StrikeLook } from "../strikeLooks";
import type { Tone } from "../strikeRules";
import { flat } from "./style";

/*
 * Drawing what actions look like: what flies from actor to target, what
 * happens where it lands, and what moves leave behind. Each draws one frame
 * from how far through it is (`p`, 0 to 1), in screen px, `u` being a cell.
 */

const TURN = Math.PI * 2;

/** The `n`th of a repeatable run of random numbers, 0 to 1. */
export function scatter(seed: number, n: number): number {
  const v = Math.sin(seed * 12.9898 + n * 78.233) * 43_758.5453;
  return v - Math.floor(v);
}

const polar = (c: Point, angle: number, r: number): Point => ({
  x: c.x + Math.cos(angle) * r,
  y: c.y + Math.sin(angle) * r,
});

/** A soft glow: rings that build up towards the middle. */
export function glow(g: Graphics, at: Point, r: number, colour: number, alpha: number) {
  for (const k of [1, 0.72, 0.46])
    g.circle(at.x, at.y, Math.max(0.5, r * k)).fill({ color: colour, alpha: alpha * 0.3 });
}

function star(g: Graphics, at: Point, r: number, angle = 0) {
  const pts = Array.from({ length: 8 }, (_, i) =>
    polar(at, angle + (i * TURN) / 8, i % 2 ? r * 0.28 : r),
  );
  return g.poly(flat(pts));
}

/** One piece of an effect, `r` across, pointing along `angle`. */
function piece(
  g: Graphics,
  look: StrikeLook,
  { at, r, angle, alpha }: { at: Point; r: number; angle: number; alpha: number },
) {
  const size = Math.max(0.5, r);
  const { core, glow: colour } = look;
  const along = (d: number, side = 0) => {
    const p = polar(at, angle, d * size);
    return polar(p, angle + Math.PI / 2, side * size);
  };
  const draw: Record<Matter, () => void> = {
    flame: () => {
      g.poly(flat([along(-1.5), along(0, 0.7), along(1), along(0, -0.7)])).fill({
        color: colour,
        alpha,
      });
      g.circle(at.x, at.y, size * 0.45).fill({ color: core, alpha });
    },
    shard: () => {
      g.poly(flat([along(1.7), along(0, 0.42), along(-1), along(0, -0.42)]))
        .fill({ color: core, alpha })
        .stroke({ color: colour, width: Math.max(1, size * 0.18), alpha });
    },
    bubble: () => {
      g.circle(at.x, at.y, size)
        .fill({ color: colour, alpha: alpha * 0.55 })
        .stroke({ color: core, width: Math.max(1, size * 0.2), alpha });
    },
    star: () => {
      star(g, at, size * 1.5, angle).fill({ color: core, alpha });
      g.circle(at.x, at.y, size * 0.8).fill({ color: colour, alpha: alpha * 0.45 });
    },
    ring: () => {
      g.circle(at.x, at.y, size).stroke({
        color: colour,
        width: Math.max(1, size * 0.35),
        alpha,
      });
      g.circle(at.x, at.y, size * 0.35).fill({ color: core, alpha });
    },
    wisp: () => {
      g.circle(at.x, at.y, size * 1.3).fill({ color: colour, alpha: alpha * 0.6 });
      g.circle(at.x, at.y, size * 0.5).fill({ color: core, alpha: alpha * 0.8 });
    },
    slash: () => {
      g.poly(flat([along(1.5), along(0, 0.28), along(-1.2), along(0, -0.28)])).fill({
        color: core,
        alpha,
      });
    },
    spark: () => {
      g.circle(at.x, at.y, size * 0.7).fill({ color: core, alpha });
    },
    zigzag: () => {
      const a = along(-1.6);
      const b = along(-0.2, 0.7);
      const c = along(0.2, -0.7);
      const d = along(1.6);
      g.moveTo(a.x, a.y)
        .lineTo(b.x, b.y)
        .lineTo(c.x, c.y)
        .lineTo(d.x, d.y)
        .stroke({ color: core, width: Math.max(1.5, size * 0.4), alpha });
    },
  };
  draw[look.matter]();
}

/** A jagged line from a to b, for lightning; it jumps about as it goes. */
function lightning(g: Graphics, [a, b]: [Point, Point], o: LineLook) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const joints = Math.max(3, Math.round(length / (o.u * 0.35)));
  const across = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
  const pts = Array.from({ length: joints + 1 }, (_, i) => {
    const k = i / joints;
    const off = i === 0 || i === joints ? 0 : (scatter(o.seed, i) - 0.5) * o.u * 0.55;
    return polar({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k) }, across, off);
  });
  for (const [width, colour, alpha] of [
    [o.u * 0.2, o.look.glow, 0.35],
    [o.u * 0.07, o.look.core, 1],
  ] as const) {
    g.moveTo(pts[0]!.x, pts[0]!.y);
    for (const p of pts.slice(1)) g.lineTo(p.x, p.y);
    g.stroke({ color: colour, width, alpha: alpha * o.alpha, cap: "round", join: "round" });
  }
}

interface LineLook {
  look: StrikeLook;
  u: number;
  seed: number;
  alpha: number;
}

export interface Flight {
  from: Point;
  to: Point;
  tone: Tone;
  look: StrikeLook;
  missed: boolean;
  seed: number;
  u: number;
}

/** Where something in flight is: harm goes straight, help in a soft arc, and a miss veers off past its target. */
export function flightAt(f: Flight, p: number): Point {
  const dx = f.to.x - f.from.x;
  const dy = f.to.y - f.from.y;
  const length = Math.hypot(dx, dy) || 1;
  const side = scatter(f.seed, 1) < 0.5 ? -1 : 1;
  const reach = f.missed ? 1 + (1.3 * f.u) / length : 1;
  const bend = f.tone === "help" ? length * 0.28 * Math.sin(p * Math.PI) : 0;
  const veer = f.missed ? f.u * 0.95 * clamp01(p * 1.25 - 0.25) ** 2 : 0;
  const off = side * (bend + veer);
  return {
    x: f.from.x + dx * p * reach + (-dy / length) * off,
    y: f.from.y + dy * p * reach + (dx / length) * off,
  };
}

/** What an action sends to its target. */
export function drawFlight(g: Graphics, f: Flight, p: number) {
  const { u, look } = f;
  const eased = f.tone === "harm" ? p ** 1.4 : p;
  const at = flightAt(f, eased);
  const fade = f.missed ? 1 - span(p, 0.8, 1) : 1;
  if (look.matter === "zigzag") {
    lightning(g, [f.from, at], { look, u, seed: f.seed + Math.floor(p * 9), alpha: fade });
    glow(g, at, u * 0.4, look.glow, fade);
    return;
  }
  const tail = f.tone === "neutral" ? 5 : 12;
  for (let i = tail; i > 0; i--) {
    const back = eased - (i * 0.028) / Math.max(0.5, 1);
    if (back <= 0) continue;
    const k = 1 - i / (tail + 1);
    const wander = (scatter(f.seed, i + 10) - 0.5) * u * 0.2;
    const on = flightAt(f, back);
    piece(g, look, {
      at: { x: on.x + wander, y: on.y - wander },
      r: u * 0.09 * k,
      angle: scatter(f.seed, i) * TURN,
      alpha: 0.75 * k * fade,
    });
  }
  const next = flightAt(f, eased + 0.02);
  glow(g, at, u * 0.34, look.glow, fade);
  piece(g, look, {
    at,
    r: u * (f.tone === "neutral" ? 0.1 : 0.15),
    angle: Math.atan2(next.y - at.y, next.x - at.x),
    alpha: fade,
  });
}

interface Spot {
  at: Point;
  /** The token's (or other thing's) radius. */
  r: number;
  u: number;
  look: StrikeLook;
  seed: number;
}

/** What happens where an action lands: harm bursts out, help rises and gathers, anything else ripples. */
export function drawImpact(g: Graphics, s: Spot & { tone: Tone; big: boolean }, p: number) {
  const { at, r, u, look, tone, seed } = s;
  const out = easeOut(p);
  const fade = 1 - p;
  if (tone === "neutral") {
    ripple(g, s, p);
    return;
  }
  if (tone === "help") {
    glow(g, at, r * (0.9 + 0.5 * arch(p)), look.glow, 0.9 * arch(p));
    for (let i = 0; i < 12; i++) {
      const start = scatter(seed, i) * 0.35;
      const q = span(p, start, start + 0.65);
      if (q <= 0 || q >= 1) continue;
      const x = at.x + (scatter(seed, i + 20) - 0.5) * 2 * r;
      piece(g, look, {
        at: { x, y: at.y + r * 0.8 - q * (r * 1.7) },
        r: u * 0.07 * (0.6 + scatter(seed, i + 40)),
        angle: q * 2,
        alpha: arch(q),
      });
    }
    g.circle(at.x, at.y, r * (1.35 - 0.3 * out)).stroke({
      color: look.glow,
      width: 3,
      alpha: 0.8 * arch(p),
    });
    return;
  }
  const size = s.big ? 1.6 : 1;
  glow(g, at, r * (0.7 + 0.6 * out) * size, look.glow, fade ** 1.5);
  g.circle(at.x, at.y, r * (0.4 + 0.95 * out) * size).stroke({
    color: s.big ? 0xff_ff_ff : look.core,
    width: Math.max(1, u * 0.09 * fade * size),
    alpha: fade,
  });
  if (look.matter === "slash") slashes(g, s, p);
  if (look.matter === "zigzag")
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4 + scatter(seed, i)) * TURN;
      const ends: [Point, Point] = [polar(at, angle, r * 0.2), polar(at, angle, r * 1.4 * size)];
      lightning(g, ends, { look, u: u * 0.6, seed: seed + i + Math.floor(p * 8), alpha: fade });
    }
  const count = s.big ? 20 : 12;
  for (let i = 0; i < count; i++) {
    const angle = ((i + scatter(seed, i)) / count) * TURN;
    const rise = look.matter === "flame" || look.matter === "wisp" ? r * 0.7 * p * p : 0;
    const on = polar(at, angle, r * (0.3 + (0.7 + 0.7 * scatter(seed, i + 30)) * out) * size);
    piece(g, look, {
      at: { x: on.x, y: on.y - rise },
      r: u * 0.1 * (0.5 + scatter(seed, i + 60)) * (1 - 0.6 * p),
      angle,
      alpha: fade,
    });
  }
}

/** Two quick cuts across whoever was hit. */
function slashes(g: Graphics, { at, r, look, seed }: Spot, p: number) {
  for (const [i, delay] of [0, 0.12].entries()) {
    const q = span(p, delay, delay + 0.4);
    if (q <= 0 || q >= 1) continue;
    const angle = -Math.PI / 4 + (i ? Math.PI / 2 : 0) + (scatter(seed, i) - 0.5) * 0.5;
    const tip = polar(at, angle, r * 1.25 * easeOut(q) * 2 - r * 1.25);
    const tail = polar(at, angle, r * 1.25 * q ** 2 * 2 - r * 1.25);
    const width = r * 0.13 * arch(q);
    const side = angle + Math.PI / 2;
    const middle = { x: (tip.x + tail.x) / 2, y: (tip.y + tail.y) / 2 };
    g.poly(flat([tail, polar(middle, side, width), tip, polar(middle, side, -width)]))
      .fill({ color: look.core, alpha: 0.95 })
      .stroke({ color: look.glow, width: 1.5, alpha: 0.7 });
  }
}

/** A ring that opens out and fades. */
export function ripple(g: Graphics, { at, r, look }: Pick<Spot, "at" | "look" | "r">, p: number) {
  for (const delay of [0, 0.25]) {
    const q = span(p, delay, 1);
    if (q <= 0) continue;
    g.circle(at.x, at.y, r * (1 + 0.5 * easeOut(q))).stroke({
      color: look.core,
      width: 2.5 * (1 - q) + 0.5,
      alpha: 0.8 * (1 - q),
    });
  }
}

/** A shield that flashes up in front of someone who's resisted or blocked. */
export function drawShield(g: Graphics, at: Point, r: number, p: number) {
  const up = easeOut(span(p, 0, 0.25));
  const alpha = 1 - span(p, 0.55, 1);
  const s = r * 0.95 * (0.7 + 0.3 * up);
  const pts = [
    [-0.72, -0.8],
    [0, -1],
    [0.72, -0.8],
    [0.68, 0.15],
    [0.4, 0.65],
    [0, 1],
    [-0.4, 0.65],
    [-0.68, 0.15],
  ].map(([x, y]) => ({ x: at.x + x! * s, y: at.y + y! * s }));
  g.poly(flat(pts))
    .fill({ color: 0x9c_c8_ff, alpha: 0.38 * alpha * up })
    .stroke({ color: 0xff_ff_ff, width: 3, alpha: alpha * up, join: "round" });
  // A glint across it.
  const x = at.x + s * mix(-0.6, 0.6, span(p, 0.1, 0.55));
  const glint = arch(span(p, 0.1, 0.55));
  g.moveTo(x - s * 0.12, at.y - s * 0.7)
    .lineTo(x + s * 0.12, at.y + s * 0.45)
    .stroke({ color: 0xff_ff_ff, width: s * 0.12, alpha: 0.7 * glint * alpha });
}

/** Stars that burst up round someone who's levelled up. */
export function drawCheer(g: Graphics, s: Spot, p: number) {
  const { at, r, u, look, seed } = s;
  glow(g, at, r * 1.5, look.glow, arch(p));
  for (let i = 0; i < 22; i++) {
    const q = span(p, scatter(seed, i) * 0.3, 0.7 + scatter(seed, i + 9) * 0.3);
    if (q <= 0 || q >= 1) continue;
    const on = polar(at, (i / 22) * TURN + q * 0.8, r * (0.6 + 1.1 * easeOut(q)));
    piece(g, look, {
      at: { x: on.x, y: on.y - u * 0.35 * q },
      r: u * 0.085 * (0.6 + scatter(seed, i + 50)),
      angle: q * 3,
      alpha: arch(q),
    });
  }
}
