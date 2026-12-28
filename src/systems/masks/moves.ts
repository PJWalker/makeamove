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
    hit: md("Trade blows."),
    strong: md("Pick two."),
    weak: md("Pick one."),
    choices: [
      {
        title: "Options",
        list: md(`- resist or avoid their blows
- take something from them
- create an opportunity for your allies
- impress, surprise, or frighten the opposition`),
      },
    ],
    tags: ["combat", "fight", "danger"],
  }),
  rollMove({
    id: "unleash-your-powers",
    name: "Unleash Your Powers",
    category: "basic",
    trigger:
      "When you unleash your powers to overcome an obstacle, reshape your environment, or extend your senses",
    stat: "freak",
    hit: md("You do it."),
    weak: md("Mark a condition, or the GM will tell you how the effect is unstable or temporary."),
    tags: ["powers", "freak"],
  }),
  rollMove({
    id: "comfort-or-support",
    name: "Comfort or Support",
    category: "basic",
    trigger: "When you comfort or support someone",
    stat: "mundane",
    hit: md(`They hear you. If they open up to you, they choose one:

- mark potential
- clear a condition
- shift Labels`),
    strong: md(`You can also choose one:

- add a Team to the pool
- clear a condition yourself`),
    followUps: { strong: ["add-team"] },
    tags: ["social", "mundane", "heal"],
  }),
  rollMove({
    id: "pierce-the-mask",
    name: "Pierce the Mask",
    category: "basic",
    trigger: "When you pierce someone’s mask to see the person beneath",
    stat: "mundane",
    strong: md("Ask three questions."),
    weak: md("Ask one question."),
    choices: [
      {
        title: "Questions",
        list: md(`- what are you really planning?
- what do you want me to do?
- what do you intend to do?
- how could I get your character to ___?
- how could I gain Influence over you?`),
      },
    ],
    tags: ["social", "read", "mundane"],
  }),
  rollMove({
    id: "defend",
    name: "Defend",
    category: "basic",
    trigger: "When you defend someone or something from an immediate threat",
    stat: "savior",
    hit: md(`- **NPC threat:** you keep them safe, and choose one option.
- **PC threat:** give them -2 to their roll.`),
    weak: md(`It costs you:

- **NPC threat:** expose yourself to danger or escalate the situation.
- **PC threat:** expose yourself to cost, retribution, or judgment.`),
    choices: [
      {
        title: "NPC threat options",
        list: md(`- add a Team to the pool
- take Influence over someone you protect
- clear a condition`),
      },
    ],
    followUps: { strong: ["add-team"], weak: ["add-team"] },
    tags: ["protect", "savior"],
  }),
  rollMove({
    id: "assess-the-situation",
    name: "Assess the Situation",
    category: "basic",
    trigger: "When you assess the situation",
    stat: "superior",
    hit: md("Take +1 while acting on the answers."),
    strong: md("Ask two questions."),
    weak: md("Ask one question."),
    choices: [
      {
        title: "Questions",
        list: md(`- what here can I use to ___?
- what here is the biggest threat?
- what here is in the greatest danger?
- who here is most vulnerable to me?
- how could we best end this quickly?`),
      },
    ],
    tags: ["investigate", "superior"],
  }),
  rollMove({
    id: "provoke-someone",
    name: "Provoke Someone",
    category: "basic",
    trigger: "When you provoke someone susceptible to your words",
    stat: "superior",
    before: md("Say what you’re trying to get them to do."),
    strong: md(`- **NPC:** they rise to the bait and do what you want.
- **PC:** both PC options apply.`),
    weak: md(`- **NPC:** they rise to the bait and do what you want, or they choose one NPC option instead.
- **PC:** choose one PC option.`),
    choices: [
      {
        title: "NPC options",
        list: md(`- they stumble: you take +1 forward against them
- they err: you gain a critical opportunity
- they overreact: you gain Influence over them`),
        on: "weak",
      },
      {
        title: "PC options",
        list: md(`- if they do it, add a Team to the pool
- if they don’t do it, they mark a condition`),
      },
    ],
    followUps: { strong: ["add-team"], weak: ["add-team"] },
    tags: ["social", "superior"],
  }),
  rollMove({
    id: "take-a-powerful-blow",
    name: "Take a Powerful Blow",
    category: "basic",
    trigger: "When you take a powerful blow",
    add: [{ value: "conditionsMarked", label: "Conditions" }],
    roll: "Roll + conditions marked.",
    strong: md("Choose one 10+ option."),
    weak: md("Choose one 7–9 option."),
    miss: md("You stand strong. Mark potential as normal, and say how you weather the blow."),
    choices: [
      {
        title: "10+ options",
        list: md(`- you must remove yourself from the situation: flee, pass out, etc.
- you lose control of yourself or your powers in a terrible way
- two options from the 7–9 list`),
        on: "strong",
      },
      {
        title: "7–9 options",
        list: md(`- you lash out verbally: provoke a teammate to foolhardy action or take advantage of your Influence to inflict a condition
- you give ground; your opposition gets an opportunity
- you struggle past the pain; mark two conditions`),
      },
    ],
    tags: ["damage", "blow", "conditions"],
  }),
];

export const PERIPHERAL_MOVES: MasksMove[] = [
  rollMove({
    id: "reject-influence",
    name: "Reject Someone’s Influence",
    category: "peripheral",
    trigger: "When someone with Influence over you tells you who you are or how the world works",
    roll: "Roll 2d6, with +1 if you also have Influence over them.",
    hit: md("You hold to yourself and tune them out."),
    strong: md("Choose two."),
    weak: md("Choose one."),
    miss: md("Their words hit you hard. Mark a condition, and the GM will adjust your Labels."),
    choices: [
      {
        title: "Options",
        list: md(`- clear a condition or mark potential by immediately acting to prove them wrong
- shift one Label up and one Label down, your choice
- cancel their Influence and take +1 forward against them`),
      },
    ],
    tags: ["influence", "labels"],
  }),
  textMove({
    id: "enter-battle-as-a-team",
    name: "Enter Battle as a Team",
    category: "peripheral",
    trigger: "When you enter battle against a dangerous foe as a team",
    text: md(`Add **2** to the Team pool, then:

- **+1 Team** if the leader has Influence over every teammate
- **+1 Team** if everyone has the same purpose in the fight
- **−1 Team** if any team member mistrusts the leader or the team
- **−1 Team** if your team is ill-prepared or off-balance

The leader can mark a condition to avoid removing a Team from the pool.`),
    followUps: ["add-team", "spend-team"],
    tags: ["team", "combat"],
  }),
  textMove({
    id: "end-of-session",
    name: "End of Session",
    category: "peripheral",
    trigger: "At the end of every session",
    text: md(`Choose one:

- **Grow closer to the team.** Explain who made you feel welcome. Give Influence to that character, and clear a condition or mark potential.
- **Grow into your own image of yourself.** Explain how you see yourself and why. Shift one Label up and another down.
- **Grow away from the team.** Explain why you feel detached. Take Influence over you away from another character.`),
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
    strong: md("Choose two."),
    weak: md("Choose one."),
    choices: [
      {
        title: "Options",
        list: md(`- take hold of something vulnerable to you
- create something useful from your environment
- neutralize an opponent or threat, at least for now`),
      },
    ],
    tags: ["adult", "freak"],
  }),
  rollMove({
    id: "overwhelm-a-vulnerable-foe",
    name: "Overwhelm a Vulnerable Foe",
    category: "adult",
    trigger: "When you overwhelm a vulnerable foe",
    stat: "danger",
    hit: md("The fight’s over. They’re done."),
    strong: md("Choose one complication."),
    weak: md("Choose two complications."),
    choices: [
      {
        title: "Complications",
        list: md(`- you take a powerful blow in turn
- you hurt your foe more than you intended
- you cause serious collateral damage`),
      },
    ],
    tags: ["adult", "danger"],
  }),
  rollMove({
    id: "persuade-with-best-interests",
    name: "Persuade with Best Interests",
    category: "adult",
    trigger: "When you persuade someone with their best interests",
    stat: "superior",
    strong: md(`- **NPC:** they buy it and act accordingly.
- **PC:** if they do what you want, they can mark potential or shift their own Labels. Take Influence over them as well.`),
    weak: md(`- **NPC:** they need concrete assurance, right now.
- **PC:** if they do what you want, they can mark potential or shift their own Labels.`),
    tags: ["adult", "superior"],
  }),
  rollMove({
    id: "empathize",
    name: "Empathize",
    category: "adult",
    trigger: "When you openly empathize with someone",
    stat: "mundane",
    hit: md(`They must choose one:

- reveal a vulnerability
- mark a condition`),
    strong: md("Take Influence over them as well."),
    tags: ["adult", "mundane"],
  }),
  rollMove({
    id: "stand-up-for-something",
    name: "Stand Up for Something",
    category: "adult",
    trigger: "When you stand up for something",
    stat: "savior",
    strong: md("Choose two."),
    weak: md("Choose one."),
    choices: [
      {
        title: "Options",
        list: md(`- listeners can’t keep doing what they’re doing
- listeners can’t flee without addressing you
- listeners can’t attack you without losing status or position`),
      },
    ],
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
