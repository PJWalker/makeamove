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
    text: md(
      "Roll + Mundane. On a 10+, ask two. On a 7–9, ask one:\n\n- what’s my best way in/out?\n- what happened here recently?\n- what here is worth grabbing?\n- who or what here is not what they seem?\n- whose place is this?\n\nOn a miss, you find yourself in over your head. The GM will tell you why this is a bad spot.",
    ),
    outcomes: {
      strong: md("Ask two questions from the list."),
      weak: md("Ask one question from the list."),
      miss: md("You find yourself in over your head. The GM will tell you why this is a bad spot."),
    },
  }),
  textMove({
    id: "beacon-no-powers",
    name: "No Powers and Not Nearly Enough Training",
    category: "playbook",
    playbookId: "beacon",
    trigger: "Whenever you pick up a new piece of gear",
    text: md(
      "You’re always picking up new gear to keep yourself in the game. Whenever you pick up a new piece of gear, you can write it in as a new ability if your gear slot is empty. The first time you use each piece of gear to directly engage a threat, unleash your powers, or defend someone, you can roll + Mundane instead of the normal Label.",
    ),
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
    text: md(
      "Roll + Savior. On a hit, they’ve heard of you; say which of your exploits they’ve heard about and which Label they think applies. On a 7–9, the GM will tell you something else they’ve heard, and pick a second Label they assign to you. On a miss, they don’t take you seriously or mistrust you moving forward.",
    ),
    outcomes: {
      strong: md("They’ve heard of you; say which exploit and which Label they think applies."),
      weak: md(
        "They’ve heard of you; say which exploit and Label, and the GM tells you something else they’ve heard and picks a second Label they assign to you.",
      ),
      miss: md("They don’t take you seriously or mistrust you moving forward."),
    },
  }),
  textMove({
    id: "beacon-cmon-lucky",
    name: "C’mon, Lucky",
    category: "playbook",
    playbookId: "beacon",
    trigger: "Whenever your pet companion could help you with one of its three basic moves",
    text: md(
      "You have a pet of some kind, a smaller companion that helps you out. Detail it. Choose three basic moves and tell the GM how it helps you with those moves. Whenever your pet could help you, take +1 to that move. If your pet ever gets hurt, treat it as taking a powerful blow.",
    ),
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
    text: md(
      "On a hit you can hold 1 instead of choosing one from the list. Spend your hold when they are in danger later to arrive on the scene ready to help.",
    ),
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
    text: md(
      "Roll + Superior. On a hit, they take a -2 on their roll. On a 10+, you also take Influence over them or clear a condition. On a miss, they get a 10+ no matter what they rolled and you mark a condition of their choice.",
    ),
    outcomes: {
      strong: md(
        "They take -2 on their roll, and you take Influence over them or clear a condition.",
      ),
      weak: md("They take -2 on their roll."),
      miss: md(
        "They get a 10+ no matter what they rolled, and you mark a condition of their choice.",
      ),
    },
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
    trigger: "When you use Team selfishly, or the first time in a session you use Team to help",
    text: md(
      "When you use Team selfishly, clear a condition or mark potential. The first time in a session that you use Team to help a teammate, take +1 forward.",
    ),
    followUps: ["spend-team", "mark-potential"],
  }),
  textMove({
    id: "delinquent-criminal-mind",
    name: "Criminal Mind",
    category: "playbook",
    playbookId: "delinquent",
    trigger: "When you assess the situation",
    text: md(
      "You can always ask one of the following questions, even on a miss:\n\n- what here is useful or valuable to me?\n- how could I best infuriate or provoke ___?\n- what’s the best way in/way past?",
    ),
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
    text: md(
      "Roll + Superior. On a hit, they are fooled, at least for a moment. On a 10+, choose three. On a 7–9, choose two:\n\n- you get an opportunity\n- you expose a weakness or flaw\n- you confuse them for some time\n- you avoid further entanglement\n\nOn a miss, you’re hopelessly embroiled in it and under pressure; mark a condition.",
    ),
    outcomes: {
      strong: md("They are fooled, at least for a moment. Choose three from the list."),
      weak: md("They are fooled, at least for a moment. Choose two from the list."),
      miss: md("You’re hopelessly embroiled in it and under pressure; mark a condition."),
    },
  }),

  // THE DOOMED (Doomsigns & Sanctuary)
  textMove({
    id: "doomed-dark-visions",
    name: "Doomsign: Dark Visions",
    category: "playbook",
    playbookId: "doomed",
    trigger: "Mark your doom track to have a vision about the situation at hand",
    text: md(
      "Mark your doom track to have a vision about the situation at hand. After the vision, ask the GM a question; they will answer it honestly.",
    ),
    followUps: ["mark-doom"],
  }),
  textMove({
    id: "doomed-infinite-powers",
    name: "Doomsign: Infinite Powers",
    category: "playbook",
    playbookId: "doomed",
    trigger: "Mark your doom track to use an ability from any playbook, one time",
    text: md("Mark your doom track to use an ability from any playbook, one time."),
    followUps: ["mark-doom"],
  }),
  textMove({
    id: "doomed-portal",
    name: "Doomsign: Portal",
    category: "playbook",
    playbookId: "doomed",
    trigger: "Mark your doom track to appear in a scene with anyone you want",
    text: md("Mark your doom track to appear in a scene with anyone you want."),
    followUps: ["mark-doom"],
  }),
  textMove({
    id: "doomed-burning-bright",
    name: "Doomsign: Burning Bright",
    category: "playbook",
    playbookId: "doomed",
    trigger: "When you call upon the resources of your sanctuary",
    text: md(
      "Mark your doom track to ignore one of the GM’s stated requirements when you call upon the resources of your sanctuary.",
    ),
    followUps: ["mark-doom"],
  }),
  textMove({
    id: "doomed-bolstered",
    name: "Doomsign: Bolstered",
    category: "playbook",
    playbookId: "doomed",
    trigger: "Mark your doom track to use an Adult Move one time",
    text: md("Mark your doom track to use an Adult Move one time."),
    followUps: ["mark-doom"],
  }),
  textMove({
    id: "doomed-sanctuary",
    name: "Sanctuary",
    category: "playbook",
    playbookId: "doomed",
    trigger: "When you call upon the resources of your sanctuary to solve a problem",
    text: md(
      "Say what you want to do. The GM will give you one to four conditions you must fulfill to complete your solution:\n\n- First, you must ___\n- You’ll need help from ___\n- You and your team will risk danger from ___\n- The best you can do is a lesser version, unreliable and limited\n- You’ll need to mark one box on your doom track\n- You’ll have to obtain ___",
    ),
    followUps: ["mark-doom"],
  }),

  // THE JANUS
  textMove({
    id: "janus-the-mask",
    name: "The Mask",
    category: "playbook",
    playbookId: "janus",
    trigger: "Once per session, affirm either your heroic or secret identity",
    text: md(
      "You wear a mask and hide your real identity. Choose what Label you try to embody while wearing your mask (Freak, Danger, Savior, or Superior). Once per session, you can affirm either your heroic or secret identity to switch your Mundane with your mask’s Label. When you reveal your secret identity to someone who didn’t know it already, mark potential.",
    ),
    followUps: ["mark-potential"],
  }),
  textMove({
    id: "janus-game-face",
    name: "Game Face",
    category: "playbook",
    playbookId: "janus",
    trigger: "When you commit yourself to save someone or defeat a terrible enemy",
    text: md(
      "Mark a condition and take +1 ongoing to all rolls in direct pursuit of that goal. At the end of any scene in which you don’t make progress towards that goal, mark a condition. When you fulfill your goal, mark potential.",
    ),
    followUps: ["mark-potential"],
  }),
  textMove({
    id: "janus-i-am-what-you-see",
    name: "I Am What You See",
    category: "playbook",
    playbookId: "janus",
    trigger: "When you spend time talking to someone about your identity",
    text: md(
      "You can ask them which Label they want to impose on you; their player will tell you honestly. If you accept what they tell you, take +1 forward and either mark potential or clear a condition.",
    ),
    followUps: ["mark-potential"],
  }),
  rollMove({
    id: "janus-mild-mannered",
    name: "Mild-Mannered",
    category: "playbook",
    playbookId: "janus",
    trigger: "When you try to use your civilian identity to deceive, trick, or slip past someone",
    stat: "mundane",
    text: md(
      "Roll + Mundane. On a hit they buy your facade. On a 7–9, choose one:\n\n- you’re still under observation\n- you leave something incriminating behind\n- you’re forced to make a fool of yourself to sell it\n\nOn a miss, one of your civilian obligations rears its ugly head.",
    ),
    outcomes: {
      strong: md("They buy your facade cleanly."),
      weak: md(
        "They buy your facade, but choose one: still under observation; leave something incriminating behind; or make a fool of yourself to sell it.",
      ),
      miss: md("One of your civilian obligations rears its ugly head."),
    },
  }),
  textMove({
    id: "janus-ill-save-you",
    name: "I’ll Save You!",
    category: "playbook",
    playbookId: "janus",
    trigger: "When defending a loved one",
    text: md(
      "You’re willing to pay high costs to keep your loved ones safe. Reveal your secret identity to someone watching or mark a condition to defend a loved one as if you rolled a 12+.",
    ),
  }),
  rollMove({
    id: "janus-dangerous-web",
    name: "Dangerous Web",
    category: "playbook",
    playbookId: "janus",
    trigger: "When you reveal a trap you’ve left for someone using your powers",
    stat: "choose",
    text: md(
      "Roll + your mask’s Label. On a hit, your opponent trips into it, and you get an opening or opportunity against them. On a 10+, take +1 forward to pursuing it. On a miss, the trap inadvertently leads to a dangerous escalation.",
    ),
    outcomes: {
      strong: md(
        "Your opponent trips into it, you get an opening or opportunity against them, and you take +1 forward to pursuing it.",
      ),
      weak: md("Your opponent trips into it, and you get an opening or opportunity against them."),
      miss: md("The trap inadvertently leads to a dangerous escalation."),
    },
  }),
  rollMove({
    id: "janus-secret-identity",
    name: "Secret Identity (Obligations)",
    category: "playbook",
    playbookId: "janus",
    trigger: "When time passes, see how you’re managing your civilian obligations",
    stat: "mundane",
    text: md(
      "Roll + Mundane. On a hit, things are going pretty well—you have an opportunity or advantage thanks to one of your obligations. On a 7–9, you’ve lapsed on one obligation, your choice. On a miss, you haven’t given your normal life anywhere near the attention it deserves; the GM chooses two obligations that are going to bite you in the butt.",
    ),
    outcomes: {
      strong: md(
        "Things are going pretty well—you have an opportunity or advantage thanks to one of your obligations.",
      ),
      weak: md(
        "You have an opportunity or advantage from one obligation, but you’ve lapsed on one obligation, your choice.",
      ),
      miss: md("The GM chooses two obligations that are going to bite you in the butt."),
    },
  }),
];

export default PLAYBOOK_MOVES_A;
