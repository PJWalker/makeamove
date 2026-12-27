import { md } from "../../macros/markdown.macro" with { type: "macro" };
import { rollMove, textMove } from "./moveBuilders";
import type { MasksMove } from "./moveBuilders";

/* Playbook moves for The Legacy, The Nova, The Outsider, The Protégé, and The Transformed. */

const PLAYBOOK_MOVES_B: MasksMove[] = [
  // THE LEGACY
  textMove({
    id: "legacy-fight-the-good-fight",
    name: "Fight the Good Fight",
    category: "playbook",
    playbookId: "legacy",
    trigger: "When you pull your punches while directly engaging a threat",
    text: md(
      "You can roll + Savior instead of + Danger. If you do, you cannot choose to impress, surprise, or frighten your foe.",
    ),
  }),
  textMove({
    id: "legacy-i-know-what-i-am",
    name: "I Know What I Am",
    category: "playbook",
    playbookId: "legacy",
    trigger: "Once per scene, when you defend a teammate",
    text: md(
      "You can shift Savior up and another Label down in addition to any other benefits from the move, even on a miss. If you do, add 1 Team to the pool.",
    ),
    followUps: ["add-team"],
  }),
  textMove({
    id: "legacy-words-of-the-past",
    name: "Words of the Past",
    category: "playbook",
    playbookId: "legacy",
    trigger: "When you seek the guidance of one of your elders or a member of your legacy",
    text: md(
      "Tell them a problem you face, and ask them a question about the problem. They will answer it honestly, and tell you what to do. Take +1 ongoing if you listen. If you go your own way, mark potential.",
    ),
    followUps: ["mark-potential"],
  }),
  textMove({
    id: "legacy-the-legacy-matters",
    name: "The Legacy Matters",
    category: "playbook",
    playbookId: "legacy",
    trigger: "When Influence or Label shifts involve someone from your legacy",
    text: md(
      "When you take Influence over someone from your legacy (or give them Influence over you), mark potential and take +1 forward. When someone from your legacy causes your Labels to shift, mark potential and take +1 forward.",
    ),
    followUps: ["mark-potential"],
  }),
  rollMove({
    id: "legacy-never-give-up",
    name: "Never Give Up, Never Surrender",
    category: "playbook",
    playbookId: "legacy",
    trigger: "When you take a powerful blow from someone with far greater power than you",
    stat: "savior",
    text: md(
      "Use this move instead of the basic move. Roll + Savior. On a hit, you stand strong and choose one. On a 7–9, mark a condition:\n\n- you get an opportunity or opening against your attacker\n- you rally from the hit, and it inspires the team; add 1 Team to the pool\n- you keep your attacker’s attention\n\nOn a miss, you go down hard but leave your opponent off balance and vulnerable.",
    ),
    outcomes: {
      strong: md("You stand strong and choose one from the list."),
      weak: md("You stand strong, choose one from the list, and mark a condition."),
      miss: md("You go down hard but leave your opponent off balance and vulnerable."),
    },
    followUps: { strong: ["add-team"], weak: ["add-team"] },
  }),
  rollMove({
    id: "legacy-symbol-of-authority",
    name: "Symbol of Authority",
    category: "playbook",
    playbookId: "legacy",
    trigger: "When you give an NPC an order based on authority they recognize",
    stat: "savior",
    text: md(
      "Roll + Savior. On a hit, they choose one:\n\n- do what you say\n- get out of your way\n- attack you at a disadvantage\n- freeze\n\nOn a 10+, you also take +1 forward against them. On a miss, they do as they please and you take -1 forward against them.",
    ),
    outcomes: {
      strong: md("They choose one from the list, and you take +1 forward against them."),
      weak: md("They choose one from the list."),
      miss: md("They do as they please and you take -1 forward against them."),
    },
  }),
  rollMove({
    id: "legacy-time-passes",
    name: "Legacy (Time Passes)",
    category: "playbook",
    playbookId: "legacy",
    trigger: "Whenever time passes, see how the members of your legacy react to your exploits",
    stat: "savior",
    text: md(
      "Before rolling, ask the other players: have you been upholding the traditions of your legacy? Have you maintained the image of your legacy? Have you made the other members of your legacy proud? Take -1 to the roll for each “no” answer.\n\nRoll + Savior. On a hit, one of them offers you meaningful encouragement, an opportunity, or an advantage. On a 7–9, another is upset with your most recent actions, and will make their displeasure known. On a miss, something you did stirred up the hornet’s nest—expect several members of your legacy to meddle with your life.",
    ),
    outcomes: {
      strong: md(
        "One of them offers you meaningful encouragement, an opportunity, or an advantage.",
      ),
      weak: md(
        "One offers encouragement, an opportunity, or an advantage, while another is upset and will make their displeasure known.",
      ),
      miss: md("Expect several members of your legacy to meddle with your life."),
    },
  }),

  // THE NOVA (Burn & 10 Flares)
  rollMove({
    id: "nova-burn",
    name: "Burn",
    category: "playbook",
    playbookId: "nova",
    trigger: "When you charge up your powers",
    add: [{ value: "conditionsMarked", label: "Conditions" }],
    text: md(
      "Roll + conditions you currently have marked. On a hit, hold 3 burn. On a 7–9, mark a condition. On a miss, hold 2 burn and mark three conditions. Spend your burn on your flares. You lose all burn at the end of the scene.",
    ),
    outcomes: {
      strong: md("Hold 3 burn."),
      weak: md("Hold 3 burn and mark a condition."),
      miss: md("Hold 2 burn and mark three conditions."),
    },
  }),
  textMove({
    id: "nova-reality-storm",
    name: "Flare: Reality Storm",
    category: "playbook",
    playbookId: "nova",
    trigger: "Spend 1 burn to directly engage a threat using your powers",
    text: md(
      "Roll + Freak instead of + Danger. If you do, you will cause unwanted collateral damage unless you spend another burn.",
    ),
  }),
  textMove({
    id: "nova-shielding",
    name: "Flare: Shielding",
    category: "playbook",
    playbookId: "nova",
    trigger: "Spend 1 burn to defend someone else from an immediate threat",
    text: md("Call up a fast protective field, rolling + Freak instead of + Savior."),
  }),
  textMove({
    id: "nova-constructs",
    name: "Flare: Constructs",
    category: "playbook",
    playbookId: "nova",
    trigger: "Spend 1 burn to create any object with your powers, up to the size of a person",
    text: md(
      "Spend an additional burn to animate it independently of yourself. The construct dissolves at the end of the scene.",
    ),
  }),
  textMove({
    id: "nova-moat",
    name: "Flare: Moat",
    category: "playbook",
    playbookId: "nova",
    trigger: "Spend 1 burn to create a barrier",
    text: md(
      "Create a barrier that will hold back threats as long as you keep your attention on it. The GM may call for you to spend another burn if the barrier is threatened by particularly powerful enemies.",
    ),
  }),
  textMove({
    id: "nova-worship",
    name: "Flare: Worship",
    category: "playbook",
    playbookId: "nova",
    trigger: "Spend 1 burn when you unleash your powers",
    text: md(
      "Put out a tremendous display of your might to awe an audience into silence, respect, and attention.",
    ),
  }),
  textMove({
    id: "nova-move",
    name: "Flare: Move",
    category: "playbook",
    playbookId: "nova",
    trigger: "Spend 1 burn to move to any place within the scene",
    text: md(
      "Break through or slip past any barriers or restraints in your way. Spend a second burn to move to any place you’ve previously been.",
    ),
  }),
  textMove({
    id: "nova-boost",
    name: "Flare: Boost",
    category: "playbook",
    playbookId: "nova",
    trigger: "Spend 1 burn to supercharge a teammate’s efforts",
    text: md("Give them a +1 bonus to their roll as if you had spent Team from the pool."),
  }),
  textMove({
    id: "nova-overcharge",
    name: "Flare: Overcharge",
    category: "playbook",
    playbookId: "nova",
    trigger: "Spend 2 burn when you unleash your powers",
    text: md("Take a 10+ when you unleash your powers."),
  }),
  textMove({
    id: "nova-elemental-awareness",
    name: "Flare: Elemental Awareness",
    category: "playbook",
    playbookId: "nova",
    trigger: "Spend 1 burn and mark a condition to open your mind to the world around you",
    text: md("Ask any one question about the world around you, and the GM will answer honestly."),
  }),
  textMove({
    id: "nova-snatch",
    name: "Flare: Snatch",
    category: "playbook",
    playbookId: "nova",
    trigger: "Spend 1 burn to seize an object within view",
    text: md(
      "Use your powers to seize any one object up to the size of a person from someone within view.",
    ),
  }),

  // THE OUTSIDER
  rollMove({
    id: "outsider-belong-in-two-worlds",
    name: "Belong in Two Worlds",
    category: "playbook",
    playbookId: "outsider",
    trigger: "Whenever you contact your people",
    stat: "superior",
    text: md(
      "Roll + Superior. On a 10+, hold 3. On a 7–9, hold 2. On a miss, hold 1, but your people make an uncomfortable demand of you. Spend your hold 1 for 1 to:\n\n- receive a useful piece of alien technology that lets you use any ability from another playbook once\n- consult your people’s knowledge to ask the GM a question about the current situation\n- clear a condition through the comfort of contact with your home",
    ),
    outcomes: {
      strong: md("Hold 3. Spend 1 for 1 from the list."),
      weak: md("Hold 2. Spend 1 for 1 from the list."),
      miss: md("Hold 1, but your people make an uncomfortable demand of you."),
    },
  }),
  rollMove({
    id: "outsider-alien-tech",
    name: "Alien Tech",
    category: "playbook",
    playbookId: "outsider",
    trigger: "When you alter a human device with your alien technology",
    stat: "freak",
    text: md(
      "Roll + Freak. On a hit, you create a device that can do something impossible once and then fizzle. On a 10+, choose one: it works exceptionally well, or you get an additional use out of it. On a miss, the device works, but it has a completely unintended side effect that the GM will reveal when you use it.",
    ),
    outcomes: {
      strong: md(
        "You create a device that does something impossible once and fizzles. Choose one: it works exceptionally well, or you get an additional use.",
      ),
      weak: md("You create a device that can do something impossible once and then fizzle."),
      miss: md(
        "The device works, but has a completely unintended side effect the GM reveals when you use it.",
      ),
    },
  }),
  textMove({
    id: "outsider-alien-ways",
    name: "Alien Ways",
    category: "playbook",
    playbookId: "outsider",
    trigger:
      "Whenever you openly disregard or undermine an important Earth custom in favor of your own people’s",
    text: md("Shift Superior up and any other Label down."),
  }),
  textMove({
    id: "outsider-kirby-craft",
    name: "Kirby-Craft",
    category: "playbook",
    playbookId: "outsider",
    trigger: "When you are flying your ship",
    text: md(
      "You have a vehicle from your home (choose two strengths and two weaknesses). When you are flying your ship, you can use it to unleash your powers, directly engage a threat, or defend someone using Superior.",
    ),
  }),
  textMove({
    id: "outsider-the-best-of-them",
    name: "The Best of Them",
    category: "playbook",
    playbookId: "outsider",
    trigger:
      "When you comfort or support someone by telling them how they exemplify the best parts of Earth",
    text: md("Roll + Freak instead of + Mundane."),
  }),
  rollMove({
    id: "outsider-not-so-different",
    name: "Not So Different After All",
    category: "playbook",
    playbookId: "outsider",
    trigger: "When you talk about your home",
    stat: "freak",
    text: md(
      "Roll + Freak. On a 10+, choose two. On a 7–9, choose one:\n\n- confess a flaw of your home; add 1 Team to the pool\n- mislead them about your home; take Influence over them\n- describe the glories of your home; clear a condition\n\nOn a miss, you inadvertently reveal more about yourself than you planned; tell them a secret or vulnerability you haven’t shared with Earthlings before now.",
    ),
    outcomes: {
      strong: md("Choose two from the list."),
      weak: md("Choose one from the list."),
      miss: md(
        "Tell them a secret or vulnerability you haven’t shared with Earthlings before now.",
      ),
    },
    followUps: { strong: ["add-team"], weak: ["add-team"] },
  }),

  // THE PROTÉGÉ
  rollMove({
    id: "protege-been-reading-the-files",
    name: "Been Reading the Files",
    category: "playbook",
    playbookId: "protege",
    trigger: "When you first encounter an important superpowered phenomenon (your call)",
    stat: "superior",
    text: md(
      "Roll + Superior. On a hit, tell the team one important detail you’ve learned from your studies. The GM will tell you what, if anything, seems different from what you remember. On a 10+, ask the GM a follow-up question; they will answer it honestly. On a miss, the situation is well outside your base of knowledge; the GM will tell you why.",
    ),
    outcomes: {
      strong: md(
        "Tell the team one important detail from your studies; the GM notes what seems different, and answers one follow-up question honestly.",
      ),
      weak: md(
        "Tell the team one important detail from your studies; the GM notes what seems different.",
      ),
      miss: md("The situation is well outside your base of knowledge; the GM will tell you why."),
    },
  }),
  textMove({
    id: "protege-captain",
    name: "Captain",
    category: "playbook",
    playbookId: "protege",
    trigger: "When you enter battle as a team",
    text: md("Add an extra Team to the pool and carry +1 forward if you are the leader."),
    followUps: ["add-team"],
  }),
  textMove({
    id: "protege-venting-frustration",
    name: "Venting Frustration",
    category: "playbook",
    playbookId: "protege",
    trigger: "When you directly engage while you are Angry",
    text: md("You can roll + the Label your mentor denies and clear Angry."),
  }),
  rollMove({
    id: "protege-fireside-chat",
    name: "Fireside Chat",
    category: "playbook",
    playbookId: "protege",
    trigger: "When you seek advice from your mentor",
    stat: "choose",
    text: md(
      "Roll + the Label your mentor embodies. On a hit they will tell you what to do. On a 10+, mark potential if you follow their advice, and take +1 ongoing to follow through. On a 7–9, you get +1 forward to see it through if you do it their way. On a miss, they don’t have time for you because something big has gone down; mark a condition, GM’s choice.",
    ),
    outcomes: {
      strong: md(
        "They tell you what to do. Mark potential if you follow their advice, and take +1 ongoing to follow through.",
      ),
      weak: md(
        "They tell you what to do. Take +1 forward to see it through if you do it their way.",
      ),
      miss: md(
        "They don’t have time for you because something big has gone down; mark a condition, GM’s choice.",
      ),
    },
    followUps: { strong: ["mark-potential"] },
  }),
  textMove({
    id: "protege-be-mindful",
    name: "Be Mindful of Your Surroundings",
    category: "playbook",
    playbookId: "protege",
    trigger: "When you assess the situation before entering into a fight",
    text: md("You may ask one additional question, even on a miss."),
  }),
  textMove({
    id: "protege-heroic-tradition",
    name: "Heroic Tradition",
    category: "playbook",
    playbookId: "protege",
    trigger: "When you give someone the advice that you think your mentor would give",
    text: md(
      "You can roll + the Label your mentor embodies to comfort or support someone, instead of rolling + Mundane.",
    ),
  }),

  // THE TRANSFORMED
  textMove({
    id: "transformed-i-am-not-my-body",
    name: "I Am Not My Body",
    category: "playbook",
    playbookId: "transformed",
    trigger: "When you take a powerful physical blow",
    text: md(
      "You may roll as if you had two fewer conditions marked. If you do, on a 10+ you must choose to lose control of yourself in a terrible way.",
    ),
  }),
  textMove({
    id: "transformed-not-human-enough",
    name: "Not Human Enough",
    category: "playbook",
    playbookId: "transformed",
    trigger: "When you directly engage a threat in a terrifying fashion",
    text: md("Mark a condition to choose an additional option, even on a miss."),
  }),
  rollMove({
    id: "transformed-unstoppable",
    name: "Unstoppable",
    category: "playbook",
    playbookId: "transformed",
    trigger: "When you smash your way through scenery to get to or away from something",
    stat: "danger",
    text: md(
      "Roll + Danger. On a hit, the world breaks before you, and you get what you want. On a 7–9, choose one: mark a condition, leave something behind, or take something with you. On a miss, you smash through, but leave devastation in your wake or wind up somewhere worse, GM’s choice.",
    ),
    outcomes: {
      strong: md("The world breaks before you, and you get what you want."),
      weak: md(
        "The world breaks before you, and you get what you want, but choose one: mark a condition, leave something behind, or take something with you.",
      ),
      miss: md(
        "You smash through, but leave devastation in your wake or wind up somewhere worse, GM’s choice.",
      ),
    },
  }),
  textMove({
    id: "transformed-coming-for-you",
    name: "Coming for You",
    category: "playbook",
    playbookId: "transformed",
    trigger: "When you mark a condition",
    text: md("Take +1 forward against the person you most blame for causing it."),
  }),
  textMove({
    id: "transformed-wish-i-could-be",
    name: "Wish I Could Be",
    category: "playbook",
    playbookId: "transformed",
    trigger: "When you comfort or support someone by telling them what you most envy about them",
    text: md("You can roll + Freak instead of + Mundane."),
  }),
  rollMove({
    id: "transformed-be-the-monster",
    name: "Be the Monster",
    category: "playbook",
    playbookId: "transformed",
    trigger: "When you frighten, intimidate, or cow others with your monstrous form",
    stat: "freak",
    text: md(
      "Roll + Freak. On a hit, they are thrown off and make themselves vulnerable to you, or they flee. On a 10+, choose one. On a 7–9, choose two:\n\n- you frighten others you had not intended to scare\n- you hurt someone or break something you shouldn’t have\n- you feel like more of a monster afterward; mark a condition (GM’s choice)\n\nOn a miss, they react with violence, hatred, and paranoia, and you suffer the brunt of it.",
    ),
    outcomes: {
      strong: md("They are thrown off and vulnerable to you, or flee. Choose one complication."),
      weak: md("They are thrown off and vulnerable to you, or flee. Choose two complications."),
      miss: md("They react with violence, hatred, and paranoia, and you suffer the brunt of it."),
    },
  }),
];

export default PLAYBOOK_MOVES_B;
