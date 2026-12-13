import { plainText } from "../../data/richText";
import { resolveEffects } from "../effects";
import type { GameSystem } from "../types";
import { ABILITIES, FOLLOW_UPS, askTheAgency, qualityRolls, skillCheck } from "./actions";
import { GM_REFERENCE, library } from "./library";
import {
  SIX_SIDED_DIE,
  SKILL_CHECK,
  TEN_SIDED_DIE,
  TRACK_SIZE,
  WORK_LIFE,
  agentAbilities,
  hasOpened,
  openDocuments,
} from "./playwall";
import { MAX_QA, QUALITIES, qaResource } from "./qualities";
import { MODES, formulaFor, readRoll, summary } from "./reading";
import { RULEBOOK } from "./rulebook";

/*
 * Triangle Agency: Agents roll six d4s with one of their nine Qualities, and
 * each 3 is a success. Burnout, set by the GM for the whole campaign, takes
 * 3s away; Quality Assurances spent after the roll add or remove them.
 * Every die that isn't a 3 feeds the GM's Chaos pool. The Playwall's
 * documents (playwall.ts) grant Agents abilities and extra dice.
 */

const DEFAULT_TRIGGER_SIZE = 5;

const actionsById = new Map(ABILITIES.map((ability) => [ability.id, ability]));

const requisition = (id: string) => RULEBOOK.requisitions.find((r) => r.id === id);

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
  baseRoll: "6d4",
  checkRoll: (_formula, context) => formulaFor(context),
  rollModes: MODES.map((mode) => ({
    id: mode.id,
    label: mode.label,
    roll: mode.d10 ? "1d10" : "6d4",
    categories: ["ability"],
    available: (character) =>
      (!mode.d6 || hasOpened(character, SIX_SIDED_DIE)) &&
      (!mode.d10 || hasOpened(character, TEN_SIDED_DIE)),
  })),
  results: [
    { id: "unl3ash", label: "UNL3ASH", tone: "good" },
    { id: "triscendence", label: "Triscendence", tone: "good" },
    { id: "success", label: "Success", tone: "good" },
    { id: "failure", label: "Failure", tone: "bad" },
  ],
  result: (_total, natural, roll) => readRoll(roll, natural).result,
  rollSummary: summary,
  actions: [...qualityRolls, askTheAgency, skillCheck, ...ABILITIES],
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
    { id: "playwall", default: "", for: "pc" as const },
    ...[
      "commendations",
      "demerits",
      "careerCommendations",
      "careerDemerits",
      ...WORK_LIFE.flatMap((track) => [track.marked, track.struck]),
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
    return [
      ...qualityRolls,
      askTheAgency,
      ...agentAbilities(character).flatMap((id) => actionsById.get(id) ?? []),
      ...(hasOpened(character, SKILL_CHECK) ? [skillCheck] : []),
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
    const rules = requisition(item.id);
    const price = rules?.cost ?? 0;
    const label = `Requisition (${String(price)} Commendations)`;
    if (!character) return { label };
    if (rules?.requires && !openDocuments(character).some((d) => d.id === rules.requires))
      return { label, blocked: "Not yet available to this Agent" };
    const commendations = Number(character.data["commendations"] ?? 0);
    return commendations < price
      ? { label, blocked: "Not enough Commendations" }
      : { label, data: { commendations: commendations - price } };
  },
  attribution:
    "Triangle Agency by Haunted Table. Rules text from the Triangle Agency Foundry VTT system, used with the publisher's permission.",
};

export default triangleAgency;
