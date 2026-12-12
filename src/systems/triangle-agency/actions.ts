import { md } from "../../macros/markdown.macro" with { type: "macro" };
import { richTextFromPlain } from "../../data/richText";
import type { RichText } from "../../data/richText";
import type { ActionDef, CheckStep, FollowUpDef } from "../types";
import { mergeCombinations, mergedId } from "./playwall";
import { QUALITIES, qaResource } from "./qualities";
import { ASK_THE_AGENCY, QA, SKILL_CHECK_ACTION, SPONSORSHIP, readRoll } from "./reading";
import { RULEBOOK } from "./rulebook";
import type { AbilityRules } from "./rulebook";

/*
 * Triangle Agency's actions: a roll for each Quality, Ask the Agency, the
 * Playwall's Skill: Check!, and every Anomaly ability, including each
 * ability with what Playwall documents merge into it.
 */

/** The most Chaos a single follow-up button adds. */
const MAX_CHAOS_BUTTON = 30;
/** The most 3s a Sponsorship Die shows. */
const MAX_SPONSORSHIP = 2;

const TRISCENDENCE: RichText = md(
  "**Triscendence.** Choose one: **All Hands**, add any number of 3s to this roll; **Circle Back**, refresh any 3 QAs; **Employee of the Moment**, receive 3 Commendations.",
);

const UNL3ASH: RichText = md(
  "**UNL3ASH.** You rolled seven 3s. Perform the triggers and activate the success effects of any number of your Anomaly Abilities, in quick succession or all at once, spending the seven 3s between them however you like. The first success 3 on each Ability is free, and their On Triscendence effects activate too.",
);

/** Rich text with more after it, leaving out empty paragraphs. */
const append = (text: RichText, more: RichText | undefined): RichText => ({
  ...text,
  content: [...(text.content ?? []), ...(more?.content ?? [])].filter(
    (node) => node.type !== "paragraph" || (node.content?.length ?? 0) > 0,
  ),
});

type Outcomes = Record<"failure" | "success" | "triscendence", RichText>;

/** A roll with a Quality, offering that Quality's QA, the Sponsorship Die's 3s, and the Chaos it makes. */
const check = (outcomes: Outcomes, extra: Partial<CheckStep> = {}): CheckStep => ({
  kind: "check",
  outcomes: {
    ...outcomes,
    triscendence: append(outcomes.triscendence, TRISCENDENCE),
    unl3ash: append(outcomes.success, UNL3ASH),
  },
  followUps: { triscendence: ["employee-of-the-moment"] },
  followUpsFor: (roll) => {
    const { quality, chaos, sponsor } = readRoll(roll);
    const id = QUALITIES.find((q) => q.name === quality)?.id;
    return [
      ...(id ? [`qa-${id}-add`, `qa-${id}-remove`] : []),
      ...(sponsor > 0
        ? [`sponsorship-include-${String(sponsor)}`, `sponsorship-subtract-${String(sponsor)}`]
        : []),
      ...(chaos > 0 ? [`chaos-${String(Math.min(chaos, MAX_CHAOS_BUTTON))}`] : []),
    ];
  },
  ...extra,
});

export const qualityRolls: ActionDef[] = QUALITIES.map((quality) => ({
  id: `roll-${quality.id}`,
  name: quality.name,
  category: "quality",
  trigger: `When you act with ${quality.name}`,
  text: richTextFromPlain(quality.text),
  steps: [
    check(
      {
        success: md("You succeed. Each extra 3 is yours to spend on the situation."),
        triscendence: md("You succeed, perfectly."),
        failure: md("You fail, and Reality reacts."),
      },
      { stat: quality.id },
    ),
  ],
}));

export const askTheAgency: ActionDef = {
  id: ASK_THE_AGENCY,
  name: "Ask the Agency",
  category: "agency",
  trigger: "When you ask the Agency to adjust Reality",
  text: md(
    "Describe the chain of cause and effect that gets you what you want, then roll a fitting Quality.",
  ),
  steps: [
    check(
      {
        success: md("Your Causality Chain comes into effect."),
        triscendence: md("Your Causality Chain comes into effect."),
        failure: md(
          "Reality retaliates. Further attempts to alter Reality in this location suffer +1 Burnout.",
        ),
      },
      { ask: { kind: "stat" } },
    ),
  ],
};

export const skillCheck: ActionDef = {
  id: SKILL_CHECK_ACTION,
  name: "Skill: Check!",
  category: "agency",
  trigger: "When you need a skill or training you don't have",
  text: md(
    "Spend one QA from any Quality. Then choose a Quality relevant to the skill you want and roll a d20, adding that Quality's current QAs. QAs can't adjust the d20.",
  ),
  steps: [
    check(
      {
        success: md(
          "Your history rewrites itself: you have always been an Olympic- or PhD-level expert at this.",
        ),
        triscendence: md("You automatically succeed."),
        failure: md(
          "Choose a piece of your established biography that no longer happened. If you rolled a 7, you also lose all remaining QAs in the chosen Quality.",
        ),
      },
      { ask: { kind: "stat" } },
    ),
  ],
};

const anomalyName = (id: string) => RULEBOOK.anomalies.find((a) => a.id === id)?.name ?? id;

const abilityAction = (ability: AbilityRules): ActionDef => {
  const quality = QUALITIES.find((q) => q.id === ability.quality);
  return {
    id: ability.id,
    name: ability.name,
    category: "ability",
    trigger: ability.synopsis || `${anomalyName(ability.anomaly)} ability`,
    text: ability.text,
    steps: ability.outcomes ? [check(ability.outcomes, quality ? { stat: quality.id } : {})] : [],
    tags: [ability.anomaly],
  };
};

const rulesById = new Map(RULEBOOK.abilities.map((ability) => [ability.id, ability]));

/** One text with others appended after it. */
function appendAll(first: RichText, rest: (RichText | undefined)[]) {
  let text = first;
  for (const part of rest) text = append(text, part);
  return text;
}

/** An ability with what some Playwall documents merge into it: their text and outcomes after its own. */
function merged(ability: AbilityRules, documents: string[]): AbilityRules {
  const into = new Set(documents);
  const parts: AbilityRules[] = [];
  for (const document of RULEBOOK.playwall)
    if (into.has(document.id))
      for (const grant of document.abilities) {
        const part =
          grant.action === "merge" && grant.target === ability.id && rulesById.get(grant.ability);
        if (part) parts.push(part);
      }
  const outcomes = (key: keyof Outcomes) =>
    appendAll(
      ability.outcomes?.[key] ?? { type: "doc", content: [] },
      parts.map((part) => part.outcomes?.[key]),
    );
  return {
    ...ability,
    id: mergedId(ability.id, documents),
    text: appendAll(
      ability.text,
      parts.map((part) => part.text),
    ),
    ...(ability.outcomes || parts.some((part) => part.outcomes)
      ? {
          outcomes: {
            success: outcomes("success"),
            triscendence: outcomes("triscendence"),
            failure: outcomes("failure"),
          },
        }
      : {}),
  };
}

export const ABILITIES: ActionDef[] = [
  ...RULEBOOK.abilities.map((ability) => abilityAction(ability)),
  ...mergeCombinations().flatMap(({ ability, documents }) => {
    const rules = rulesById.get(ability);
    return rules ? [abilityAction(merged(rules, documents))] : [];
  }),
];

const sponsorship = (direction: "include" | "subtract", threes: number): FollowUpDef => ({
  id: `sponsorship-${direction}-${String(threes)}`,
  kind: "chip",
  label: `${direction === "include" ? "Include" : "Subtract"} the Sponsorship Die's ${threes > 1 ? `${String(threes)} 3s` : "3"}`,
  value: direction === "include" ? threes : -threes,
  chip: SPONSORSHIP,
});

export const FOLLOW_UPS: FollowUpDef[] = [
  ...QUALITIES.flatMap((quality): FollowUpDef[] => [
    {
      id: `qa-${quality.id}-add`,
      kind: "chip",
      label: `Spend ${quality.name} QA: +1 3`,
      value: 1,
      chip: QA,
      cost: { resource: qaResource(quality.id), by: -1 },
    },
    {
      id: `qa-${quality.id}-remove`,
      kind: "chip",
      label: `Spend ${quality.name} QA: −1 3`,
      value: -1,
      chip: QA,
      cost: { resource: qaResource(quality.id), by: -1 },
    },
  ]),
  ...Array.from({ length: MAX_SPONSORSHIP }, (_, index) => [
    sponsorship("include", index + 1),
    sponsorship("subtract", index + 1),
  ]).flat(),
  ...Array.from({ length: MAX_CHAOS_BUTTON }, (_, index): FollowUpDef => {
    const by = index + 1;
    return {
      id: `chaos-${String(by)}`,
      kind: "counter",
      label: `Add ${String(by)} Chaos`,
      by,
      systemCounter: "chaos",
    };
  }),
  {
    id: "employee-of-the-moment",
    kind: "bump",
    label: "Receive 3 Commendations",
    field: "commendations",
    by: 3,
  },
];
