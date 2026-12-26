import type { Graphics } from "pixi.js";
import { clamp01, easeOut, span } from "../ease";
import type { Point } from "../grid";
import { glideProgress, WAKE_MS } from "../tokenMotion";
import type { Glide } from "../tokenMotion";
import { glow, scatter } from "./strikes";

/** How long a mark a move leaves takes to fade once it's passed, in ms. */
const MARK_MS = 420;
/** How far apart a trail's marks are, in cells. */
const SPACING = { walk: 0.34, jump: 0.34, fly: 0.3, swim: 0.55, burrow: 0.26, teleport: 1 };

export interface WakeLook {
  /** From the world to the screen. */
  toScreen: (p: Point) => Point;
  /** Whether this device may see a place, so a trail never leads out of hiding. */
  clear: (p: Point) => boolean;
  /** A cell on the screen, in px, and the token's radius. */
  u: number;
  r: number;
}

/**
 * What a token leaves behind it: footfalls, wind, ripples, thrown-up earth,
 * or a flash where it vanished and appeared. Marks fade once it's passed.
 */
export function drawWake(g: Graphics, wake: Glide, look: WakeLook, now: number) {
  if (wake.style === "teleport") {
    blinks(g, wake, look, now);
    return;
  }
  const gap = SPACING[wake.style];
  const count = Math.min(80, Math.floor(wake.cells / gap));
  // Which way it went, as it looks on screen.
  const from = look.toScreen(wake.from);
  const to = look.toScreen(wake.to);
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  for (let i = 0; i < count; i++) {
    const along = (i * gap) / wake.cells;
    const age = now - passedAt(wake, along);
    if (age < 0 || age > MARK_MS + WAKE_MS) continue;
    const world = {
      x: wake.from.x + (wake.to.x - wake.from.x) * along,
      y: wake.from.y + (wake.to.y - wake.from.y) * along,
    };
    if (!look.clear(world)) continue;
    mark(g, wake, { at: look.toScreen(world), angle, i, p: clamp01(age / MARK_MS), ...look });
  }
  if (wake.style === "jump") landing(g, wake, look, now);
}

/** When a glide went by a place `along` its way (0 to 1), as near as matters. */
function passedAt(wake: Glide, along: number): number {
  let early = 0;
  let late = wake.ms;
  // Progress only ever grows, so halve in on it.
  for (let k = 0; k < 9; k++) {
    const middle = (early + late) / 2;
    if (glideProgress(wake, wake.start + middle) < along) early = middle;
    else late = middle;
  }
  return wake.start + late;
}

function mark(
  g: Graphics,
  wake: Glide,
  { at, angle, i, p, u, r }: WakeLook & { at: Point; angle: number; i: number; p: number },
) {
  const fade = 1 - p;
  const side = i % 2 ? 1 : -1;
  const across = { x: -Math.sin(angle), y: Math.cos(angle) };
  switch (wake.style) {
    case "walk":
    case "jump": {
      if (wake.style === "jump") return;
      const x = at.x + across.x * side * r * 0.28;
      const y = at.y + across.y * side * r * 0.28;
      g.circle(x, y, u * 0.055).fill({ color: 0xff_ff_ff, alpha: 0.5 * fade });
      return;
    }
    case "fly": {
      const x = at.x + across.x * side * r * (0.5 + 0.3 * p);
      const y = at.y + across.y * side * r * (0.5 + 0.3 * p);
      const length = u * 0.28;
      g.moveTo(x - Math.cos(angle) * length, y - Math.sin(angle) * length)
        .lineTo(x, y)
        .stroke({ color: 0xff_ff_ff, width: 2, alpha: 0.45 * fade, cap: "round" });
      return;
    }
    case "swim": {
      g.ellipse(at.x, at.y, r * (0.55 + 0.75 * easeOut(p)), r * (0.45 + 0.62 * easeOut(p))).stroke({
        color: 0xb8_e6_ff,
        width: 2,
        alpha: 0.6 * fade,
      });
      return;
    }
    case "burrow": {
      for (let k = 0; k < 3; k++) {
        const x = at.x + (scatter(i, k) - 0.5) * r * 1.3;
        const y = at.y + (scatter(i, k + 5) - 0.5) * r * 1.3 - u * 0.12 * Math.sin(p * Math.PI);
        g.circle(x, y, u * (0.05 + 0.06 * scatter(i, k + 9))).fill({
          color: k === 1 ? 0x5c_40_24 : 0x8a_63_3a,
          alpha: 0.9 * fade,
        });
      }
      break;
    }
    case "teleport": {
      // Drawn at its ends alone.
      break;
    }
  }
}

/** A puff of dust as a jump comes down. */
function landing(g: Graphics, wake: Glide, look: WakeLook, now: number) {
  const p = span(now, wake.start + wake.ms * 0.85, wake.start + wake.ms + WAKE_MS * 0.6);
  if (p <= 0 || p >= 1 || !look.clear(wake.to)) return;
  const at = look.toScreen(wake.to);
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2;
    const d = look.r * (0.9 + 0.6 * easeOut(p));
    g.circle(at.x + Math.cos(angle) * d, at.y + Math.sin(angle) * d, look.u * 0.09 * (1 + p)).fill({
      color: 0xe6_d8_bd,
      alpha: 0.45 * (1 - p),
    });
  }
}

/** A flash where a token vanished, then where it's appeared. */
function blinks(g: Graphics, wake: Glide, look: WakeLook, now: number) {
  for (const [place, from] of [
    [wake.from, 0.15],
    [wake.to, 0.5],
  ] as const) {
    const start = wake.start + wake.ms * from;
    const p = span(now, start, start + 480);
    if (p <= 0 || p >= 1 || !look.clear(place)) continue;
    const at = look.toScreen(place);
    glow(g, at, look.r * (0.5 + 0.9 * easeOut(p)), 0xb6_8c_ff, 1 - p);
    g.circle(at.x, at.y, look.r * (0.3 + 1.1 * easeOut(p))).stroke({
      color: 0xe6_d6_ff,
      width: 3 * (1 - p) + 0.5,
      alpha: 1 - p,
    });
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10 + scatter(i, 2)) * Math.PI * 2;
      const d = look.r * (0.4 + (0.6 + scatter(i, 3)) * easeOut(p));
      g.circle(at.x + Math.cos(angle) * d, at.y + Math.sin(angle) * d, look.u * 0.045).fill({
        color: 0xff_ff_ff,
        alpha: 1 - p,
      });
    }
  }
}
