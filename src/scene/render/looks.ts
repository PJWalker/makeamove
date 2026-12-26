import { BitmapText, FilterEffect, Graphics, Sprite, ViewContainer } from "pixi.js";
import type { Container } from "pixi.js";
import { ReliefFilter } from "./reliefFilter";
import SightQuad from "./sightQuad";

/** A drawing as it stood: the same numbers again mean it would be drawn the same. */
export type Looks = readonly number[];

/** Pixi's own counts of what's changed on a container, which only ever go up. */
const countsOf = (c: Container) => [c.uid, c._didContainerChangeTick, c._didViewChangeTick];

/** Whether every change to what `c` itself draws is counted. Other meshes, and particles, change without a word. */
function counted(c: Container): boolean {
  return (
    !(c instanceof ViewContainer) ||
    c instanceof Graphics ||
    c instanceof Sprite ||
    c instanceof BitmapText ||
    c instanceof SightQuad
  );
}

/** Add how `c` and all in it look to `into`; false if there's no telling. */
function look(c: Container, into: number[]): boolean {
  into.push(...countsOf(c));
  // A hidden drawing's insides don't matter until it's shown, which counts as a change.
  if (!c.visible) return true;
  if (!counted(c)) return false;
  if (c instanceof SightQuad) into.push(c.version);
  const effects = c.effects ?? [];
  for (const effect of effects) {
    if (!(effect instanceof FilterEffect)) return false;
    for (const filter of effect.filters) {
      if (!(filter instanceof ReliefFilter)) return false;
      into.push(filter.uid, filter.version);
    }
  }
  into.push(effects.length, c.children.length);
  return c.children.every((child) => look(child, into));
}

/** How `c` looks in itself, wherever it is; null if there's no telling. */
export function looksIn(c: Container): Looks | null {
  const into: number[] = [];
  return look(c, into) ? into : null;
}

/**
 * How `roots` look now, wherever they are on the stage; null if there's no
 * telling, so they have to be drawn again. It's only sure of drawings whose
 * every change is counted, so a new kind of drawing is redrawn until it's
 * added here.
 */
export function looksOf(roots: readonly Container[]): Looks | null {
  const into: number[] = [];
  for (const root of roots) {
    for (let above = root.parent; above; above = above.parent) into.push(...countsOf(above));
    if (!look(root, into)) return null;
  }
  return into;
}

/** Whether a drawing still looks as it did. */
export const sameLooks = (a: Looks | null, b: Looks | null) =>
  a !== null && b !== null && a.length === b.length && a.every((n, i) => n === b[i]);
