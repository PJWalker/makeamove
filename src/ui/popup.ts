import type * as React from "react";

import { leave, originRect, releaseMorph, showFromOrigin } from "./morph";
import { nextZ } from "./windows";
import { RESIZE_CURSORS, resizeRect } from "./resizeRect";
import type { ResizeDir } from "./resizeRect";
import { trackPointer } from "./pointer";

/*
 * Pop-up panels: non-modal <dialog>s that float above the table, open
 * without a backdrop, and can be dragged by their title bar. Each one opens
 * where it came from, growing out of whatever opened it (see morph.ts), so
 * it doesn't jump somewhere else on screen. Without an origin, a pop-up
 * opens where it was last left, or else centred.
 */

/** How much of a pop-up must stay on screen, so it can always be dragged back. */
const KEEP_VISIBLE = 80;

const whole = (v: number) => Math.round(v);
const CASCADE = 28;

function place(element: HTMLElement, x: number, y: number) {
  const { width } = element.getBoundingClientRect();
  element.style.left = `${whole(Math.min(innerWidth - KEEP_VISIBLE, Math.max(KEEP_VISIBLE - width, x)))}px`;
  element.style.top = `${whole(Math.min(innerHeight - 40, Math.max(0, y)))}px`;
}

/** How far a pop-up opening over its spawner keeps from the window's edges. */
const MARGIN = 8;

/**
 * Place a pop-up that is just opening over what spawned it, wholly on
 * screen: from the spawner's top edge down, or where that won't fit, from
 * its bottom edge up. It's draggable from then on, so this sets plain
 * coordinates rather than anchoring it (see ui/anchor.ts).
 */
function placeOver(element: HTMLElement, from: DOMRect) {
  const w = element.offsetWidth;
  const h = element.offsetHeight;
  const down = innerHeight - MARGIN - from.top;
  const up = from.bottom - MARGIN;
  const y = h <= down || down >= up ? from.top : from.bottom - h;
  element.style.left = `${whole(Math.max(MARGIN, Math.min(from.left, innerWidth - w - MARGIN)))}px`;
  element.style.top = `${whole(Math.max(MARGIN, Math.min(y, innerHeight - h - MARGIN)))}px`;
}

/** Bring a pop-up in front of every other window. */
export function raisePopup(dialog: HTMLElement) {
  dialog.style.zIndex = String(nextZ());
}

/**
 * Close a window, shrinking it back into what opened it (see morph.ts), and
 * update its owner from the captured open state.
 */
export function closePopup(dialog: HTMLDialogElement | null | undefined, onClose?: () => void) {
  if (!dialog?.open) return;
  void leave(dialog, () => {
    dialog.close();
    onClose?.();
  });
}

/** How long a menu may take to close before its pop-up stops waiting for the focus. */
const MENU_CLOSE_MS = 1000;

/**
 * A menu gives focus back to what opened it as it closes, after the pop-up it
 * opened has already shown. Take it back once the menu is gone, so Escape
 * closes the pop-up in front.
 */
function focusAfterMenu(dialog: HTMLDialogElement) {
  const started = performance.now();
  const wait = () => {
    if (performance.now() - started > MENU_CLOSE_MS) return;
    if (document.querySelector("[data-context-menu]")) {
      requestAnimationFrame(wait);
      return;
    }
    // The menu's own hand-back is a frame after it goes.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (dialog.open && !dialog.contains(document.activeElement))
          dialog.focus({ preventScroll: true });
      }),
    );
  };
  requestAnimationFrame(wait);
}

/** Open a pop-up (or bring it forward if it's already open). */
export function openPopup(dialog: HTMLDialogElement | null | undefined) {
  if (!dialog) return;
  raisePopup(dialog);
  if (dialog.open) {
    releaseMorph();
    return;
  }
  const at = originRect();
  if (document.querySelector("[data-context-menu]")) focusAfterMenu(dialog);
  showFromOrigin(dialog, () => {
    dialog.show();
    if (at) placeOver(dialog, at);
    else placeFresh(dialog);
  });
}

/** Place a pop-up opening with no origin: where it was left, or else centred. */
function placeFresh(dialog: HTMLDialogElement) {
  const r = dialog.getBoundingClientRect();
  if (dialog.style.left) {
    place(dialog, r.left, r.top);
    return;
  }
  // Centred, stepping down and right past any pop-up already there.
  let x = (innerWidth - r.width) / 2;
  let y = Math.max(48, (innerHeight - r.height) / 3);
  const others = [...document.querySelectorAll<HTMLElement>("dialog[open]")].filter(
    (d) => d !== dialog,
  );
  const taken = (x: number, y: number) =>
    others.some((d) => Math.abs(d.offsetLeft - x) < 8 && Math.abs(d.offsetTop - y) < 48);
  while (taken(whole(x), whole(y))) {
    x += CASCADE;
    y += CASCADE;
  }
  place(dialog, x, y);
}

/**
 * Resize a pop-up from an edge or corner, like a floating window; call from
 * a resize zone's pointerdown. Once sized by hand, a pop-up keeps that size
 * (its body scrolls) instead of fitting its content.
 */
export function resizePopup(
  dialog: HTMLElement,
  e: PointerEvent | React.PointerEvent,
  dir: ResizeDir,
) {
  if (e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  raisePopup(dialog);
  // Layout size, not getBoundingClientRect: that would include the grow
  // animation's scale if the pop-up is still opening.
  const start = {
    x: dialog.offsetLeft,
    y: dialog.offsetTop,
    w: dialog.offsetWidth,
    h: dialog.offsetHeight,
  };
  dialog.dataset["sized"] = "true";
  trackPointer(RESIZE_CURSORS[dir], (event) => {
    const next = resizeRect(start, dir, event.clientX - e.clientX, event.clientY - e.clientY);
    Object.assign(dialog.style, {
      left: `${next.x}px`,
      top: `${next.y}px`,
      width: `${next.w}px`,
      height: `${next.h}px`,
    });
  });
}

/** Drag a pop-up by its title bar; call from the bar's pointerdown. */
export function dragPopup(dialog: HTMLElement, e: PointerEvent | React.PointerEvent) {
  if (e.button !== 0 || (e.target as HTMLElement).closest("button, input, select, textarea"))
    return;
  e.preventDefault();
  raisePopup(dialog);
  // Use layout coordinates: the opening scale/FLIP animation changes the
  // visual rect, but dragging writes untransformed left/top coordinates.
  const dx = e.clientX - dialog.offsetLeft;
  const dy = e.clientY - dialog.offsetTop;
  dialog.dataset["lifted"] = "true";
  trackPointer(
    "grabbing",
    (event) => {
      place(dialog, event.clientX - dx, event.clientY - dy);
    },
    () => delete dialog.dataset["lifted"],
  );
}
