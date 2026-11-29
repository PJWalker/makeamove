import { isBoolean, isNumber, objectOf } from "../../lib/guards";
import { store } from "../../lib/store";
import { getStorageJson, setStorageJson } from "../../platform/localStorage";

/** How loud this device plays the table's sound: each player's own, kept across campaigns. */
export interface Listening {
  /** 0 to 1, on top of the GM's volume for everyone. */
  music: number;
  effects: number;
  muted: boolean;
}

const KEY = "mam:listening";
const DEFAULTS: Listening = { music: 0.8, effects: 0.8, muted: false };
const isListening = objectOf({ music: isNumber, effects: isNumber, muted: isBoolean });

export const listening = store<Listening>(getStorageJson(KEY, isListening, DEFAULTS));

export function setListening(patch: Partial<Listening>) {
  const next = { ...listening.value, ...patch };
  next.music = Math.min(1, Math.max(0, next.music));
  next.effects = Math.min(1, Math.max(0, next.effects));
  listening.value = next;
  setStorageJson(KEY, next);
}
