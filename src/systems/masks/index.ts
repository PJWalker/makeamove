import { resolveEffects } from "../effects";
import type { GameSystem, ScoreRule } from "../types";
import { GM_REFERENCE, LIBRARY } from "./library";
import {
  ACTION_CATEGORIES,
  ADULT_MOVES,
  ALL_MOVES,
  BASIC_MOVES,
  FOLLOW_UPS,
  PERIPHERAL_MOVES,
  movesForPlaybook,
} from "./moves";
import { CONDITIONS, LABELS, PLAYBOOKS, playbookById } from "./playbooks";
import { MAX_LABEL, MAX_PC_CONDITIONS, MAX_POTENTIAL, MIN_LABEL } from "./rules";

/*
 * Masks: A New Generation (Brendan Conway, Magpie Games).
 * Teenage superheroes roll 2d6 + one of five shifting Labels (Danger, Freak,
 * Savior, Superior, Mundane), mark five emotional Conditions instead of HP,
 * share a campaign Team pool, and mark Potential on every miss.
 */

const classScoreRules: Record<string, ScoreRule> = Object.fromEntries(
  PLAYBOOKS.map((playbook) => [playbook.id, { fixed: playbook.labels, oneOf: [], remaining: [] }]),
);

const STRONG_HIT = 10;
const WEAK_HIT = 7;
const DEFAULT_VILLAIN_CONDITIONS = 3;

function masksResult(total: number): string {
  if (total >= STRONG_HIT) return "strong";
  if (total >= WEAK_HIT) return "weak";
  return "miss";
}

const conditionIds = new Set<string>(CONDITIONS.map((c) => c.id));

const masks: GameSystem = {
  id: "masks",
  name: "Masks: A New Generation",
  version: "0.1.0",
  campaignLabel: "Team",
  counters: [{ id: "team", label: "Team", start: 1 }],
  stats: LABELS.map((label) => ({
    id: label.id,
    name: label.name,
    abbr: label.abbr,
    default: 0,
    min: MIN_LABEL,
    max: MAX_LABEL,
  })),
  modifier: (score) => score,
  baseRoll: "2d6",
  results: [
    { id: "strong", label: "10+ · Full hit", tone: "good" },
    { id: "weak", label: "7–9 · Weak hit", tone: "mixed" },
    { id: "miss", label: "6− · Miss", tone: "bad" },
  ],
  result: masksResult,
  actions: ALL_MOVES,
  actionCategories: ACTION_CATEGORIES,
  followUps: FOLLOW_UPS,
  items: [],
  tags: [],
  conditions: CONDITIONS.map((c) => ({
    id: c.id,
    name: c.name,
    text: `${c.penalty}. To clear: ${c.clearAction}.`,
    colour: c.colour,
    effects: [{ type: "rollBonus", moves: c.moves, value: -2 }],
  })),
  modifiers: [
    { id: "forward", label: "Forward", until: "next-roll" },
    { id: "ongoing", label: "Ongoing", until: "removed" },
  ],
  resources: [],
  trackers: [
    { id: "potential", name: "Potential", data: "potential", max: MAX_POTENTIAL },
    { id: "doom", name: "Doom", aliases: ["Doom track"], data: "doomTrack", max: 5 },
    { id: "burn", name: "Burn", data: "burn", max: 3 },
  ],
  characterData: [
    { id: "classId", default: "", for: "pc" },
    { id: "potential", default: 0, for: "pc" },
    { id: "advances", default: 0, for: "pc" },
    { id: "lockedLabels", default: "", for: "pc" },
    { id: "momentUnlocked", default: false, for: "pc" },
    { id: "beaconDrives", default: "", for: "pc" },
    { id: "bullLove", default: "", for: "pc" },
    { id: "bullRival", default: "", for: "pc" },
    { id: "bullRoles", default: "", for: "pc" },
    { id: "doomTrack", default: 0, for: "pc" },
    { id: "nemesis", default: "", for: "pc" },
    { id: "doomTriggers", default: "", for: "pc" },
    { id: "sanctuaryFeatures", default: "", for: "pc" },
    { id: "sanctuaryDownsides", default: "", for: "pc" },
    { id: "maskLabel", default: "danger", for: "pc" },
    { id: "janusObligations", default: "", for: "pc" },
    { id: "burn", default: 0, for: "pc" },
    { id: "mentorEmbodies", default: "savior", for: "pc" },
    { id: "mentorDenies", default: "danger", for: "pc" },
    { id: "mentorResources", default: "", for: "pc" },
    { id: "maxConditions", default: 3, for: "npc" },
  ],
  sizes: [
    { id: "person", name: "Person", cells: 1 },
    { id: "large", name: "Large", cells: 2 },
    { id: "huge", name: "Huge", cells: 3 },
  ],
  scene: { unit: 5, unitName: "ft", diagonal: "euclid" },
  npcFields: [
    { id: "realName", label: "Real Name", type: "text" },
    { id: "generation", label: "Generation", type: "text", default: "Modern" },
    { id: "drive", label: "Drive", type: "text", default: "To " },
    { id: "moves", label: "Villain Moves", type: "longtext" },
    { id: "description", label: "Description", type: "longtext" },
  ],
  library: LIBRARY,
  gmReference: GM_REFERENCE,
  derive(character, sources) {
    const conditionsMarked = character.conditions.filter((id) => conditionIds.has(id)).length;
    const mods = Object.fromEntries(LABELS.map((l) => [l.id, character.scores[l.id] ?? 0]));
    const resolved = resolveEffects(
      {
        ...mods,
        conditionsMarked,
        maxPotential: MAX_POTENTIAL,
      },
      sources,
    );
    return { values: resolved.values, mods, resolved };
  },
  actionsFor(character) {
    if (character.kind === "npc") return [];
    const playbook = playbookById(character.data["classId"]);
    const playbookMoves = playbook ? movesForPlaybook(playbook.id) : [];
    const learned = new Set(character.learned);
    const extraLearned = ALL_MOVES.filter(
      (move) =>
        learned.has(move.id) &&
        move.category !== "basic" &&
        move.category !== "peripheral" &&
        !playbookMoves.some((pm) => pm.id === move.id),
    );
    const adults = ADULT_MOVES.filter((m) => learned.has(m.id));
    return [
      ...BASIC_MOVES,
      ...PERIPHERAL_MOVES,
      ...playbookMoves,
      ...extraLearned.filter((m) => m.category !== "adult"),
      ...adults,
    ];
  },
  tokenStats(character, derived) {
    const marked = derived.values["conditionsMarked"] ?? 0;
    const max =
      character.kind === "npc"
        ? Math.max(
            1,
            Math.min(
              MAX_PC_CONDITIONS,
              Number(character.data["maxConditions"] ?? DEFAULT_VILLAIN_CONDITIONS),
            ),
          )
        : MAX_PC_CONDITIONS;
    return [
      {
        id: "conditions",
        label: "Conditions",
        value: marked,
        max,
        colour: "#d94b4b",
        source: { data: "conditions" },
      },
    ];
  },
  creation: {
    classScoreRules,
    distinct: {
      field: "classId",
      note: "In Masks, each hero usually takes a different playbook.",
    },
    identity: {
      label: "Hero",
      fields: [
        { field: "realName", label: "Real Name" },
        { field: "look", label: "Look" },
        { field: "abilities", label: "Abilities" },
      ],
    },
    choices: [
      {
        id: "playbook",
        label: "Playbook",
        plural: "Playbooks",
        field: "classId",
        at: "create",
        options: PLAYBOOKS.map((playbook) => ({
          id: playbook.id,
          name: playbook.name,
          text: `${playbook.tagline} (${playbook.startingMovesNote})`,
          boost: {
            stats: LABELS.flatMap((l) => (playbook.labels[l.id] < MAX_LABEL ? [l.id] : [])),
            amounts: [[1]],
          },
        })),
      },
    ],
    scores: {},
    hints(data) {
      const playbook = playbookById(data["classId"]);
      if (!playbook) return {};
      return {
        identity: {
          look: playbook.look.join(" · "),
          abilities: `${playbook.abilitiesPrompt} ${playbook.abilities.join(", ")}.`,
        },
        scores: "Add +1 to one Label at character creation (up to +3).",
      };
    },
  },
  attribution:
    "Masks: A New Generation by Brendan Conway, published by Magpie Games (https://magpiegames.com/masks).",
};

export default masks;
