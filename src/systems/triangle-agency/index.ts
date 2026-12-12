import { md } from "../../macros/markdown.macro" with { type: "macro" };
import { plainText, richTextFromPlain } from "../../data/richText";
import type { RichText } from "../../data/richText";
import type { Roll } from "../../features/dice/notation";
import { resolveEffects } from "../effects";
import type { ActionDef, CheckStep, FollowUpDef, GameSystem } from "../types";
import { chaosOf, countThrees, effectiveThrees, resultOf } from "./dice";
import { GM_REFERENCE, library } from "./library";
import { MAX_QA, QUALITIES, qaResource } from "./qualities";
import { RULEBOOK, startingAbilities } from "./rulebook";
import type { AbilityRules } from "./rulebook";

/*
 * Triangle Agency: Agents roll six d4s with one of their nine Qualities, and
 * each 3 is a success. Burnout, set by the GM for the whole campaign, takes
 * 3s away; Quality Assurances spent after the roll add or remove them.
 * Every die that isn't a 3 feeds the GM's Chaos pool.
 */

const DICE = "6d4";
const BURNOUT = "Burnout";
const QA = "QA";
const TRACK_SIZE = 30;
const DEFAULT_TRIGGER_SIZE = 5;
/** The most Chaos a single follow-up button adds. */
const MAX_CHAOS_BUTTON = 30;

/** The sum of a roll's numbers with this label: its Burnout, or the QA spent on it. */
const chips = (roll: Roll | undefined, label: string) => {
  let sum = 0;
  for (const term of roll?.terms ?? [])
    if (term.kind === "flat" && term.label === label) sum += term.sign * term.value;
  return sum;
};

/** What a roll comes to: the Quality it was made with, how many 3s count, its result and its Chaos. */
function readRoll(roll: Roll | undefined, natural: number[] = []) {
  const first = roll?.terms[0];
  const values =
    first?.kind === "dice"
      ? first.dice.flatMap((die) => (die.disabled ? [] : [die.value]))
      : natural;
  const burnout = Math.max(0, chips(roll, BURNOUT));
  const rolled = countThrees(values);
  const threes = effectiveThrees(rolled, burnout, chips(roll, QA));
  const result = resultOf(threes);
  return {
    quality: first?.kind === "dice" ? first.label : undefined,
    threes,
    result,
    chaos: chaosOf(values.length - rolled, burnout, result === "triscendence"),
  };
}

const TRISCENDENCE: RichText = md(
  "**Triscendence.** Choose one: **All Hands**, add any number of 3s to this roll; **Circle Back**, refresh any 3 QAs; **Employee of the Moment**, receive 3 Commendations.",
);

const append = (text: RichText, more: RichText): RichText => ({
  ...text,
  content: [...(text.content ?? []), ...(more.content ?? [])],
});

type Outcomes = Record<"failure" | "success" | "triscendence", RichText>;

/** A roll of six d4s with a Quality, offering that Quality's QA and the Chaos it makes. */
const check = (outcomes: Outcomes, extra: Partial<CheckStep> = {}): CheckStep => ({
  kind: "check",
  outcomes: {
    ...outcomes,
    triscendence: append(outcomes.triscendence, TRISCENDENCE),
  },
  followUps: { triscendence: ["employee-of-the-moment"] },
  followUpsFor: (roll) => {
    const { quality, chaos } = readRoll(roll);
    const id = QUALITIES.find((q) => q.name === quality)?.id;
    return [
      ...(id ? [`qa-${id}-add`, `qa-${id}-remove`] : []),
      ...(chaos > 0 ? [`chaos-${String(Math.min(chaos, MAX_CHAOS_BUTTON))}`] : []),
    ];
  },
  ...extra,
});

const qualityRolls: ActionDef[] = QUALITIES.map((quality) => ({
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

const askTheAgency: ActionDef = {
  id: "ask-the-agency",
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

const ABILITIES = RULEBOOK.abilities.map((ability) => abilityAction(ability));

const FOLLOW_UPS: FollowUpDef[] = [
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

const cost = (requisition: string) =>
  RULEBOOK.requisitions.find((r) => r.id === requisition)?.cost ?? 0;

const triangleAgency: GameSystem = {
  id: "triangle-agency",
  name: "Triangle Agency",
  version: "0.1.0",
  campaignLabel: "Branch",
  campaignFields: [
    {
      id: "burnout",
      label: "Burnout",
      type: "number",
      default: 0,
      min: 0,
      max: 6,
    },
    {
      id: "looseEnds",
      label: "Loose Ends",
      type: "number",
      default: 0,
      min: 0,
      max: 99,
    },
  ],
  counters: [{ id: "chaos", label: "Chaos", start: 0 }],
  statsAddToRolls: false,
  stats: QUALITIES.map((q) => ({
    id: q.id,
    name: q.name,
    abbr: q.name,
    default: 0,
    min: 0,
    max: MAX_QA,
  })),
  modifier: () => 0,
  baseRoll: DICE,
  checkRoll(_formula, { stat, campaign }) {
    const quality = QUALITIES.find((q) => q.id === stat)?.name ?? "Roll";
    const burnout = Math.max(0, Math.floor(Number(campaign["burnout"] ?? 0)));
    return `${DICE}[${quality}]${burnout ? `+${String(burnout)}[${BURNOUT}]` : ""}`;
  },
  results: [
    { id: "triscendence", label: "Triscendence", tone: "good" },
    { id: "success", label: "Success", tone: "good" },
    { id: "failure", label: "Failure", tone: "bad" },
  ],
  result: (_total, natural, roll) => readRoll(roll, natural).result,
  rollSummary(roll) {
    const { threes, chaos } = readRoll(roll);
    return `${String(threes)} × 3 · ${String(chaos)} Chaos`;
  },
  actions: [...qualityRolls, askTheAgency, ...ABILITIES],
  actionCategories: [
    { id: "quality", label: "Qualities" },
    { id: "agency", label: "The Agency" },
    { id: "ability", label: "Anomaly abilities" },
  ],
  followUps: FOLLOW_UPS,
  items: RULEBOOK.requisitions.map((r) => ({
    id: r.id,
    name: r.name,
    description: plainText(r.text),
    weight: 0,
    ...(r.uses > 1 ? { uses: r.uses } : {}),
    tags: [],
  })),
  tags: [],
  conditions: [],
  modifiers: [],
  resources: QUALITIES.map((q) => ({
    id: qaResource(q.id),
    name: `${q.name} QA`,
    max: q.id,
  })),
  characterData: [
    ...["anomaly", "reality", "competency", "startingRequisition"].map((id) => ({
      id,
      default: "",
      for: "pc" as const,
    })),
    ...[
      "commendations",
      "demerits",
      "careerCommendations",
      "careerDemerits",
      "anomalyTrack",
      "realityTrack",
      "competencyTrack",
      "realityTrigger",
    ].map((id) => ({ id, default: 0, for: "pc" as const })),
  ],
  relationshipDepth: { label: "Connection", max: 9 },
  sizes: [
    { id: "person", name: "Person", cells: 1 },
    { id: "large", name: "Large", cells: 2 },
    { id: "huge", name: "Huge", cells: 3 },
  ],
  scene: { unit: 1, unitName: "m", diagonal: "euclid" },
  npcFields: [
    { id: "kind", label: "Kind", type: "text", default: "Anomaly" },
    { id: "threat", label: "Threat", type: "number", default: 0 },
    { id: "stability", label: "Stability", type: "number", default: 1 },
    { id: "focus", label: "Focus", type: "text" },
    { id: "impulse", label: "Impulse", type: "text" },
    { id: "domain", label: "Domain", type: "text" },
    { id: "abilities", label: "Abilities", type: "longtext" },
    { id: "chaosEffects", label: "Chaos Effects", type: "longtext" },
  ],
  library: library([...qualityRolls, askTheAgency].map((action) => action.id)),
  gmReference: GM_REFERENCE,
  derive(character, sources) {
    const reality = RULEBOOK.realities.find((r) => r.id === character.data["reality"]);
    const resolved = resolveEffects(
      {
        ...Object.fromEntries(QUALITIES.map((q) => [q.id, character.scores[q.id] ?? 0])),
        maxTrack: TRACK_SIZE,
        maxTrigger: reality?.trigger.size ?? DEFAULT_TRIGGER_SIZE,
      },
      sources,
    );
    return { mods: {}, resolved, values: resolved.values };
  },
  actionsFor(character) {
    if (character.kind === "npc") return [];
    const starting = new Set(startingAbilities(String(character.data["anomaly"] ?? "")));
    return [
      ...qualityRolls,
      askTheAgency,
      ...ABILITIES.filter((ability) => starting.has(ability.id)),
    ];
  },
  tokenStats: () => [],
  creation: {
    startingItemsField: "startingRequisition",
    choices: [
      {
        id: "anomaly",
        label: "Anomaly",
        plural: "Anomalies",
        field: "anomaly",
        at: "create",
        options: RULEBOOK.anomalies.map((a) => ({
          id: a.id,
          name: a.name,
          text: plainText(a.text),
        })),
      },
      {
        id: "reality",
        label: "Reality",
        plural: "Realities",
        field: "reality",
        at: "create",
        options: RULEBOOK.realities.map((r) => ({
          id: r.id,
          name: r.name,
          text: plainText(r.text),
        })),
      },
      {
        id: "competency",
        label: "Competency",
        plural: "Competencies",
        field: "competency",
        at: "create",
        options: RULEBOOK.competencies.map((c) => ({
          id: c.id,
          name: c.name,
          text: plainText(c.text),
          grants: { startingRequisition: c.requisition },
        })),
      },
    ],
    scores: {},
  },
  acquireItem(item, character) {
    const price = cost(item.id);
    const label = `Requisition (${String(price)} Commendations)`;
    if (!character) return { label };
    const commendations = Number(character.data["commendations"] ?? 0);
    return commendations < price
      ? { label, blocked: "Not enough Commendations" }
      : { label, data: { commendations: commendations - price } };
  },
  attribution:
    "Triangle Agency by Haunted Table. Rules text from the Triangle Agency Foundry VTT system, used with the publisher's permission.",
};

export default triangleAgency;
