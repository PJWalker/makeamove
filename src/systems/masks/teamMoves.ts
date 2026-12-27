import { richTextFromPlain } from "../../data/richText";
import { textMove } from "./moveBuilders";
import type { MasksMove } from "./moveBuilders";
import { PLAYBOOKS } from "./playbooks";

/* Each playbook's two team moves, made from its text. */

type Moment = "celebration" | "vulnerability";

const MOMENTS: readonly { id: Moment; name: string; trigger: string }[] = [
  {
    id: "celebration",
    name: "Share a Triumphant Celebration",
    trigger: "When you share a triumphant celebration with someone",
  },
  {
    id: "vulnerability",
    name: "Share a Vulnerability or Weakness",
    trigger: "When you share a vulnerability or weakness with someone",
  },
];

/** The buttons each one offers, by playbook. */
const FOLLOW_UPS: Record<string, Partial<Record<Moment, string[]>>> = {
  beacon: { celebration: ["add-team"], vulnerability: ["mark-potential"] },
  bull: { celebration: ["mark-potential"] },
  delinquent: { celebration: ["add-team"], vulnerability: ["mark-potential", "add-team"] },
  doomed: { celebration: ["spend-team"], vulnerability: ["mark-potential", "mark-doom"] },
  janus: { celebration: ["mark-potential"] },
  legacy: { celebration: ["mark-potential"] },
  nova: { celebration: ["mark-potential"] },
  outsider: { vulnerability: ["mark-potential"] },
  protege: { celebration: ["mark-potential"], vulnerability: ["add-team"] },
  transformed: { celebration: ["mark-potential"], vulnerability: ["mark-potential"] },
};

const TEAM_MOVES: MasksMove[] = PLAYBOOKS.flatMap((playbook) =>
  MOMENTS.map(({ id, name, trigger }) => {
    const followUps = FOLLOW_UPS[playbook.id]?.[id];
    return textMove({
      id: `${playbook.id}-${id}`,
      name,
      category: "team",
      playbookId: playbook.id,
      trigger,
      text: richTextFromPlain(playbook.teamMoves[id]),
      ...(followUps ? { followUps } : {}),
    });
  }),
);

export default TEAM_MOVES;
