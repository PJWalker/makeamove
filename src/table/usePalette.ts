import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { callKey } from "../kernel/commands";
import { diceFormula } from "../features/chat/slash";
import { isPinned } from "../features/characters/hotbar";
import { pinToHotbar, unpinFromHotbar } from "../workspace/commands/campaign";
import { roll } from "../workspace/commands/chat";
import { rank } from "../workspace/commands/search";
import { entities, initialSlots, pickerEntities, svoActions } from "../workspace/commands/sentence";
import type { Entity } from "../workspace/commands/sentence";
import type { Action, ActionArgOption } from "../workspace/commands/types";
import { findAction, listActions } from "../workspace/commands/views";
import { showFromOrigin } from "../ui/morph";
import type { MenuItem } from "../ui/ContextMenu";
import type { Campaign } from "../campaign/campaign";
import { useCampaign } from "../workspace/campaignContext";
import { useQuery } from "../ui/useQuery";
import {
  ARG_PREFIX_LEN,
  argOptionsFor,
  argSlotId,
  buildRowTriggers,
  dispatchPaletteKey,
  entityKindLabel,
  focusOrderFor,
  globalActions,
  updateSlotQuery,
} from "./paletteModel";
import type { CaretEdge, PaletteQueries, SlotId } from "./paletteModel";

function usePaletteResults(params: {
  focus: SlotId;
  subject: Entity | null;
  object: Entity | null;
  committed: Action | null;
  queries: PaletteQueries;
  known: Entity[];
}) {
  const context = useCampaign();
  const { focus, subject, object, committed, queries, known } = params;
  const index = useMemo(() => listActions(context), [context]);
  const allPickerEntities = useMemo(() => pickerEntities(known), [known]);
  const recent = useQuery(context.recent.ids);

  const verbResults = useMemo(() => {
    const bound = svoActions(context, { subject, object }, known);
    const boundKeys = new Set(bound.map((a) => a.verb ?? a.id));
    const globals = globalActions(index, boundKeys);
    const query = queries.verb;
    const ranked = query.trim()
      ? rank([...bound, ...globals], query, { recent })
      : [
          ...rank(bound, "", {
            recent,
            everything: Boolean(subject && !subject.isSelf) || Boolean(object),
          }),
          ...rank(globals, "", { recent }),
        ];
    const formula = diceFormula(query);
    const typedRoll = formula ? findAction(context, callKey(roll.id, { formula })) : undefined;
    return typedRoll
      ? [
          { ...typedRoll, uses: { subject: false, object: false } },
          ...ranked.filter((action) => action.id !== typedRoll.id),
        ]
      : ranked;
  }, [context, subject, object, known, index, queries.verb, recent]);

  const entityResults = useMemo(() => {
    if (focus !== "subject" && focus !== "object") return [];
    const q = queries[focus].trim().toLowerCase();
    return allPickerEntities.filter(
      (e) => !q || e.name.toLowerCase().includes(q) || entityKindLabel(e).toLowerCase().includes(q),
    );
  }, [focus, queries, allPickerEntities]);

  const activeArgIndex = focus.startsWith("arg:") ? Number(focus.slice(ARG_PREFIX_LEN)) : 0;
  const argResults = useMemo(() => {
    if (!focus.startsWith("arg:") || !committed?.args) return [];
    const argDef = committed.args[activeArgIndex];
    return argDef ? argOptionsFor(argDef, queries.args[argDef.key] ?? "") : [];
  }, [focus, committed, activeArgIndex, queries.args]);

  let activeListLength = entityResults.length;
  if (focus === "verb") activeListLength = verbResults.length;
  else if (focus.startsWith("arg:")) activeListLength = argResults.length;

  return { verbResults, entityResults, argResults, activeArgIndex, activeListLength };
}

function usePaletteDomEffects(params: {
  focus: SlotId;
  committed: Action | null;
  activeIndex: number;
  activeListLength: number;
}) {
  const context = useCampaign();
  const { focus, committed, activeIndex, activeListLength } = params;
  const listRef = useRef<HTMLUListElement>(null);
  const rootRef = useRef<HTMLDialogElement>(null);
  const slotInputsRef = useRef<Partial<Record<SlotId, HTMLInputElement | null>>>({});
  const pendingCaretRef = useRef<CaretEdge | null>("end");
  const returnToRef = useRef<Element | null>(document.activeElement);

  const registerInput = (slot: SlotId) => (element: HTMLInputElement | null) => {
    slotInputsRef.current[slot] = element;
  };

  useEffect(() => {
    const input = slotInputsRef.current[focus];
    if (!input) return;
    input.focus();
    if (pendingCaretRef.current) {
      const pos = pendingCaretRef.current === "start" ? 0 : input.value.length;
      input.setSelectionRange(pos, pos);
      pendingCaretRef.current = null;
    }
  }, [focus, committed]);

  useEffect(() => {
    const target = returnToRef.current;
    return () => {
      if (target instanceof HTMLElement && target.isConnected) target.focus();
    };
  }, []);

  useLayoutEffect(() => {
    const element = rootRef.current;
    if (!element) return undefined;
    showFromOrigin(element, () => undefined);
    return context.table.showingPalette(element);
  }, [context]);

  useEffect(() => {
    listRef.current
      ?.querySelector(`#palette-${String(activeIndex)}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, activeListLength]);

  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      const { target } = event;
      if (
        target instanceof Element &&
        !rootRef.current?.contains(target) &&
        !target.closest(".context-menu, .hotbar-palette")
      )
        context.table.closePalette();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
    };
  }, [context]);

  return { listRef, rootRef, slotInputsRef, pendingCaretRef, registerInput };
}

function runCommittedAction(
  context: ReturnType<typeof useCampaign>,
  action: Action,
  argValues: Record<string, ActionArgOption>,
) {
  const rawValues: Record<string, unknown> = {};
  for (const [key, opt] of Object.entries(argValues)) rawValues[key] = opt.value;
  context.table.closePalette();
  context.recent.note(action.verb ?? action.id);
  queueMicrotask(() => {
    if (action.runWithArgs) action.runWithArgs(rawValues);
    else action.run();
  });
}

export function usePalette(campaign: Campaign) {
  const context = useCampaign();
  const known = useMemo(() => entities(context), [context]);
  const initial = useMemo(() => initialSlots(context, known), [context, known]);

  const [subject, setSubject] = useState<Entity | null>(initial.subject);
  const [object, setObject] = useState<Entity | null>(initial.object);
  const [focus, setFocus] = useState<SlotId>("verb");
  const [committed, setCommitted] = useState<Action | null>(null);
  const [argValues, setArgValues] = useState<Record<string, ActionArgOption>>({});
  const [queries, setQueries] = useState<PaletteQueries>({
    subject: "",
    verb: "",
    object: "",
    args: {},
  });
  const [cursor, setCursor] = useState(0);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [note, setNote] = useState("");

  const { verbResults, entityResults, argResults, activeArgIndex, activeListLength } =
    usePaletteResults({ focus, subject, object, committed, queries, known });
  const activeIndex = Math.min(cursor, Math.max(0, activeListLength - 1));
  const { listRef, rootRef, slotInputsRef, pendingCaretRef, registerInput } = usePaletteDomEffects({
    focus,
    committed,
    activeIndex,
    activeListLength,
  });

  const previewAction = committed ?? verbResults[activeIndex];
  const uses = previewAction?.uses ?? { subject: true, object: Boolean(object) };
  const canRunCommitted = Boolean(
    committed &&
    (committed.args ?? []).every((arg) => !arg.required || Boolean(argValues[arg.key])),
  );

  function focusSlot(slot: SlotId, caret: CaretEdge = "end") {
    pendingCaretRef.current = caret;
    setFocus(slot);
    setCursor(0);
  }

  function setSlotQuery(slot: SlotId, value: string, argKey?: string) {
    setQueries((prev) => updateSlotQuery(prev, slot, { value, ...(argKey ? { argKey } : {}) }));
    setCursor(0);
  }

  function chooseAction(action: Action | undefined, secondary = false) {
    if (action?.available !== true) return;
    if (!secondary && action.args?.length) {
      setCommitted(action);
      setArgValues({});
      setQueries((prev) => ({ ...prev, verb: "", args: {} }));
      focusSlot(argSlotId(0), "start");
      return;
    }
    const callback = secondary ? action.open : action.run;
    if (!callback) return;
    context.table.closePalette();
    context.recent.note(action.verb ?? action.id);
    queueMicrotask(callback);
  }

  function uncommitVerb(restoreTitle = false) {
    const title = committed?.title ?? "";
    setCommitted(null);
    setArgValues({});
    setQueries((prev) => ({ ...prev, verb: restoreTitle ? title : "", args: {} }));
    focusSlot("verb", "end");
  }

  function executeCurrent() {
    if (!committed) {
      chooseAction(verbResults[activeIndex]);
      return;
    }
    if (!canRunCommitted) {
      const missing = (committed.args ?? []).findIndex(
        (arg) => arg.required && !argValues[arg.key],
      );
      if (missing !== -1) focusSlot(argSlotId(missing), "start");
      return;
    }
    runCommittedAction(context, committed, argValues);
  }

  function pickEntity(slot: "object" | "subject", entity: Entity) {
    if (slot === "subject") setSubject(entity);
    else setObject(entity);
    setQueries((prev) => ({ ...prev, [slot]: "" }));
    focusSlot(committed ? argSlotId(0) : "verb", "end");
  }

  function pickArg(argIndex: number, option: ActionArgOption) {
    const argDef = committed?.args?.[argIndex];
    if (!argDef) return;
    const nextValues = { ...argValues, [argDef.key]: option };
    setArgValues(nextValues);
    setQueries((prev) => ({ ...prev, args: { ...prev.args, [argDef.key]: "" } }));
    const nextUnfilled = (committed.args ?? []).findIndex(
      (a, i) => i > argIndex && !nextValues[a.key],
    );
    if (nextUnfilled === -1) setCursor(0);
    else focusSlot(argSlotId(nextUnfilled), "start");
  }

  function stepSlot(direction: -1 | 1, wrap: boolean): boolean {
    const order = focusOrderFor(committed);
    const current = order.indexOf(focus);
    if (current === -1) return false;
    let next = current + direction;
    if (next < 0 || next >= order.length) {
      if (!wrap) return false;
      next = (next + order.length) % order.length;
    }
    focusSlot(order[next]!, direction > 0 ? "start" : "end");
    return true;
  }

  function togglePin(action: Action) {
    const pinned = isPinned(campaign, action.id);
    if (pinned) context.execute(unpinFromHotbar, { key: action.id });
    else context.execute(pinToHotbar, { key: action.id });
    setNote(
      pinned ? `Removed ${action.title} from the hotbar` : `Added ${action.title} to the hotbar`,
    );
  }

  const rowTriggers = (action: Action, rowIndex: number) =>
    buildRowTriggers(context, action, {
      onMenu: (nextMenu) => {
        setCursor(rowIndex);
        setMenu(nextMenu);
      },
      onRun: () => {
        chooseAction(action);
      },
      onNote: setNote,
    });

  const state = {
    registerInput,
    focus,
    focusSlot,
    subject,
    object,
    committed,
    uncommitVerb,
    queries,
    setSlotQuery,
    argValues,
    previewAction,
    uses,
    canRunCommitted,
    executeCurrent,
    activeIndex,
    verbResults,
    entityResults,
    argResults,
    activeArgIndex,
    setCursor,
    rowTriggers,
    chooseAction,
    pickEntity,
    pickArg,
  };

  function handleKeyDown(event: ReactKeyboardEvent) {
    dispatchPaletteKey(event, {
      ...state,
      activeListLength,
      hasMenu: Boolean(menu),
      activeInput: slotInputsRef.current[focus],
      stepSlot,
      setSubject,
      setObject,
      clearArgValue: (key) => {
        setArgValues((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== key)));
      },
      togglePin,
      closePalette: () => {
        context.table.closePalette();
      },
    });
  }

  return { rootRef, listRef, handleKeyDown, menu, setMenu, note, state };
}

export type PaletteState = ReturnType<typeof usePalette>["state"];
