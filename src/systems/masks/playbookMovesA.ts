import { md } from "../../macros/markdown.macro" with { type: "macro" };
import { rollMove, textMove } from "./moveBuilders";
import type { MasksMove } from "./moveBuilders";

/* Playbook moves for The Beacon, The Bull, The Delinquent, The Doomed, and The Janus. */

const PLAYBOOK_MOVES_A: MasksMove[] = [
  // THE BEACON
  rollMove({
    id: "beacon-straight-up-creepin",
    name: "Straight. Up. Creepin’.",
    category: "playbook",
    playbookId: "beacon",
    trigger: "When you scope out a person or place",
    stat: "mundane",
    strong: md("Ask two questions."),
    weak: md("Ask one question."),
    miss: md("You find yourself in over your head. The GM will tell you why this is a bad spot."),
    choices: [
      {
        title: "Questions",
        list: md(`- what’s my best way in/out?
- what happened here recently?
- what here is worth grabbing?
- who or what here is not what they seem?
- whose place is this?`),
      },
    ],
  }),
  textMove({
    id: "beacon-no-powers",
    name: "No Powers and Not Nearly Enough Training",
    category: "playbook",
    playbookId: "beacon",
    trigger: "Whenever you pick up a new piece of gear",
    text: md(`You’re always picking up new gear to keep yourself in the game. If your gear slot is empty, you can write it in as a new ability.

The first time you use each piece of gear to do one of these, you can roll + Mundane instead of the normal Label:

- directly engage a threat
- unleash your powers
- defend someone`),
  }),
  textMove({
    id: "beacon-wont-let-you-down",
    name: "Won’t Let You Down",
    category: "playbook",
    playbookId: "beacon",
    trigger: "When you help a teammate",
    text: md("You can spend 2 out of the Team pool to add +2 to their roll."),
    followUps: ["spend-team"],
  }),
  rollMove({
    id: "beacon-pretty-much-a-superhero",
    name: "Pretty Much a Superhero",
    category: "playbook",
    playbookId: "beacon",
    trigger:
      "When you bring up your superhero name to someone important (your call) for the first time",
    stat: "savior",
    hit: md(`They’ve heard of you. Say:

- which of your exploits they’ve heard about
- which Label they think applies`),
    weak: md(`The GM will also:

- tell you something else they’ve heard
- pick a second Label they assign to you`),
    miss: md("They don’t take you seriously or mistrust you moving forward."),
  }),
  textMove({
    id: "beacon-cmon-lucky",
    name: "C’mon, Lucky",
    category: "playbook",
    playbookId: "beacon",
    trigger: "Whenever your pet companion could help you with one of its three basic moves",
    text: md(`Take +1 to that move.

- **Your pet:** a smaller companion of some kind that helps you out. Detail it.
- **Its moves:** choose three basic moves, and tell the GM how it helps you with them.
- **If it ever gets hurt:** treat it as taking a powerful blow.`),
  }),
  textMove({
    id: "beacon-suck-it-domitian",
    name: "Suck It, Domitian",
    category: "playbook",
    playbookId: "beacon",
    trigger: "When you stand strong while dramatically under fire",
    text: md("Roll + Savior instead of + Danger to directly engage a threat."),
  }),

  // THE BULL
  textMove({
    id: "bull-thick-and-thin-skinned",
    name: "Thick and Thin Skinned",
    category: "playbook",
    playbookId: "bull",
    trigger: "Whenever you have Angry marked",
    text: md("Take +1 ongoing to unleash your powers."),
  }),
  textMove({
    id: "bull-head-you-dont-need",
    name: "You’ve Got a Head You Don’t Need",
    category: "playbook",
    playbookId: "bull",
    trigger: "When you provoke someone with obvious threats and shows of force",
    text: md("Roll + Danger instead of + Superior."),
  }),
  textMove({
    id: "bull-punch-everyone",
    name: "Punch Everyone",
    category: "playbook",
    playbookId: "bull",
    trigger: "Whenever you charge into a fight without hedging your bets",
    text: md("You can shift your Danger up and any other Label down."),
  }),
  textMove({
    id: "bull-there-when-it-matters",
    name: "There When It Matters",
    category: "playbook",
    playbookId: "bull",
    trigger: "When you defend someone",
    text: md(`On a hit, you can hold 1 instead of choosing one from the list.

Spend your hold when they’re in danger later to arrive on the scene ready to help.`),
  }),
  textMove({
    id: "bull-in-a-china-shop",
    name: "In a China Shop",
    category: "playbook",
    playbookId: "bull",
    trigger: "When you directly engage a threat",
    text: md(
      "You can cause significant collateral damage to your environment to choose an additional option, even on a miss.",
    ),
  }),
  textMove({
    id: "bull-physics-what-physics",
    name: "Physics? What Physics?",
    category: "playbook",
    playbookId: "bull",
    trigger: "When you unleash your powers to barrel through an insurmountable barrier",
    text: md("Roll + Danger instead of + Freak."),
  }),

  // THE DELINQUENT
  rollMove({
    id: "delinquent-mary-contrary",
    name: "Mary Contrary",
    category: "playbook",
    playbookId: "delinquent",
    trigger:
      "When someone tries to pierce your mask, comfort or support you, or provoke you, you can interfere",
    stat: "superior",
    hit: md("They take -2 on their roll."),
    strong: md(`You also choose one:

- take Influence over them
- clear a condition`),
    miss: md(
      "They get a 10+ no matter what they rolled, and you mark a condition of their choice.",
    ),
  }),
  textMove({
    id: "delinquent-dont-care",
    name: "I Don’t Care What You Think!",
    category: "playbook",
    playbookId: "delinquent",
    trigger: "Whenever you reject others’ Influence",
    text: md("Add +2 to your roll."),
  }),
  textMove({
    id: "delinquent-team-what-team",
    name: "Team? What Team?",
    category: "playbook",
    playbookId: "delinquent",
    trigger: "When you use Team",
    text: md(`- **Selfishly:** clear a condition or mark potential.
- **To help a teammate, the first time in a session:** take +1 forward.`),
    followUps: ["spend-team", "mark-potential"],
  }),
  textMove({
    id: "delinquent-criminal-mind",
    name: "Criminal Mind",
    category: "playbook",
    playbookId: "delinquent",
    trigger: "When you assess the situation",
    text: md(`You can always ask one of these questions, even on a miss:

- what here is useful or valuable to me?
- how could I best infuriate or provoke ___?
- what’s the best way in/way past?`),
  }),
  textMove({
    id: "delinquent-troublemaker",
    name: "Troublemaker",
    category: "playbook",
    playbookId: "delinquent",
    trigger: "When you help a teammate through destructive, criminal, or rule-breaking actions",
    text: md("You can give them a +2 instead of a +1 when you spend a Team from the pool."),
    followUps: ["spend-team"],
  }),
  rollMove({
    id: "delinquent-watching-closely",
    name: "Are You Watching Closely?",
    category: "playbook",
    playbookId: "delinquent",
    trigger: "When you mislead, distract, or trick someone",
    stat: "superior",
    hit: md("They are fooled, at least for a moment."),
    strong: md("Choose three."),
    weak: md("Choose two."),
    miss: md("You’re hopelessly embroiled in it and under pressure; mark a condition."),
    choices: [
      {
        title: "Options",
        list: md(`- you get an opportunity
- you expose a weakness or flaw
- you confuse them for some time
- you avoid further entanglement`),
      },
    ],
  }),

  // THE DOOMED (Doomsigns & Sanctuary)
  textMove({
    id: "doomed-dark-visions",
    name: "Doomsign: Dark Visions",
    category: "playbook",
    playbookId: "doomed",
    trigger: "Mark your doom track to have a vision about the situation at hand",
    text: md("After the vision, ask the GM a question. They will answer it honestly."),
    followUps: ["mark-doom"],
  }),
  textMove({
    id: "doomed-infinite-powers",
    name: "Doomsign: Infinite Powers",
    category: "playbook",
    playbookId: "doomed",
    trigger: "Mark your doom track to use an ability from any playbook, one time",
    followUps: ["mark-doom"],
  }),
  textMove({
    id: "doomed-portal",
    name: "Doomsign: Portal",
    category: "playbook",
    playbookId: "doomed",
    trigger: "Mark your doom track to appear in a scene with anyone you want",
    followUps: ["mark-doom"],
  }),
  textMove({
    id: "doomed-burning-bright",
    name: "Doomsign: Burning Bright",
    category: "playbook",
    playbookId: "doomed",
    trigger: "When you call upon the resources of your sanctuary",
    text: md("Mark your doom track to ignore one of the GM’s stated requirements."),
    followUps: ["mark-doom"],
  }),
  textMove({
    id: "doomed-bolstered",
    name: "Doomsign: Bolstered",
    category: "playbook",
    playbookId: "doomed",
    trigger: "Mark your doom track to use an Adult Move one time",
    followUps: ["mark-doom"],
  }),
  textMove({
    id: "doomed-sanctuary",
    name: "Sanctuary",
    category: "playbook",
    playbookId: "doomed",
    trigger: "When you call upon the resources of your sanctuary to solve a problem",
    text: md(`Say what you want to do. The GM will give you one to four conditions you must fulfill to complete your solution:

- First, you must ___
- You’ll need help from ___
- You and your team will risk danger from ___
- The best you can do is a lesser version, unreliable and limited
- You’ll need to mark one box on your doom track
- You’ll have to obtain ___`),
    followUps: ["mark-doom"],
  }),

  // THE JANUS
  textMove({
    id: "janus-the-mask",
    name: "The Mask",
    category: "playbook",
    playbookId: "janus",
    trigger: "Once per session, affirm either your heroic or secret identity",
    text: md(`Switch your Mundane with your mask’s Label.

- **Your mask:** you hide your real identity. Choose what Label you try to embody while wearing it: Freak, Danger, Savior, or Superior.
- **Revealing yourself:** when you reveal your secret identity to someone who didn’t know it already, mark potential.`),
    followUps: ["mark-potential"],
  }),
  textMove({
    id: "janus-game-face",
    name: "Game Face",
    category: "playbook",
    playbookId: "janus",
    trigger: "When you commit yourself to save someone or defeat a terrible enemy",
    text: md(`Mark a condition, and take +1 ongoing to all rolls in direct pursuit of that goal.

- **At the end of any scene without progress towards it:** mark a condition.
- **When you fulfill it:** mark potential.`),
    followUps: ["mark-potential"],
  }),
  textMove({
    id: "janus-i-am-what-you-see",
    name: "I Am What You See",
    category: "playbook",
    playbookId: "janus",
    trigger: "When you spend time talking to someone about your identity",
    text: md(`You can ask them which Label they want to impose on you; their player will tell you honestly.

If you accept what they tell you, take +1 forward and choose one:

- mark potential
- clear a condition`),
    followUps: ["mark-potential"],
  }),
  rollMove({
    id: "janus-mild-mannered",
    name: "Mild-Mannered",
    category: "playbook",
    playbookId: "janus",
    trigger: "When you try to use your civilian identity to deceive, trick, or slip past someone",
    stat: "mundane",
    hit: md("They buy your facade."),
    weak: md("Choose one complication."),
    miss: md("One of your civilian obligations rears its ugly head."),
    choices: [
      {
        title: "Complications",
        list: md(`- you’re still under observation
- you leave something incriminating behind
- you’re forced to make a fool of yourself to sell it`),
        on: "weak",
      },
    ],
  }),
  textMove({
    id: "janus-ill-save-you",
    name: "I’ll Save You!",
    category: "playbook",
    playbookId: "janus",
    trigger: "When defending a loved one",
    text: md(`You’re willing to pay high costs to keep your loved ones safe. Choose one to defend them as if you rolled a 12+:

- reveal your secret identity to someone watching
- mark a condition`),
  }),
  rollMove({
    id: "janus-dangerous-web",
    name: "Dangerous Web",
    category: "playbook",
    playbookId: "janus",
    trigger: "When you reveal a trap you’ve left for someone using your powers",
    stat: "choose",
    roll: "Roll + your mask’s Label.",
    hit: md("Your opponent trips into it, and you get an opening or opportunity against them."),
    strong: md("Take +1 forward to pursuing it."),
    miss: md("The trap inadvertently leads to a dangerous escalation."),
  }),
  rollMove({
    id: "janus-secret-identity",
    name: "Secret Identity (Obligations)",
    category: "playbook",
    playbookId: "janus",
    trigger: "When time passes, see how you’re managing your civilian obligations",
    stat: "mundane",
    hit: md(
      "Things are going pretty well – you have an opportunity or advantage thanks to one of your obligations.",
    ),
    weak: md("You’ve lapsed on one obligation, your choice."),
    miss: md(
      "You haven’t given your normal life anywhere near the attention it deserves. The GM chooses two obligations that are going to bite you in the butt.",
    ),
  }),
];

export default PLAYBOOK_MOVES_A;
