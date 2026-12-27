import type { RichText } from "../../data/richText";
import type { ActionDef, CheckStep } from "../types";
import type { LabelId } from "./playbooks";

export type MoveCategory = "adult" | "basic" | "peripheral" | "playbook" | "team";

export type Band = "miss" | "strong" | "weak";

export interface MasksMove extends ActionDef {
  playbookId?: string;
}

export interface RollMoveSpec {
  id: string;
  name: string;
  category: MoveCategory;
  playbookId?: string;
  trigger: string;
  text: RichText;
  stat?: LabelId | "choose";
  add?: { value: string; label: string }[];
  outcomes: Record<Band, RichText>;
  followUps?: Partial<Record<Band, string[]>>;
  tags?: string[];
}

export function rollMove(spec: RollMoveSpec): MasksMove {
  const missFollowUps = ["mark-potential", ...(spec.followUps?.miss ?? [])];
  const step: CheckStep = {
    kind: "check",
    ...(spec.stat && spec.stat !== "choose" ? { stat: spec.stat } : {}),
    ...(spec.stat === "choose" ? { ask: { kind: "stat" } } : {}),
    ...(spec.add ? { add: spec.add } : {}),
    outcomes: spec.outcomes,
    followUps: {
      ...(spec.followUps?.strong ? { strong: spec.followUps.strong } : {}),
      ...(spec.followUps?.weak ? { weak: spec.followUps.weak } : {}),
      miss: missFollowUps,
    },
  };
  return {
    id: spec.id,
    name: spec.name,
    category: spec.category,
    ...(spec.playbookId ? { playbookId: spec.playbookId } : {}),
    trigger: spec.trigger,
    text: spec.text,
    steps: [step],
    ...(spec.tags ? { tags: spec.tags } : {}),
  };
}

export interface TextMoveSpec {
  id: string;
  name: string;
  category: MoveCategory;
  playbookId?: string;
  trigger: string;
  text: RichText;
  followUps?: string[];
  tags?: string[];
}

export function textMove(spec: TextMoveSpec): MasksMove {
  return {
    id: spec.id,
    name: spec.name,
    category: spec.category,
    ...(spec.playbookId ? { playbookId: spec.playbookId } : {}),
    trigger: spec.trigger,
    text: spec.text,
    steps: [],
    ...(spec.followUps ? { followUps: spec.followUps } : {}),
    ...(spec.tags ? { tags: spec.tags } : {}),
  };
}
