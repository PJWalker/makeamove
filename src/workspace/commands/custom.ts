import type { Campaign } from "../../campaign/campaign";
import type { SlotLook } from "../../campaign/schema";
import { device } from "../../platform/device";
import IS_MAC from "../../platform/os";
import { findActionForCombo, rebindEntries } from "./keybind";

export type { SlotLook } from "../../campaign/schema";

/*
 * A player's own touches on actions: what a hotbar slot is called and shows,
 * and keyboard shortcuts. Kept in the player's member entry, like the hotbar
 * itself, so they follow the player between devices and touch no one else's.
 */

const mine = (campaign: Campaign) => campaign.members.get(device.value.id);

export function slotLook(campaign: Campaign, id: string): SlotLook {
  return mine(campaign)?.get("hotbarLooks")?.get(id) ?? {};
}

/** Change a slot's name or icon; `undefined` puts the action's own back. */
export function setSlotLook(campaign: Campaign, id: string, patch: SlotLook) {
  const entry = mine(campaign);
  if (!entry) return;
  const next: SlotLook = { ...slotLook(campaign, id), ...patch };
  for (const k of Object.keys(next) as (keyof SlotLook)[]) if (!next[k]) delete next[k];
  if (Object.keys(next).length > 0) entry.ensure("hotbarLooks").set(id, next);
  else entry.get("hotbarLooks")?.delete(id);
}

/** Action id to key combo, as `comboOf` writes it. */
export function shortcuts(campaign: Campaign): Record<string, string> {
  return mine(campaign)?.get("shortcuts")?.read() ?? {};
}

export const shortcutFor = (campaign: Campaign, id: string): string | undefined =>
  shortcuts(campaign)[id];

/**
 * Bind a combo to an action, taking it from any other action that had it; null unbinds.
 * Only the actions whose combo changes are written, so edits to others from another device are kept.
 */
export function setShortcut(campaign: Campaign, id: string, combo: string | null) {
  const entry = mine(campaign);
  if (!entry) return;
  const before = shortcuts(campaign);
  const after = rebind(before, id, combo);
  const stored = entry.ensure("shortcuts");
  stored.transact(() => {
    for (const action of Object.keys(before)) if (!(action in after)) stored.delete(action);
    for (const [action, keys] of Object.entries(after))
      if (before[action] !== keys) stored.set(action, keys);
  });
}

export function rebind(
  all: Record<string, string>,
  id: string,
  combo: string | null,
): Record<string, string> {
  const entries = Object.entries(all).map(([action, c]) => ({
    action,
    combo: c,
  }));
  const next: Record<string, string> = {};
  for (const entry of rebindEntries(entries, id, combo ?? "")) next[entry.action] = entry.combo;
  return next;
}

/** The action a combo runs, if any. */
export function actionForCombo(all: Record<string, string>, combo: string): string | undefined {
  const entries = Object.entries(all).map(([action, c]) => ({
    action,
    combo: c,
  }));
  const found = findActionForCombo(entries, combo);
  return found === "" ? undefined : found;
}

const MODIFIERS = new Set(["Control", "Alt", "Shift", "Meta", "CapsLock", "Fn", "OS"]);

/**
 * A key press as a combo like `Ctrl+Shift+R`, or null for a lone modifier.
 * Letters and digits come from the physical key, so Alt+R on a Mac (which
 * types ®) is still Alt+R.
 */
export function comboOf(
  e: Pick<KeyboardEvent, "altKey" | "code" | "ctrlKey" | "key" | "metaKey" | "shiftKey">,
): string | null {
  if (MODIFIERS.has(e.key)) return null;
  let key = keyName(e);
  if (!key || key === "Unidentified" || key === "Dead") return null;
  if (key.startsWith("Arrow")) key = key.slice(5);
  const parts = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  if (e.metaKey) parts.push("Meta");
  return [...parts, key].join("+");
}

const BRACKETS: Record<string, string> = {
  BracketLeft: "[",
  BracketRight: "]",
};

/** The key of a press, without modifiers: letters, digits and brackets by physical key, so Shift doesn't change them. */
function keyName(e: Pick<KeyboardEvent, "code" | "key">): string {
  const physical =
    /^Key([A-Z])$/.exec(e.code)?.[1] ??
    /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1] ??
    BRACKETS[e.code];
  if (physical) return physical;
  if (e.key === " ") return "Space";
  return e.key.length === 1 ? e.key.toUpperCase() : e.key;
}

/** Whether a combo should still fire while typing in a field: only with Ctrl or Cmd held. */
export const firesWhileTyping = (combo: string) => /(^|\+)(Ctrl|Meta)\+/.test(combo);

/** A built-in combo for this platform: `Mod` is Cmd on a Mac and Ctrl elsewhere, kept in `comboOf`'s order. */
export function platformCombo(combo: string, mac = IS_MAC): string {
  if (!combo.includes("Mod+")) return combo;
  const parts = combo.split("+");
  const key = parts.at(-1)!;
  const mods = new Set(parts.slice(0, -1).map((m) => (m === "Mod" ? (mac ? "Meta" : "Ctrl") : m)));
  return [...["Ctrl", "Alt", "Shift", "Meta"].filter((m) => mods.has(m)), key].join("+");
}
const MAC_GLYPHS: Record<string, string> = {
  Ctrl: "⌃",
  Alt: "⌥",
  Shift: "⇧",
  Meta: "⌘",
};
const ARROWS: Record<string, string> = {
  Up: "↑",
  Down: "↓",
  Left: "←",
  Right: "→",
};

/** A combo as people read it: ⌥⇧R on a Mac, Alt+Shift+R elsewhere. */
export function showCombo(combo: string, mac = IS_MAC): string {
  const parts = combo.split("+");
  // "+" itself is a key: `Shift++`.
  if (combo.endsWith("++")) parts.splice(-2, 2, "+");
  const last = parts.at(-1) ?? "";
  const key = ARROWS[last] ?? last;
  const mods = parts.slice(0, -1);
  if (mac) return mods.map((m) => MAC_GLYPHS[m]).join("") + key;
  return [...mods.map((m) => (m === "Meta" ? "Win" : m)), key].join("+");
}
