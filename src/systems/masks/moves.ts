import { md } from "../../macros/markdown.macro" with { type: "macro" };
import type { ActionCategory, FollowUpDef } from "../types";
import { rollMove, textMove } from "./moveBuilders";
import type { MasksMove } from "./moveBuilders";
import PLAYBOOK_MOVES_A from "./playbookMovesA";
import PLAYBOOK_MOVES_B from "./playbookMovesB";
import TEAM_MOVES from "./teamMoves";

/*
 * Basic Moves, Peripheral Moves, Adult Moves, and Playbook Moves for
 * Masks: A New Generation. Every rolled move offers Mark Potential on a miss.
 */

export const ACTION_CATEGORIES: ActionCategory[] = [
  { id: "basic", label: "Basic moves" },
  { id: "peripheral", label: "Team & Influence", onHotbar: false },
  { id: "playbook", label: "Playbook moves" },
  { id: "team", label: "Team moves", onHotbar: false },
  { id: "adult", label: "Adult moves", onHotbar: false },
];

export const FOLLOW_UPS: FollowUpDef[] = [
  { id: "mark-potential", kind: "bump", label: "Mark potential", field: "potential", by: 1 },
  { id: "add-team", kind: "counter", label: "+1 Team", by: 1, systemCounter: "team" },
  { id: "spend-team", kind: "counter", label: "Spend 1 Team", by: -1, systemCounter: "team" },
  { id: "mark-doom", kind: "bump", label: "Mark doom track", field: "doomTrack", by: 1 },
];

export const BASIC_MOVES: MasksMove[] = [
  rollMove({
    id: "directly-engage-a-threat",
    name: "Directly Engage a Threat",
    category: "basic",
    trigger: "When you directly engage a threat",
    stat: "danger",
    text: md(
      "Roll + Danger. On a hit, trade blows. On a 10+, pick two. On a 7–9, pick one:\n\n- resist or avoid their blows\n- take something from them\n- create an opportunity for your allies\n- impress, surprise, or frighten the opposition",
    ),
    outcomes: {
      strong: md(
        "Trade blows and pick two: resist or avoid their blows; take something from them; create an opportunity for your allies; impress, surprise, or frighten the opposition.",
      ),
      weak: md(
        "Trade blows and pick one: resist or avoid their blows; take something from them; create an opportunity for your allies; impress, surprise, or frighten the opposition.",
      ),
      miss: md("The GM makes a move."),
    },
    tags: ["combat", "fight", "danger"],
  }),
  rollMove({
    id: "unleash-your-powers",
    name: "Unleash Your Powers",
    category: "basic",
    trigger:
      "When you unleash your powers to overcome an obstacle, reshape your environment, or extend your senses",
    stat: "freak",
    text: md(
      "Roll + Freak. On a hit, you do it. On a 7–9, mark a condition or the GM will tell you how the effect is unstable or temporary.",
    ),
    outcomes: {
      strong: md("You do it."),
      weak: md(
        "You do it, but mark a condition or the GM will tell you how the effect is unstable or temporary.",
      ),
      miss: md("The GM makes a move."),
    },
    tags: ["powers", "freak"],
  }),
  rollMove({
    id: "comfort-or-support",
    name: "Comfort or Support",
    category: "basic",
    trigger: "When you comfort or support someone",
    stat: "mundane",
    text: md(
      "Roll + Mundane. On a hit, they hear you: they mark potential, clear a condition, or shift Labels if they open up to you. On a 10+, you can also add a Team to the pool or clear a condition yourself.",
    ),
    outcomes: {
      strong: md(
        "They hear you: they mark potential, clear a condition, or shift Labels if they open up to you. You can also add a Team to the pool or clear a condition yourself.",
      ),
      weak: md(
        "They hear you: they mark potential, clear a condition, or shift Labels if they open up to you.",
      ),
      miss: md("The GM makes a move."),
    },
    followUps: { strong: ["add-team"] },
    tags: ["social", "mundane", "heal"],
  }),
  rollMove({
    id: "pierce-the-mask",
    name: "Pierce the Mask",
    category: "basic",
    trigger: "When you pierce someone’s mask to see the person beneath",
    stat: "mundane",
    text: md(
      "Roll + Mundane. On a 10+, ask three. On a 7–9, ask one:\n\n- what are you really planning?\n- what do you want me to do?\n- what do you intend to do?\n- how could I get your character to ___?\n- how could I gain Influence over you?",
    ),
    outcomes: {
      strong: md("Ask three questions from the list."),
      weak: md("Ask one question from the list."),
      miss: md("The GM makes a move."),
    },
    tags: ["social", "read", "mundane"],
  }),
  rollMove({
    id: "defend",
    name: "Defend",
    category: "basic",
    trigger: "When you defend someone or something from an immediate threat",
    stat: "savior",
    text: md(
      "Roll + Savior. For NPC threats: on a hit, you keep them safe and choose one (add a Team to the pool, take Influence over someone you protect, or clear a condition). On a 7–9, it costs you: expose yourself to danger or escalate the situation.\n\nFor PC threats: on a hit, give them -2 to their roll. On a 7–9, you expose yourself to cost, retribution, or judgment.",
    ),
    outcomes: {
      strong: md(
        "NPC threat: keep them safe and choose one (add a Team to the pool, take Influence over someone you protect, or clear a condition). PC threat: give them -2 to their roll.",
      ),
      weak: md(
        "NPC threat: keep them safe and choose one, but expose yourself to danger or escalate the situation. PC threat: give them -2 to their roll, and expose yourself to cost, retribution, or judgment.",
      ),
      miss: md("The GM makes a move."),
    },
    followUps: { strong: ["add-team"], weak: ["add-team"] },
    tags: ["protect", "savior"],
  }),
  rollMove({
    id: "assess-the-situation",
    name: "Assess the Situation",
    category: "basic",
    trigger: "When you assess the situation",
    stat: "superior",
    text: md(
      "Roll + Superior. On a 10+, ask two. On a 7–9, ask one. Take +1 while acting on the answers:\n\n- what here can I use to ___?\n- what here is the biggest threat?\n- what here is in the greatest danger?\n- who here is most vulnerable to me?\n- how could we best end this quickly?",
    ),
    outcomes: {
      strong: md("Ask two questions from the list. Take +1 while acting on the answers."),
      weak: md("Ask one question from the list. Take +1 while acting on the answers."),
      miss: md("The GM makes a move."),
    },
    tags: ["investigate", "superior"],
  }),
  rollMove({
    id: "provoke-someone",
    name: "Provoke Someone",
    category: "basic",
    trigger: "When you provoke someone susceptible to your words",
    stat: "superior",
    text: md(
      "Say what you’re trying to get them to do and roll + Superior.\n\nFor NPCs: on a 10+, they rise to the bait and do what you want. On a 7–9, they can instead choose one: they stumble (+1 forward against them), they err (you gain a critical opportunity), or they overreact (you gain Influence over them).\n\nFor PCs: on a 10+, both. On a 7–9, choose one: if they do it, add a Team to the pool; if they don’t do it, they mark a condition.",
    ),
    outcomes: {
      strong: md(
        "NPC: they rise to the bait and do what you want. PC: both — if they do it, add a Team to the pool; if they don’t do it, they mark a condition.",
      ),
      weak: md(
        "NPC: they rise to the bait, or choose one (stumble: +1 forward; err: critical opportunity; overreact: you gain Influence). PC: choose one (if they do it, add a Team; if they don’t, they mark a condition).",
      ),
      miss: md("The GM makes a move."),
    },
    followUps: { strong: ["add-team"], weak: ["add-team"] },
    tags: ["social", "superior"],
  }),
  rollMove({
    id: "take-a-powerful-blow",
    name: "Take a Powerful Blow",
    category: "basic",
    trigger: "When you take a powerful blow",
    add: [{ value: "conditionsMarked", label: "Conditions" }],
    text: md(
      "Roll + conditions marked.\n\nOn a 10+, choose one:\n- you must remove yourself from the situation: flee, pass out, etc.\n- you lose control of yourself or your powers in a terrible way\n- two options from the 7–9 list\n\nOn a 7–9, choose one:\n- you lash out verbally: provoke a teammate to foolhardy action or take advantage of your Influence to inflict a condition\n- you give ground; your opposition gets an opportunity\n- you struggle past the pain; mark two conditions\n\nOn a miss, you stand strong. Mark potential as normal, and say how you weather the blow.",
    ),
    outcomes: {
      strong: md(
        "Choose one: remove yourself from the situation; lose control of yourself or your powers in a terrible way; or choose two from the 7–9 list.",
      ),
      weak: md(
        "Choose one: lash out verbally; give ground (opposition gets an opportunity); or struggle past the pain and mark two conditions.",
      ),
      miss: md("You stand strong. Mark potential as normal, and say how you weather the blow."),
    },
    tags: ["damage", "blow", "conditions"],
  }),
];

export const PERIPHERAL_MOVES: MasksMove[] = [
  rollMove({
    id: "reject-influence",
    name: "Reject Someone’s Influence",
    category: "peripheral",
    trigger: "When someone with Influence over you tells you who you are or how the world works",
    text: md(
      "Roll (2d6; +1 if you also have Influence over them). On a hit, you successfully hold to yourself and tune them out. On a 10+, choose two. On a 7–9, choose one:\n\n- clear a condition or mark potential by immediately acting to prove them wrong\n- shift one Label up and one Label down, your choice\n- cancel their Influence and take +1 forward against them\n\nOn a miss, their words hit you hard. Mark a condition, and the GM will adjust your Labels.",
    ),
    outcomes: {
      strong: md(
        "You hold to yourself and tune them out. Choose two: clear a condition or mark potential by proving them wrong; shift one Label up and one down; cancel their Influence and take +1 forward against them.",
      ),
      weak: md("You hold to yourself and tune them out. Choose one from the list."),
      miss: md("Their words hit you hard. Mark a condition, and the GM will adjust your Labels."),
    },
    tags: ["influence", "labels"],
  }),
  textMove({
    id: "enter-battle-as-a-team",
    name: "Enter Battle as a Team",
    category: "peripheral",
    trigger: "When you enter battle against a dangerous foe as a team",
    text: md(
      "Add **2** to the Team pool.\n\n- If the leader has Influence over every teammate, add another Team.\n- If everyone has the same purpose in the fight, add another Team.\n- If any team member mistrusts the leader or the team, remove a Team.\n- If your team is ill-prepared or off-balance, remove a Team.\n\nThe leader of the team can mark a condition to avoid removing a Team from the pool.",
    ),
    followUps: ["add-team", "spend-team"],
    tags: ["team", "combat"],
  }),
  textMove({
    id: "end-of-session",
    name: "End of Session",
    category: "peripheral",
    trigger: "At the end of every session",
    text: md(
      "Choose one:\n\n- **Grow closer to the team.** Explain who made you feel welcome; give Influence to that character and clear a condition or mark potential.\n- **Grow into your own image of yourself.** Explain how you see yourself and why; shift one Label up and another down.\n- **Grow away from the team.** Explain why you feel detached. Take Influence over you away from another character.",
    ),
    followUps: ["mark-potential"],
    tags: ["session"],
  }),
];

export const ADULT_MOVES: MasksMove[] = [
  rollMove({
    id: "wield-your-powers",
    name: "Wield Your Powers",
    category: "adult",
    trigger: "When you wield your powers with precision or grace",
    stat: "freak",
    text: md(
      "Roll + Freak. On a hit, choose one. On a 10+, choose two:\n\n- take hold of something vulnerable to you\n- create something useful from your environment\n- neutralize an opponent or threat, at least for now",
    ),
    outcomes: {
      strong: md("Choose two from the list."),
      weak: md("Choose one from the list."),
      miss: md("The GM makes a move."),
    },
    tags: ["adult", "freak"],
  }),
  rollMove({
    id: "overwhelm-a-vulnerable-foe",
    name: "Overwhelm a Vulnerable Foe",
    category: "adult",
    trigger: "When you overwhelm a vulnerable foe",
    stat: "danger",
    text: md(
      "Roll + Danger. On a hit, the fight’s over. They’re done. On a 10+, choose one. On a 7–9, choose two:\n\n- you take a powerful blow in turn\n- you hurt your foe more than you intended\n- you cause serious collateral damage",
    ),
    outcomes: {
      strong: md("The fight’s over; they’re done. Choose one complication."),
      weak: md("The fight’s over; they’re done. Choose two complications."),
      miss: md("The GM makes a move."),
    },
    tags: ["adult", "danger"],
  }),
  rollMove({
    id: "persuade-with-best-interests",
    name: "Persuade with Best Interests",
    category: "adult",
    trigger: "When you persuade someone with their best interests",
    stat: "superior",
    text: md(
      "Roll + Superior. If they’re an NPC, on a 10+, they buy it and act accordingly. On a 7–9, they need concrete assurance, right now.\n\nIf they’re a PC, on a hit, they can mark potential or shift their own Labels if they do what you want. On a 10+, take Influence over them as well.",
    ),
    outcomes: {
      strong: md(
        "NPC: they buy it and act accordingly. PC: they can mark potential or shift their own Labels if they do what you want, and you take Influence over them.",
      ),
      weak: md(
        "NPC: they need concrete assurance, right now. PC: they can mark potential or shift their own Labels if they do what you want.",
      ),
      miss: md("The GM makes a move."),
    },
    tags: ["adult", "superior"],
  }),
  rollMove({
    id: "empathize",
    name: "Empathize",
    category: "adult",
    trigger: "When you openly empathize with someone",
    stat: "mundane",
    text: md(
      "Roll + Mundane. On a hit, they must reveal a vulnerability or mark a condition. On a 10+, take Influence over them as well.",
    ),
    outcomes: {
      strong: md(
        "They must reveal a vulnerability or mark a condition, and you take Influence over them.",
      ),
      weak: md("They must reveal a vulnerability or mark a condition."),
      miss: md("The GM makes a move."),
    },
    tags: ["adult", "mundane"],
  }),
  rollMove({
    id: "stand-up-for-something",
    name: "Stand Up for Something",
    category: "adult",
    trigger: "When you stand up for something",
    stat: "savior",
    text: md(
      "Roll + Savior. On a 10+, choose two. On a 7–9, choose one:\n\n- listeners can’t keep doing what they’re doing\n- listeners can’t flee without addressing you\n- listeners can’t attack you without losing status or position",
    ),
    outcomes: {
      strong: md("Choose two from the list."),
      weak: md("Choose one from the list."),
      miss: md("The GM makes a move."),
    },
    tags: ["adult", "savior"],
  }),
];

export const PLAYBOOK_MOVES: MasksMove[] = [...PLAYBOOK_MOVES_A, ...PLAYBOOK_MOVES_B];

export const ALL_MOVES: MasksMove[] = [
  ...BASIC_MOVES,
  ...PERIPHERAL_MOVES,
  ...ADULT_MOVES,
  ...PLAYBOOK_MOVES,
  ...TEAM_MOVES,
];

export const movesForPlaybook = (playbookId: string): MasksMove[] =>
  PLAYBOOK_MOVES.filter((m) => m.playbookId === playbookId);

export const teamMovesFor = (playbookId: string): MasksMove[] =>
  TEAM_MOVES.filter((m) => m.playbookId === playbookId);
