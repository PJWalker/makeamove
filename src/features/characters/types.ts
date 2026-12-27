import type { TokenStyle } from "../../scene/types";
import type { Effect, EffectActive } from "../../systems/effectTypes";
import type { DataValue } from "../../data/types";

export type CharacterKind = "npc" | "pc";
export type Naming = "adjective" | "list" | "number";

export interface TemplateSettings {
  naming: Naming;
  names: string[];
}

export interface ItemInstance {
  id: string;
  defId?: string;
  name: string;
  description: string;
  weight: number;
  tags: string[];
  uses?: number;
  usesLeft?: number;
  resetUsesAtCamp?: boolean;
  artifactProgress?: number;
  artifactUnlocked?: string[];
  broken?: boolean;
  equippable?: boolean;
  equipped: boolean;
  icon?: string;
  effects: Effect[];
  active: EffectActive;
  order: string;
}

/** A labelled bonus the GM hands to a character, who adds it to the rolls it's relevant to. */
export interface BonusToken {
  id: string;
  /** What it's for: "Reading the room". */
  label: string;
  value: number;
  /** Used up by the first roll it's added to, or kept until it's taken away. */
  uses: "many" | "once";
}

export interface CharacterView {
  id: string;
  kind: CharacterKind;
  folder?: string | undefined;
  name: string;
  owner: string;
  scores: Record<string, number>;
  data: Record<string, DataValue>;
  resources: Record<string, number>;
  conditions: string[];
  lockedConditions?: string[];
  durations: Record<string, Duration>;
  concentration?: string | undefined;
  modifiers: Record<string, number>;
  fields: Record<string, number | string>;
  inventory: ItemInstance[];
  tokenStyle?: TokenStyle | undefined;
  tokenColour?: string | undefined;
  template?: TemplateSettings | undefined;
  base?: string | undefined;
  learned: string[];
  bonusTokens?: BonusToken[];
}

export interface Duration {
  rounds: number;
  tick: "end" | "start";
  of: string;
}
