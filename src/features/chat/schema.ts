import {
  arrayOf,
  isBoolean,
  isNumber,
  isObject,
  isString,
  objectOf,
  oneOf,
  optional,
} from "../../lib/guards";
import type { Guard } from "../../lib/guards";
import type { ChatMessage } from "./types";

/*
 * What a chat message must hold to be shown. A peer on another version may
 * have posted one this version can't: it's left out, and the log carries on.
 */

const isRichText = (v: unknown): v is object =>
  isObject(v) && isString((v as { type?: unknown }).type);
/** Text saved before rules text became rich text is a plain string (see asRichText). */
const isRulesText = (v: unknown): v is object | string => isString(v) || isRichText(v);

const isDie = objectOf({ sides: isNumber, value: isNumber, kept: isBoolean });
const isDiceTerm = objectOf({
  kind: oneOf("dice"),
  sign: oneOf(-1, 1),
  notation: isString,
  dice: arrayOf(isDie),
  subtotal: isNumber,
});
const isFlatTerm = objectOf({ kind: oneOf("flat"), sign: oneOf(-1, 1), value: isNumber });
const isRoll = objectOf({
  formula: isString,
  terms: arrayOf((v): v is object => isDiceTerm(v) || isFlatTerm(v)),
  total: isNumber,
});

const isTarget = objectOf({
  id: isString,
  name: isString,
  characterId: optional(isString),
  roll: optional(isRoll),
});
const isSuggestion = objectOf({ id: isString, label: isString });
const isSave = objectOf({
  action: isString,
  name: isString,
  difficulty: isNumber,
  success: isString,
  failure: isString,
});

const isBase = objectOf({
  id: isString,
  hlc: isString,
  author: isString,
  name: isString,
  colour: optional(isString),
});

/** What each kind of message has, beside who sent it and when. */
const KINDS: Record<ChatMessage["kind"], Guard<unknown>> = {
  text: objectOf({
    text: isRichText,
    to: optional(arrayOf(isString)),
    toNames: optional(arrayOf(isString)),
  }),
  roll: objectOf({
    roll: isRoll,
    comment: optional(isString),
    visibility: oneOf("private", "public"),
    damage: optional(objectOf({ type: isString, targets: arrayOf(isTarget) })),
  }),
  system: objectOf({ text: isString, sceneId: optional(isString) }),
  move: objectOf({
    moveId: isString,
    moveName: isString,
    text: optional(isRulesText),
    characterId: isString,
    characterName: isString,
    targets: optional(arrayOf(isTarget)),
    roll: optional(isRoll),
    outcome: isRulesText,
    suggestions: arrayOf(isSuggestion),
    save: optional(isSave),
  }),
  timer: objectOf({ label: isString, seconds: isNumber, endsAt: isNumber }),
  counter: objectOf({ label: isString, start: isNumber, max: optional(isNumber) }),
};

const isKind = (kind: unknown): kind is ChatMessage["kind"] =>
  isString(kind) && Object.hasOwn(KINDS, kind);

export default function isChatMessage(v: unknown): v is ChatMessage {
  if (!isBase(v)) return false;
  const kind: unknown = Reflect.get(v, "kind");
  return isKind(kind) && KINDS[kind](v);
}
