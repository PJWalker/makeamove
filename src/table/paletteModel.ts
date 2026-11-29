import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import { pinToHotbar } from "../workspace/commands/campaign";
import type { Entity } from "../workspace/commands/sentence";
import type { Action, ActionArg, ActionArgOption } from "../workspace/commands/types";
import { actionMenuItems } from "../workspace/actionMenu";
import { dragEntity } from "../workspace/entityDrag";
import { actionEntity } from "../workspace/dragEntities";
import menuTrigger from "../ui/menuTrigger";
import type { MenuItem } from "../ui/ContextMenu";
import type { CampaignContext } from "../workspace/campaignContext";

export type SlotId = "object" | "subject" | "verb" | `arg:${string}`;
export type CaretEdge = "end" | "start";

export interface PaletteQueries {
  subject: string;
  verb: string;
  object: string;
  args: Record<string, string>;
}

export const ARG_PREFIX_LEN = 4;

export const argSlotId = (index: number): SlotId => `arg:${String(index)}`;

export function entityKindLabel(entity: Entity): string {
  if (entity.isSelf) return "Your Character";
  if (entity.kind === "character") return "Character";
  if (entity.kind === "selection") return "Selection";
  return "Token";
}

export function argOptionsFor(arg: ActionArg, query: string): ActionArgOption[] {
  const trimmed = query.trim();
  const lower = trimmed.toLowerCase();
  const matches = arg.options.filter(
    (option) =>
      !lower ||
      option.label.toLowerCase().includes(lower) ||
      (option.detail?.toLowerCase().includes(lower) ?? false),
  );
  if (arg.freeform && trimmed && !matches.some((o) => o.label.toLowerCase() === lower)) {
    return [
      { id: `custom:${trimmed}`, label: trimmed, detail: "Custom value", value: trimmed },
      ...matches,
    ];
  }
  return matches;
}

export function resolvedPreview(
  action: Action | undefined,
  slots: { subject: Entity | null; object: Entity | null },
  argValues: Record<string, ActionArgOption>,
): string {
  if (!action) return "";
  const uses = action.uses ?? { subject: false, object: false };
  const argsText = (action.args ?? [])
    .map((arg) => argValues[arg.key]?.label ?? `[${arg.label}]`)
    .join(" ");
  const verbPart = argsText ? `${action.title} ${argsText}` : action.title;
  const parts: string[] = [];
  if (uses.subject && slots.subject) parts.push(slots.subject.name);
  parts.push(verbPart);
  if (uses.object && slots.object) parts.push(`${action.preposition ?? "on"} ${slots.object.name}`);
  return parts.join(" ");
}

export function globalActions(index: Action[], boundKeys: Set<string>): Action[] {
  const out: Action[] = [];
  for (const action of index) {
    if (boundKeys.has(action.verb ?? action.id)) continue;
    out.push({ ...action, uses: { subject: false, object: false } });
  }
  return out;
}

export function focusOrderFor(committed: Action | null): SlotId[] {
  const order: SlotId[] = ["subject"];
  if (committed) {
    const args = committed.args ?? [];
    for (let i = 0; i < args.length; i++) order.push(argSlotId(i));
  } else {
    order.push("verb");
  }
  if (!committed || committed.uses?.object !== false) order.push("object");
  return order;
}

export function caretAtEdges(input: HTMLInputElement | null | undefined) {
  if (!input) return { atStart: true, atEnd: true };
  return {
    atStart: input.selectionStart === 0 && input.selectionEnd === 0,
    atEnd: input.selectionStart === input.value.length && input.selectionEnd === input.value.length,
  };
}

export function buildRowTriggers(
  context: CampaignContext,
  action: Action,
  callbacks: {
    onMenu: (menu: { x: number; y: number; items: MenuItem[] }) => void;
    onRun: () => void;
    onNote: (text: string) => void;
  },
) {
  const trigger = menuTrigger((x, y) => {
    callbacks.onMenu({
      x,
      y,
      items: [
        ...actionMenuItems(context, [{ id: action.id, title: action.title }], () => {
          context.table.closePalette();
        }),
        ...(action.available === true ? [{ label: "Run", onSelect: callbacks.onRun }] : []),
      ],
    });
  });
  return {
    onContextMenu: trigger.onContextMenu,
    onPointerDown(event: ReactPointerEvent) {
      trigger.onPointerDown(event);
      const what = actionEntity(context, action.id, action.title);
      dragEntity(context.canvas, event, {
        ...what,
        pin: (slot) => {
          context.execute(pinToHotbar, { key: action.id, at: slot });
          callbacks.onNote(`Added ${action.title} to the hotbar`);
        },
      });
    },
  };
}

export function updateSlotQuery(
  prev: PaletteQueries,
  slot: SlotId,
  change: { value: string; argKey?: string },
): PaletteQueries {
  if (slot === "subject") return { ...prev, subject: change.value };
  if (slot === "verb") return { ...prev, verb: change.value };
  if (slot === "object") return { ...prev, object: change.value };
  return change.argKey ? { ...prev, args: { ...prev.args, [change.argKey]: change.value } } : prev;
}

export interface KeyHandlerContext {
  focus: SlotId;
  subject: Entity | null;
  object: Entity | null;
  committed: Action | null;
  queries: PaletteQueries;
  argValues: Record<string, ActionArgOption>;
  verbResults: Action[];
  entityResults: Entity[];
  argResults: ActionArgOption[];
  activeArgIndex: number;
  activeIndex: number;
  activeListLength: number;
  hasMenu: boolean;
  activeInput: HTMLInputElement | null | undefined;
  focusSlot: (slot: SlotId, caret?: CaretEdge) => void;
  stepSlot: (direction: -1 | 1, wrap: boolean) => boolean;
  setSubject: (entity: Entity | null) => void;
  setObject: (entity: Entity | null) => void;
  clearArgValue: (key: string) => void;
  uncommitVerb: (restoreTitle?: boolean) => void;
  togglePin: (action: Action) => void;
  chooseAction: (action: Action | undefined, secondary?: boolean) => void;
  executeCurrent: () => void;
  pickArg: (argIndex: number, option: ActionArgOption) => void;
  pickEntity: (slot: "object" | "subject", entity: Entity) => void;
  setCursor: (next: number) => void;
  closePalette: () => void;
}

function handlePaletteBackspace(event: ReactKeyboardEvent, k: KeyHandlerContext) {
  if (k.focus === "verb" && k.queries.verb === "") {
    event.preventDefault();
    k.focusSlot("subject", "end");
  } else if (k.focus === "object" && k.queries.object === "") {
    event.preventDefault();
    if (k.object) k.setObject(null);
    else k.stepSlot(-1, false);
  } else if (k.focus === "subject" && k.queries.subject === "" && k.subject) {
    event.preventDefault();
    k.setSubject(null);
  } else if (k.focus.startsWith("arg:") && k.committed?.args) {
    const argDef = k.committed.args[k.activeArgIndex];
    if (!argDef || (k.queries.args[argDef.key] ?? "") !== "") return;
    event.preventDefault();
    if (k.argValues[argDef.key]) k.clearArgValue(argDef.key);
    else if (k.activeArgIndex > 0) k.focusSlot(argSlotId(k.activeArgIndex - 1), "end");
    else k.uncommitVerb(true);
  }
}

function handlePaletteEnter(event: ReactKeyboardEvent, k: KeyHandlerContext) {
  if (event.altKey && k.focus === "verb") {
    const action = k.verbResults[k.activeIndex];
    if (action) k.togglePin(action);
    return;
  }
  if (k.focus === "verb") {
    k.chooseAction(k.verbResults[k.activeIndex], event.shiftKey);
  } else if (k.focus.startsWith("arg:") && k.committed?.args) {
    const argDef = k.committed.args[k.activeArgIndex];
    if (!argDef) return;
    const chosen = k.argResults[k.activeIndex];
    if (k.argValues[argDef.key] && (k.queries.args[argDef.key] ?? "").trim() === "")
      k.executeCurrent();
    else if (chosen) k.pickArg(k.activeArgIndex, chosen);
    else if (!argDef.required) k.executeCurrent();
  } else if (k.focus === "subject" || k.focus === "object") {
    const chosen = k.entityResults[k.activeIndex];
    if (chosen) k.pickEntity(k.focus, chosen);
  }
}

function handlePaletteEscape(k: KeyHandlerContext) {
  if (k.focus === "subject" || k.focus === "object")
    k.focusSlot(k.committed ? argSlotId(0) : "verb", "end");
  else if (k.committed) k.uncommitVerb(false);
  else k.closePalette();
}

export function dispatchPaletteKey(event: ReactKeyboardEvent, k: KeyHandlerContext) {
  if (event.key === "Escape" && k.hasMenu) return;
  const { atStart, atEnd } = caretAtEdges(k.activeInput);

  if (event.key === "ArrowLeft" && atStart && k.stepSlot(-1, false)) {
    event.preventDefault();
  } else if (event.key === "ArrowRight" && atEnd && k.stepSlot(1, false)) {
    event.preventDefault();
  } else if (event.key === "Tab") {
    event.preventDefault();
    k.stepSlot(event.shiftKey ? -1 : 1, true);
  } else if (event.key === "Escape") {
    event.preventDefault();
    handlePaletteEscape(k);
  } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && k.activeListLength > 0) {
    event.preventDefault();
    const delta = event.key === "ArrowDown" ? 1 : -1;
    k.setCursor((k.activeIndex + delta + k.activeListLength) % k.activeListLength);
  } else if (event.key === "Backspace" && atStart) {
    handlePaletteBackspace(event, k);
  } else if (event.key === "Enter") {
    event.preventDefault();
    handlePaletteEnter(event, k);
  }
}
