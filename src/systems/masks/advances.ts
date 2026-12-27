import slug from "../../lib/slug";
import type { PlaybookDef } from "./playbookOptions";

/** An advance as a checklist shows it: one that can be taken twice is listed twice. */
export interface AdvanceItem {
  id: string;
  label: string;
}

/** "Take another move from your playbook (2)" is its own tick, but reads without the number. */
export const advanceItems = (list: readonly string[]): AdvanceItem[] =>
  list.map((text) => ({ id: slug(text), label: text.replace(/ \(\d\)$/, "") }));

export const majorAdvanceIds = (playbook: PlaybookDef) =>
  new Set(advanceItems(playbook.majorAdvancements).map((item) => item.id));
