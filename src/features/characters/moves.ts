import { emptyRichText } from "../../data/richText";
import type { RichText } from "../../data/richText";
import { roll } from "../dice/notation";
import type { Roll } from "../dice/notation";

import type { MoveSuggestion, MoveTarget, SaveRequest } from "../chat/types";
import type {
  ActionDef,
  Ask,
  CheckDifficulty,
  CheckStep,
  Derived,
  DataValue,
  GameSystem,
  SaveStep,
} from "../../systems/types";
import { canAfford, mergeCosts } from "./costs";
import type { Cost, Spend } from "./costs";
import type { CharacterView } from "./types";

/*
 * Making a move: work out the formula for its check, roll it,
 * read out the result, and list the follow-ups to offer. Everything about
 * the numbers comes from the system: its base roll, stats, results,
 * modifiers and follow-ups.
 */

export interface MoveChoice {
  /** For moves that ask which stat to roll. */
  stat?: string | undefined;
  /** For moves that ask for a number, such as a bond's bonus. */
  ask?: number | undefined;
  /** An extra situational bonus the player adds. */
  extra?: number | undefined;
  /** One of the system's roll modes (advantage), instead of its base roll. */
  mode?: string | undefined;
  difficulty?: number | undefined;
  rollBonuses?: string[] | undefined;
  /** Bonus tokens the character adds to the roll, by id. */
  bonusTokens?: string[] | undefined;
  variant?: string | undefined;
  counterMessageId?: string | undefined;
}

export interface MovePlan {
  formula: string;
  /** Modifiers the roll uses up, by id. */
  spends: string[];
  /** Single-use bonus tokens the roll uses up, by id. */
  spendsTokens: string[];
  resources: Spend[];
  rollValues: Record<string, number>;
}

const signed = (n: number, label: string) => `${n < 0 ? "-" : "+"}${Math.abs(n)}[${label}]`;

/** The check an action rolls, if it rolls one. */
export const checkOf = (action: ActionDef): CheckStep | undefined =>
  action.steps.find((s): s is CheckStep => s.kind === "check");

/** The roll request an action makes of its targets, if it makes one. */
export const saveOf = (action: ActionDef): SaveStep | undefined =>
  action.steps.find((s): s is SaveStep => s.kind === "save");

/** What the player has to be asked before this action can roll. */
export function needsChoice(action: ActionDef): Ask | null {
  return checkOf(action)?.ask ?? null;
}

/** Whether using this action opens the roll dialog: it asks for something, the system offers the character roll modes, or they hold bonus tokens. */
export function asksFirst(system: GameSystem, action: ActionDef, character?: CharacterView) {
  return (
    !!needsChoice(action) ||
    (!!checkOf(action) &&
      (rollModesFor(system, action, character).length > 0 ||
        (character?.bonusTokens ?? []).length > 0))
  );
}

/** The roll modes a character may pick for an action; with no character, only those open to anyone. */
export function rollModesFor(system: GameSystem, action: ActionDef, character?: CharacterView) {
  return (system.rollModes ?? []).filter(
    (mode) =>
      (!mode.categories || mode.categories.includes(action.category)) &&
      (!mode.available || (character !== undefined && mode.available(character))),
  );
}

export function resolveDifficulty(
  spec: CheckDifficulty,
  derived: Derived,
  chosen?: number,
  target?: number,
): number {
  const value = difficultyValue(spec, derived, chosen, target);
  if (value === undefined || !Number.isFinite(value)) throw new Error("Difficulty must be finite");
  if (spec.kind === "prompt" && (value < (spec.min ?? 0) || value > (spec.max ?? 99)))
    throw new Error("Difficulty is outside the allowed range");
  return value;
}

function difficultyValue(
  spec: CheckDifficulty,
  derived: Derived,
  chosen: number | undefined,
  target: number | undefined,
): number | undefined {
  switch (spec.kind) {
    case "fixed": {
      return spec.value;
    }
    case "derived": {
      return derived.values[spec.value];
    }
    case "target": {
      return target ?? chosen;
    }
    default: {
      return chosen ?? spec.initial;
    }
  }
}

export function canPayMove(c: CharacterView, plan: MovePlan): boolean {
  return canAfford(c.resources, plan.resources);
}

function resourcesFor(action: ActionDef, variantCosts: Cost[], bonusCosts: Cost[]) {
  return mergeCosts([...(action.costs ?? []), ...variantCosts, ...bonusCosts]);
}

/**
 * The formula for an action's check: the base roll, then the stat, every
 * bonus that applies (conditions first, then items), the asked-for number,
 * the character's standing modifiers and the player's extra bonus. Every
 * part carries a label so the card shows where each number came from.
 * `campaign` is the system's campaign-wide data, for rolls that depend on it.
 */
export function planMove(
  system: GameSystem,
  action: ActionDef,
  c: CharacterView,
  d: Derived,
  choice: MoveChoice = {},
  campaign: Record<string, DataValue> = {},
): MovePlan {
  const check = checkOf(action);
  const variants = action.variants?.(c, d) ?? [];
  const variant = variants.find((entry) => entry.id === choice.variant) ?? variants[0];
  const rollValues = variant?.values ?? {};
  let formula =
    rollModesFor(system, action, c).find((m) => m.id === choice.mode)?.roll ?? system.baseRoll;
  const stat = check?.ask?.kind === "stat" ? choice.stat : check?.stat;
  const def = stat ? system.stats.find((s) => s.id === stat) : undefined;
  // The stat goes in even at +0, so its chip shows which stat was rolled.
  if (def) formula += signed(d.mods[def.id] ?? 0, def.abbr);
  for (const a of check?.add ?? []) {
    const n = d.values[a.value] ?? 0;
    if (n) formula += signed(n, a.label);
  }
  const bonuses = d.resolved.bonuses.filter(
    (b) => (!b.stat || b.stat === def?.id) && (!b.moves || b.moves.includes(action.id)),
  );
  // Bonuses tied to the stat come straight after it, then the asked-for number, then the rest.
  for (const b of bonuses) if (b.stat) formula += signed(b.value, b.source);
  if ((check?.ask?.kind === "number" || check?.ask?.kind === "questions") && choice.ask)
    formula += signed(choice.ask, check.ask.label);
  const selectedBonusIds = new Set(choice.rollBonuses ?? []);
  const selectedBonuses = (check?.rollBonuses ?? []).filter((bonus) =>
    selectedBonusIds.has(bonus.id),
  );
  const bonusCosts: Cost[] = [];
  for (const bonus of selectedBonuses) {
    const value = Number(c.data[bonus.valueField] ?? 0);
    const label = bonus.nameField ? String(c.data[bonus.nameField] ?? "").trim() : "";
    if (value) formula += signed(value, label || bonus.label);
    if (bonus.cost)
      bonusCosts.push({
        resource: bonus.cost.resource,
        by: -Math.abs(bonus.cost.by),
      });
  }
  for (const b of bonuses) if (!b.stat) formula += signed(b.value, b.source);
  const spends: string[] = [];
  for (const m of system.modifiers) {
    const value = c.modifiers[m.id] ?? 0;
    if (!value) continue;
    formula += signed(value, m.label);
    if (m.until === "next-roll") spends.push(m.id);
  }
  const chosenTokens = new Set(choice.bonusTokens ?? []);
  const tokens = (c.bonusTokens ?? []).filter((token) => chosenTokens.has(token.id));
  for (const token of tokens) formula += signed(token.value, token.label);
  if (choice.extra) formula += signed(choice.extra, "Bonus");
  const context = { stat, character: c, action, campaign, mode: choice.mode };
  formula = system.checkRoll?.(formula, context) ?? formula;
  return {
    formula,
    spends,
    spendsTokens: tokens.flatMap((token) => (token.uses === "once" ? [token.id] : [])),
    resources: resourcesFor(action, variant?.costs ?? [], bonusCosts),
    rollValues,
  };
}

export interface MoveResult {
  roll?: Roll;
  /** The check's result id, as the system names them ("strong"). */
  result?: string;
  outcome: RichText;
  suggestions: MoveSuggestion[];
  /** Modifiers the roll used up, to clear on the character. */
  spent: string[];
  /** Bonus tokens the roll used up, to take from the character. */
  spentTokens: string[];
  /** The targets, with each one's roll and whether it hit, for a check against targets. */
  targets?: MoveTarget[];
  save?: SaveRequest;
  resourcesSpent?: { id: string; by: number }[];
  rollValues?: Record<string, number>;
  difficulty?: number;
  counterMessageId?: string;
}

/** What a move needs to know about the table: its targets and the campaign. */
export interface MoveContext {
  targets?: MoveTarget[];
  /** One of a target's derived values ("ac"), if it stands for a character. */
  valueAt?: (t: MoveTarget, key: string) => number | undefined;
  /** The system's campaign-wide data. */
  campaign?: Record<string, DataValue>;
}

/** The kept dice of a roll's first term: the natural roll (a d20's 20). */
function naturalOf(r: Roll): number[] {
  const first = r.terms[0];
  return first?.kind === "dice" ? first.dice.flatMap((x) => (x.kept ? [x.value] : [])) : [];
}

/** The roll mode for one target: at long range the system's mode, unless the player's choice cancels it. */
function modeFor(
  system: GameSystem,
  chosen: string | undefined,
  long: boolean | undefined,
): string | undefined {
  const lr = system.longRange;
  if (!long || !lr) return chosen;
  if (chosen === lr.cancels) return undefined;
  return lr.mode;
}

/**
 * The suggestion buttons for a move's follow-ups. Rolls are worked out with
 * `derived`; damage rolls are aimed at `aimed`.
 */
function suggestionsFor(
  system: GameSystem,
  ids: string[],
  c: CharacterView,
  derived: Derived,
  aimed: MoveTarget[] | undefined,
  counterMessageId: string | undefined,
): MoveSuggestion[] {
  return ids.flatMap((id): MoveSuggestion[] => {
    const f = system.followUps.find((x) => x.id === id);
    if (!f) return [];
    if (f.kind === "bump") return [{ id, label: f.label, bump: { field: f.field, by: f.by } }];
    if (f.kind === "resource")
      return [{ id, label: f.label, resource: { id: f.resource, by: f.by } }];
    if (f.kind === "chip")
      return [
        {
          id,
          label: f.label,
          chip: { value: f.value, label: f.chip },
          ...(f.cost ? { resource: { id: f.cost.resource, by: f.cost.by } } : {}),
        },
      ];
    if (f.kind === "counter")
      return [
        {
          id,
          label: f.label,
          count: {
            ...(f.systemCounter ? { systemCounter: f.systemCounter } : {}),
            ...(counterMessageId ? { messageId: counterMessageId } : {}),
            by: f.by,
          },
        },
      ];
    const formula = f.formula(c, derived);
    const damage =
      f.damage && aimed?.length
        ? {
            damage: f.damage,
            targets: aimed.map(({ id: targetId, name, characterId }) => ({
              id: targetId,
              name,
              ...(characterId ? { characterId } : {}),
            })),
          }
        : {};
    return [
      { id, label: `${f.label} (${formula})`, roll: { formula, comment: f.comment, ...damage } },
    ];
  });
}

/** Roll (or just read out) a move and decide what follow-ups to offer. */
export function performMove(
  system: GameSystem,
  action: ActionDef,
  c: CharacterView,
  d: Derived,
  choice: MoveChoice = {},
  die?: (sides: number) => number,
  table: MoveContext = {},
): MoveResult {
  const { targets, valueAt, campaign = {} } = table;
  const check = checkOf(action);
  if (action.variants && action.variants(c, d).length === 0)
    throw new Error("Not enough resources");
  const basePlan = planMove(system, action, c, d, choice, campaign);
  if (!canPayMove(c, basePlan)) throw new Error("Not enough resources");
  const difficulty =
    check?.difficulty && check.difficulty.kind !== "target"
      ? resolveDifficulty(check.difficulty, d, choice.difficulty)
      : undefined;
  const sharedResult = {
    ...(basePlan.resources.length > 0 ? { resourcesSpent: basePlan.resources } : {}),
    ...(Object.keys(basePlan.rollValues).length > 0 ? { rollValues: basePlan.rollValues } : {}),
    ...(difficulty === undefined ? {} : { difficulty }),
    ...(choice.counterMessageId ? { counterMessageId: choice.counterMessageId } : {}),
  };
  const rollDerived = { ...d, values: { ...d.values, ...basePlan.rollValues } };
  const offer = (ids: string[], aimed?: MoveTarget[]) =>
    suggestionsFor(system, ids, c, rollDerived, aimed, choice.counterMessageId);
  const step = saveOf(action);
  const save: SaveRequest | undefined = step && {
    action: step.action,
    name: system.actions.find((a) => a.id === step.action)?.name ?? step.action,
    difficulty: resolveDifficulty(step.difficulty, d, choice.difficulty),
    success: step.success,
    failure: step.failure,
  };
  if (!check) {
    return {
      outcome: action.text,
      suggestions: offer(action.followUps ?? [], targets),
      spent: [],
      spentTokens: [],
      ...(targets ? { targets } : {}),
      ...(save ? { save } : {}),
      ...sharedResult,
    };
  }
  // Against targets: one roll each, read against that target's value.
  const targetDifficulty = check.difficulty?.kind === "target" ? check.difficulty : undefined;
  if (targetDifficulty && targets?.length) {
    const { spends, spendsTokens } = basePlan;
    const rolled = targets.map((t): MoveTarget => {
      const plan = planMove(
        system,
        action,
        c,
        d,
        { ...choice, mode: modeFor(system, choice.mode, t.long) },
        campaign,
      );
      const r = roll(plan.formula, die);
      const natural = naturalOf(r);
      const targetValue = valueAt?.(t, targetDifficulty.value);
      const against =
        targetValue !== undefined || choice.difficulty !== undefined
          ? resolveDifficulty(targetDifficulty, d, choice.difficulty, targetValue)
          : undefined;
      const context = {
        action,
        character: c,
        ...(against === undefined ? {} : { difficulty: against }),
      };
      const result = system.result(r.total, natural, r, context);
      let hit: boolean | undefined;
      if (against !== undefined)
        hit = system.hits ? system.hits(r.total, natural, against, r, context) : r.total >= against;
      return {
        ...t,
        roll: r,
        result,
        ...(against === undefined ? {} : { against, ...(hit === undefined ? {} : { hit }) }),
      };
    });
    // Follow-ups for the best result that hit (or might have, against an unknown value).
    const landed = rolled.filter((t) => t.hit !== false);
    const best = system.results.find((res) => landed.some((t) => t.result === res.id))?.id;
    const outcome = check.outcomes[best ?? rolled[0]!.result!] ?? emptyRichText();
    return {
      targets: rolled,
      outcome,
      suggestions: best ? offer(check.followUps?.[best] ?? [], landed) : [],
      spent: spends,
      spentTokens: spendsTokens,
      ...sharedResult,
    };
  }
  const plan = planMove(
    system,
    action,
    c,
    d,
    {
      ...choice,
      mode: modeFor(
        system,
        choice.mode,
        targets?.some((t) => t.long),
      ),
    },
    campaign,
  );
  const r = roll(plan.formula, die);
  const result = system.result(r.total, naturalOf(r), r, {
    action,
    character: c,
    ...(difficulty === undefined ? {} : { difficulty }),
  });
  const followUps = [
    ...(check.followUps?.[result] ?? []),
    ...(check.followUpsFor?.(r, c, d) ?? []),
  ];
  return {
    roll: r,
    result,
    outcome: check.outcomes[result] ?? emptyRichText(),
    suggestions: offer(followUps, targets),
    spent: plan.spends,
    spentTokens: plan.spendsTokens,
    ...sharedResult,
    ...(targets ? { targets } : {}),
  };
}

/** Recompute a move card's outcome after its shared roll has been edited. */
export function readRollResult(
  system: GameSystem,
  action: ActionDef,
  character: CharacterView,
  derived: Derived,
  resultRoll: Roll,
  targets?: MoveTarget[],
  difficulty?: number,
  counterMessageId?: string,
): Partial<MoveResult> {
  const check = checkOf(action);
  if (!check) return { outcome: action.text, suggestions: [] };
  const result = system.result(resultRoll.total, naturalOf(resultRoll), resultRoll, {
    action,
    character,
    ...(difficulty === undefined ? {} : { difficulty }),
  });
  const suggestions = suggestionsFor(
    system,
    [
      ...(check.followUps?.[result] ?? []),
      ...(check.followUpsFor?.(resultRoll, character, derived) ?? []),
    ],
    character,
    derived,
    targets,
    counterMessageId,
  );
  return {
    result,
    outcome: check.outcomes[result] ?? emptyRichText(),
    suggestions,
    spent: [],
    ...(targets ? { targets } : {}),
    ...(difficulty === undefined ? {} : { difficulty }),
    ...(counterMessageId ? { counterMessageId } : {}),
  };
}

/** Whether a character has enough of the resource a suggestion spends. */
export const canPayFor = (character: CharacterView | undefined, suggestion: MoveSuggestion) =>
  !suggestion.resource ||
  suggestion.resource.by >= 0 ||
  (character?.resources[suggestion.resource.id] ?? 0) >= -suggestion.resource.by;
