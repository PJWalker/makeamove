import type { RichText } from "../../data/richText";
import type { ReferenceSectionDef } from "../types";
import rulebook from "./rulebook.json";

/*
 * Triangle Agency's rules text, generated from the Foundry VTT system's
 * compendiums by `npm run generate:rules` (scripts/rules/triangleAgency.ts).
 */

export interface AbilityRules {
  id: string;
  name: string;
  /** The Anomaly it belongs to, by id. */
  anomaly: string;
  quality: string;
  /** Where it sits on the Playwall; empty for an Anomaly's three starting abilities. */
  reference: string;
  synopsis: string;
  text: RichText;
  /** By result id; missing for abilities that don't roll. */
  outcomes?: Record<"failure" | "success" | "triscendence", RichText>;
}

interface Named {
  id: string;
  name: string;
  text: RichText;
}

export interface RealityRules extends Named {
  burnoutRelease: { name: string; text: string };
  trigger: { name: string; text: string; track: string; size: number };
  /** The three Relationship questions. */
  questions: string[];
}

export interface CompetencyRules extends Named {
  primeDirective: { name: string; text: string };
  behaviours: string[];
  /** The Initial Requisition, by id. */
  requisition: string;
}

export interface RequisitionRules extends Named {
  /** In Commendations. */
  cost: number;
  uses: number;
  unlimited: boolean;
}

interface Rulebook {
  anomalies: Named[];
  abilities: AbilityRules[];
  realities: RealityRules[];
  competencies: CompetencyRules[];
  requisitions: RequisitionRules[];
  chaosEffects: (Named & { cost: number })[];
  connectionBenefits: Named[];
  gmReference: ReferenceSectionDef[];
}

export const RULEBOOK: Rulebook = rulebook;

/** An Anomaly's three starting abilities, which sit nowhere on the Playwall. */
export const startingAbilities = (anomaly: string) =>
  RULEBOOK.abilities.flatMap((a) => (a.anomaly === anomaly && !a.reference ? [a.id] : []));
