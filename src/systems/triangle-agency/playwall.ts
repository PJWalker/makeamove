import type { CharacterView } from "../../features/characters/types";
import { joinCommas, splitCommas } from "../../lib/commaList";
import type { BoxTrack } from "./boxTrack";
import { RULEBOOK, startingAbilities } from "./rulebook";
import type { PlaywallDocument } from "./rulebook";

/*
 * The Playwall: secret documents an Agent opens by turning to their codes.
 * Marking a Work/Life track's milestone box opens one, as does filling a
 * Peer Review answer's track; anything else ("proceed to J2") the Agent
 * enters by hand. Which documents are open is worked out from those, so
 * unmarking a box closes its document again. Open documents grant
 * abilities, dice and Requisitions.
 */

export const TRACK_SIZE = 30;
/** Boxes on each Peer Review answer's track. */
export const ANSWER_SIZE = 3;

export interface WorkLifeTrack {
  aspect: string;
  label: string;
  /** The character fields holding its marked and struck boxes. */
  marked: string;
  struck: string;
  /** The code each milestone box opens, by box. */
  milestones: Record<number, string>;
}

export const WORK_LIFE: WorkLifeTrack[] = [
  {
    aspect: "anomaly",
    label: "Anomaly",
    marked: "anomalyTrack",
    struck: "anomalyStruck",
    milestones: {
      1: "H4",
      2: "H3",
      5: "U2",
      7: "X2",
      11: "N1",
      13: "Q2",
      17: "L10",
      19: "G8",
      23: "A7",
    },
  },
  {
    aspect: "reality",
    label: "Reality",
    marked: "realityTrack",
    struck: "realityStruck",
    milestones: {
      1: "C4",
      4: "L11",
      8: "E2",
      10: "O4",
      14: "T6",
      16: "V2",
      20: "X3",
      22: "H5",
      26: "E3",
    },
  },
  {
    aspect: "competency",
    label: "Competency",
    marked: "competencyTrack",
    struck: "competencyStruck",
    milestones: {
      3: "A3",
      6: "D4",
      9: "G3",
      12: "J3",
      15: "N3",
      18: "Q3",
      21: "T3",
      24: "W8",
      27: "Y2",
    },
  },
];

/** The documents that give Agents their extra dice. */
export const SIX_SIDED_DIE = "U2";
export const TEN_SIDED_DIE = "N1";
export const SPONSORSHIP_DIE = "G3";
export const SKILL_CHECK = "T3";

/** The field listing the documents an Agent has turned to by hand. */
export const ENTERED = "playwall";

export const reviewField = (ability: string, answer: number) =>
  `review-${ability}-${String(answer)}`;
export const practicedField = (ability: string) => `practiced-${ability}`;
/** The field holding the marks on a document's own track. */
export const documentTrackField = (document: string) => `track-${document}`;

const documentsById = new Map(RULEBOOK.playwall.map((document) => [document.id, document]));
export const documentById = (id: string) => documentsById.get(id);

/** Every document with this code: almost always one. */
export const documentsWithCode = (code: string) =>
  RULEBOOK.playwall.filter((document) => document.code === code.trim().toUpperCase());

/** The document a code opens from one of the Aspects: that Aspect's own, else the only one with the code. */
function documentFor(code: string, aspect: string): PlaywallDocument | undefined {
  const matches = documentsWithCode(code);
  return (
    matches.find((document) => document.aspect === aspect) ??
    (matches.length === 1 ? matches[0] : undefined)
  );
}

const count = (c: CharacterView, field: string) => {
  const value = Number(c.data[field] ?? 0);
  return Number.isInteger(value) && value > 0 ? value : 0;
};

/** A Work/Life track's boxes, made to fit even if its stored numbers don't. */
export function workLifeOf(c: CharacterView, track: WorkLifeTrack): BoxTrack {
  const marked = Math.min(count(c, track.marked), TRACK_SIZE);
  return {
    marked,
    struck: Math.min(count(c, track.struck), TRACK_SIZE - marked),
  };
}

/** A Peer Review answer's marked boxes. */
export const reviewOf = (c: CharacterView, ability: string, answer: number) =>
  Math.min(count(c, reviewField(ability, answer)), ANSWER_SIZE);

/** The documents an Agent turned to by hand, by id. */
export const enteredDocuments = (c: CharacterView) =>
  splitCommas(String(c.data[ENTERED] ?? "")).filter((id) => documentsById.has(id));

/** The entered list with a document added or taken out. */
export function withEntered(c: CharacterView, id: string, entered: boolean) {
  const rest = enteredDocuments(c).filter((other) => other !== id);
  return joinCommas(entered ? [...rest, id] : rest);
}

/** Every document an Agent has open, in Playwall order. */
export function openDocuments(c: CharacterView): PlaywallDocument[] {
  const open = new Set(enteredDocuments(c));
  for (const track of WORK_LIFE) {
    const { marked } = workLifeOf(c, track);
    for (const [box, code] of Object.entries(track.milestones))
      if (Number(box) <= marked) {
        const document = documentFor(code, track.aspect);
        if (document) open.add(document.id);
      }
  }
  for (const ability of RULEBOOK.abilities)
    for (const [index, answer] of (ability.practice?.answers ?? []).entries()) {
      const document = documentFor(answer.unlocks, "anomaly");
      if (document && reviewOf(c, ability.id, index) >= ANSWER_SIZE) open.add(document.id);
    }
  return RULEBOOK.playwall.filter((document) => open.has(document.id));
}

/** Whether an Agent has opened the document with this code. */
export const hasOpened = (c: CharacterView, code: string) =>
  openDocuments(c).some((document) => document.code === code);

/** The documents that merge into each ability, by the ability's id. */
const MERGES = new Map<string, string[]>();
for (const document of RULEBOOK.playwall)
  for (const grant of document.abilities)
    if (grant.action === "merge" && grant.target)
      MERGES.set(grant.target, [...(MERGES.get(grant.target) ?? []), document.id]);

/** The id of an ability with these documents merged into it. */
export const mergedId = (ability: string, documents: readonly string[]) =>
  `${ability}-with-${documents.toSorted().join("-").toLowerCase()}`;

/** Every ability something merges into, with each combination of the documents that can. */
export function mergeCombinations(): {
  ability: string;
  documents: string[];
}[] {
  return [...MERGES].flatMap(([ability, documents]) => {
    let sets: string[][] = [[]];
    for (const document of documents) sets = [...sets, ...sets.map((set) => [...set, document])];
    return sets.flatMap((set) => (set.length > 0 ? [{ ability, documents: set }] : []));
  });
}

/**
 * An Agent's abilities, by action id: their Anomaly's starting three and
 * those their open documents grant, less those replaced, each with what's
 * been merged into it.
 */
export function agentAbilities(c: CharacterView): string[] {
  const documents = openDocuments(c);
  const grants = documents.flatMap((document) =>
    document.abilities.map((grant) => ({ ...grant, document: document.id })),
  );
  const replaced = new Set(
    grants.flatMap((g) => (g.action === "replace" && g.target ? [g.target] : [])),
  );
  const merged = new Set(grants.flatMap((g) => (g.action === "merge" ? [g.ability] : [])));
  const abilities = [
    ...new Set([
      ...startingAbilities(String(c.data["anomaly"] ?? "")),
      ...grants.flatMap((g) => (merged.has(g.ability) ? [] : [g.ability])),
    ]),
  ].filter((id) => !replaced.has(id));
  return abilities.map((id) => {
    const into = grants.flatMap((g) =>
      g.action === "merge" && g.target === id ? [g.document] : [],
    );
    return into.length > 0 ? mergedId(id, into) : id;
  });
}
