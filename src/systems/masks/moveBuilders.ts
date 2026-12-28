import type { JSONContent } from "@tiptap/core";
import { md } from "../../macros/markdown.macro" with { type: "macro" };
import type { RichText } from "../../data/richText";
import type { ActionDef, CheckStep } from "../types";
import type { LabelId } from "./playbooks";
import { LABELS } from "./playbooks";

export type MoveCategory = "adult" | "basic" | "peripheral" | "playbook" | "team";

export type Band = "miss" | "strong" | "weak";

export interface MasksMove extends ActionDef {
  playbookId?: string;
}

interface MoveSpec {
  id: string;
  name: string;
  category: MoveCategory;
  playbookId?: string;
  trigger: string;
  tags?: string[];
}

/** A list to choose from, such as questions to ask. */
export interface Choices {
  title: string;
  list: RichText;
  /** The result it's offered on: either hit, unless it says otherwise. */
  on?: Band | "all";
}

/**
 * A rolled move, in parts: its text and what each result says are both put
 * together from these, so a list reads the same in either.
 */
export interface RollMoveSpec extends MoveSpec {
  /** What to roll, when it isn't just a Label. */
  roll?: string;
  stat?: LabelId | "choose";
  add?: { value: string; label: string }[];
  /** Anything to do before rolling. */
  before?: RichText;
  /** What any hit does; `strong` and `weak` add to it. */
  hit?: RichText;
  strong?: RichText;
  weak?: RichText;
  miss?: RichText;
  choices?: Choices[];
  followUps?: Partial<Record<Band, string[]>>;
}

const bold = (text: string): JSONContent => ({ type: "text", text, marks: [{ type: "bold" }] });
const boldLine = (text: string): JSONContent => ({ type: "paragraph", content: [bold(text)] });
const blocksOf = (text: RichText | undefined): JSONContent[] => text?.content ?? [];
const document = (...blocks: JSONContent[]): RichText => ({ type: "doc", content: blocks });

/** "**7–9:** mark a condition", with any list in it below. */
function resultItem(label: string, text: RichText): JSONContent {
  const [first, ...rest] = blocksOf(text);
  const opening =
    first?.type === "paragraph"
      ? [
          {
            ...first,
            content: [bold(label), { type: "text", text: " " }, ...(first.content ?? [])],
          },
        ]
      : [boldLine(label), ...(first ? [first] : [])];
  return { type: "listItem", content: [...opening, ...rest] };
}

const choiceBlocks = ({ title, list }: Choices): JSONContent[] => [
  boldLine(title),
  ...blocksOf(list),
];

const rollName = ({ roll, stat }: RollMoveSpec) =>
  roll ?? `Roll + ${LABELS.find((label) => label.id === stat)?.name ?? "a Label"}.`;

/** When it's made, what to roll, what each result does, then the lists to choose from. */
function rollText(spec: RollMoveSpec): RichText {
  const results: [string, RichText | undefined][] = [
    ["On a hit:", spec.hit],
    ["10+:", spec.strong],
    ["7–9:", spec.weak],
    ["Miss:", spec.miss],
  ];
  return document(
    boldLine(spec.trigger),
    ...blocksOf(spec.before),
    { type: "paragraph", content: [{ type: "text", text: rollName(spec) }] },
    {
      type: "bulletList",
      content: results.flatMap(([label, text]) => (text ? [resultItem(label, text)] : [])),
    },
    ...(spec.choices ?? []).flatMap((choices) => choiceBlocks(choices)),
  );
}

const offeredOn = ({ on }: Choices, band: Band) =>
  on === undefined ? band !== "miss" : on === "all" || on === band;

/** What a result says in the chat, with the lists it chooses from. */
const outcomeText = (spec: RollMoveSpec, band: Band): RichText =>
  document(
    ...(band === "miss" ? [] : blocksOf(spec.hit)),
    ...blocksOf(spec[band] ?? (band === "miss" ? md("The GM makes a move.") : undefined)),
    ...(spec.choices ?? []).flatMap((choices) =>
      offeredOn(choices, band) ? choiceBlocks(choices) : [],
    ),
  );

const base = (spec: MoveSpec) => ({
  id: spec.id,
  name: spec.name,
  category: spec.category,
  ...(spec.playbookId ? { playbookId: spec.playbookId } : {}),
  trigger: spec.trigger,
  ...(spec.tags ? { tags: spec.tags } : {}),
});

export function rollMove(spec: RollMoveSpec): MasksMove {
  const step: CheckStep = {
    kind: "check",
    ...(spec.stat && spec.stat !== "choose" ? { stat: spec.stat } : {}),
    ...(spec.stat === "choose" ? { ask: { kind: "stat" } } : {}),
    ...(spec.add ? { add: spec.add } : {}),
    outcomes: {
      strong: outcomeText(spec, "strong"),
      weak: outcomeText(spec, "weak"),
      miss: outcomeText(spec, "miss"),
    },
    followUps: {
      ...(spec.followUps?.strong ? { strong: spec.followUps.strong } : {}),
      ...(spec.followUps?.weak ? { weak: spec.followUps.weak } : {}),
      miss: ["mark-potential", ...(spec.followUps?.miss ?? [])],
    },
  };
  return { ...base(spec), text: rollText(spec), steps: [step] };
}

export interface TextMoveSpec extends MoveSpec {
  /** What it does, unless its trigger says it all. */
  text?: RichText;
  followUps?: string[];
}

export function textMove(spec: TextMoveSpec): MasksMove {
  return {
    ...base(spec),
    text: document(boldLine(spec.trigger), ...blocksOf(spec.text)),
    steps: [],
    ...(spec.followUps ? { followUps: spec.followUps } : {}),
  };
}
