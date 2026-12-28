import type { RichText } from "../../data/richText";
import { md } from "../../macros/markdown.macro" with { type: "macro" };
import { textMove } from "./moveBuilders";
import type { MasksMove } from "./moveBuilders";

/* Each playbook's two team moves. */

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

/** What each does, by playbook, and the buttons it offers. */
const TEAM_MOVE_TEXT: Record<string, Record<Moment, { text: RichText; followUps?: string[] }>> = {
  beacon: {
    celebration: {
      text: md(`Tell them how they’re awesome, and add a Team to the pool.

If they tell you how you’re awesome in return, add another Team to the pool.`),
      followUps: ["add-team"],
    },
    vulnerability: {
      text: md(`Ask them to confirm or deny that you should be here.

- **If they confirm it:** mark potential and give them Influence over you.
- **If they deny it:** mark Angry and shift one Label up and one Label down, your choice.`),
      followUps: ["mark-potential"],
    },
  },
  bull: {
    celebration: {
      text: md(`- **If they’re not your love or rival:** make them one immediately to mark potential.
- **If they already are:** take Influence over them and mark potential.`),
      followUps: ["mark-potential"],
    },
    vulnerability: {
      text: md(`Give them Influence and hold 2.

Spend that hold to help them as if it were Team in the pool.`),
    },
  },
  delinquent: {
    celebration: {
      text: md(`Ask them if they think you’re cool.

- **If they say yes:** give them Influence and take Influence over them.
- **If they say no:** mark a condition or spurn them immediately.
- **If they’re a teammate:** either way, add a Team to the pool.`),
      followUps: ["add-team"],
    },
    vulnerability: {
      text: md(`Give them Influence over you, and ask them who they’d like you to be.

- **If you show them that person:** mark potential.
- **If they’re a teammate:** add a Team to the pool no matter what.`),
      followUps: ["mark-potential", "add-team"],
    },
  },
  doomed: {
    celebration: {
      text: md(`- Give them Influence over you.
- Spend 1 Team from the pool to clear one box on your doom track.`),
      followUps: ["spend-team"],
    },
    vulnerability: {
      text: md(`Give them Influence over you, and ask if they honestly think there’s hope for you.

- **If they say yes:** mark potential or clear one box of your doom track.
- **If they say no:** mark a condition or mark your doom track.`),
      followUps: ["mark-potential", "mark-doom"],
    },
  },
  janus: {
    celebration: {
      text: md(`Ask them if they see you as the person wearing the mask or the person underneath.

- **Wearing the mask:** mark potential and clear a condition.
- **Underneath:** take Influence over them if you reveal yourself.`),
      followUps: ["mark-potential"],
    },
    vulnerability: {
      text: md(`Tell them a secret about who you really are.

- Give them Influence.
- Shift your Mundane up and your mask’s Label down.`),
    },
  },
  legacy: {
    celebration: {
      text: md(`Tell them whether you see them as an equal.

- **If you do:** give them Influence over you and mark potential.
- **If you don’t:** shift Superior up and any other Label down.`),
      followUps: ["mark-potential"],
    },
    vulnerability: {
      text: md(`Tell them a secret about your legacy (including your own true feelings about it) to:

- clear a condition
- give them Influence over you`),
    },
  },
  nova: {
    celebration: {
      text: md(`Ask them if there is any fear in their eyes when they look at you.

- **If they say no:** take +1 forward and mark potential.
- **If they say yes:** immediately shift your Danger up and Savior down.`),
      followUps: ["mark-potential"],
    },
    vulnerability: {
      text: md(`Tell them how they could stop you, if it came down to it.

- Give them Influence over you.
- Clear a condition.`),
    },
  },
  outsider: {
    celebration: {
      text: md(
        "Take Influence over them if you show them meaningful affection, physical or emotional. They decide if it’s meaningful.",
      ),
    },
    vulnerability: {
      text: md(`They tell you what you should do to fit in more.

- Take +1 forward to do it.
- Mark potential if you do.`),
      followUps: ["mark-potential"],
    },
  },
  protege: {
    celebration: {
      text: md(`Ask them if you’ve been a good leader or effective teammate.

- **If they say yes:** your mentor loses Influence over you and you mark potential.
- **If they say no:** your mentor gains Influence over you, and you take +1 forward on using the Label your mentor embodies.`),
      followUps: ["mark-potential"],
    },
    vulnerability: {
      text: md(`Tell them a secret about your mentor (including your feelings towards them).

- Give them Influence over you.
- Add 1 Team to the pool.`),
      followUps: ["add-team"],
    },
  },
  transformed: {
    celebration: {
      text: md(`- **If they treat you like a perfectly normal person:** clear one condition.
- **If they praise your power or abilities:** mark potential.`),
      followUps: ["mark-potential"],
    },
    vulnerability: {
      text: md(`Ask them if they think you’re losing or gaining humanity.

- **If they say losing:** mark a condition and mark potential.
- **If they say gaining:** clear a condition and shift Mundane up and any other Label down.`),
      followUps: ["mark-potential"],
    },
  },
};

const TEAM_MOVES: MasksMove[] = Object.entries(TEAM_MOVE_TEXT).flatMap(([playbookId, moves]) =>
  MOMENTS.map(({ id, name, trigger }) =>
    textMove({
      id: `${playbookId}-${id}`,
      name,
      category: "team",
      playbookId,
      trigger,
      ...moves[id],
    }),
  ),
);

export default TEAM_MOVES;
