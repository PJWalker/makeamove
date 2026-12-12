import { md } from "../../macros/markdown.macro" with { type: "macro" };
import { plainText, richTextFromPlain } from "../../data/richText";
import type { RichText } from "../../data/richText";
import type { LibraryLayoutCollection, LibraryNode, ReferenceSectionDef } from "../types";
import { STANDINGS } from "./qualities";
import { RULEBOOK, startingAbilities } from "./rulebook";

/*
 * How Triangle Agency lays out its Libraries, each Anomaly holding its
 * abilities, and the GM's reference.
 */

const entity = (id: string, name: string, text: RichText): LibraryNode => ({
  entity: { id, name, text: plainText(text) },
});

export const library = (agencyMoves: string[]): LibraryLayoutCollection[] => [
  {
    id: "anomalies",
    name: "Anomalies",
    kind: "move",
    entries: RULEBOOK.anomalies.map((anomaly) => ({
      ...entity(anomaly.id, anomaly.name, anomaly.text),
      groups: [
        {
          id: `${anomaly.id}-starting`,
          name: "Starting abilities",
          entries: startingAbilities(anomaly.id).map((move) => ({ move })),
        },
        {
          id: `${anomaly.id}-playwall`,
          name: "Playwall abilities",
          entries: RULEBOOK.abilities.flatMap((a) =>
            a.anomaly === anomaly.id && a.reference ? [{ move: a.id, note: a.reference }] : [],
          ),
        },
      ],
    })),
  },
  {
    id: "agency",
    name: "Agency moves",
    kind: "move",
    entries: agencyMoves.map((move) => ({ move })),
  },
  {
    id: "requisitions",
    name: "Requisitions",
    kind: "item",
    entries: RULEBOOK.requisitions.map((r) => ({
      item: r.id,
      note: `${String(r.cost)} Commendations`,
    })),
  },
  {
    id: "realities",
    name: "Realities",
    kind: "option",
    entries: RULEBOOK.realities.map((r) => entity(r.id, r.name, r.text)),
  },
  {
    id: "competencies",
    name: "Competencies",
    kind: "option",
    entries: RULEBOOK.competencies.map((c) => entity(c.id, c.name, c.text)),
  },
  {
    id: "connection-benefits",
    name: "Connection Benefits",
    kind: "option",
    entries: RULEBOOK.connectionBenefits.map((b) => entity(b.id, b.name, b.text)),
  },
];

export const GM_REFERENCE: ReferenceSectionDef[] = [
  {
    id: "rolling",
    title: "Rolling",
    text: md(
      "Roll six d4s with a Quality. Each **3** is a success; none is a failure. Exactly three 3s is **Triscendence**. Each Burnout removes a 3. Every die that isn't a 3, plus the Burnout, adds to the Chaos pool, except on Triscendence. After rolling, an Agent may spend a QA from the Quality to add or remove a 3.",
    ),
  },
  {
    id: "chaos-effects",
    title: "Chaos Effects",
    text: {
      type: "doc",
      content: RULEBOOK.chaosEffects.flatMap((effect) => [
        {
          type: "heading",
          attrs: { level: 3 },
          content: [
            {
              type: "text",
              text: `${effect.name} (${String(effect.cost)} Chaos)`,
            },
          ],
        },
        ...(effect.text.content ?? []),
      ]),
    },
  },
  {
    id: "standing",
    title: "Standing",
    text: richTextFromPlain(
      STANDINGS.map((name, demerits) => `${String(demerits)}: ${name}`).join("\n"),
    ),
  },
  ...RULEBOOK.gmReference,
];
