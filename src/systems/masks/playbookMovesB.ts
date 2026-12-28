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
      "You can roll + Savior instead of + Danger. If you do, you can’t choose to impress, surprise, or frighten your foe.",
    ),
  }),
  textMove({
    id: "legacy-i-know-what-i-am",
    name: "I Know What I Am",
    category: "playbook",
    playbookId: "legacy",
    trigger: "Once per scene, when you defend a teammate",
    text: md(`You can shift Savior up and another Label down, even on a miss. If you do, add 1 Team to the pool.

This is on top of any other benefits from the move.`),
    followUps: ["add-team"],
  }),
  textMove({
    id: "legacy-words-of-the-past",
    name: "Words of the Past",
    category: "playbook",
    playbookId: "legacy",
    trigger: "When you seek the guidance of one of your elders or a member of your legacy",
    text: md(`Tell them a problem you face, and ask them a question about it. They will answer honestly, and tell you what to do.

- **If you listen:** take +1 ongoing.
- **If you go your own way:** mark potential.`),
    followUps: ["mark-potential"],
  }),
  textMove({
    id: "legacy-the-legacy-matters",
    name: "The Legacy Matters",
    category: "playbook",
    playbookId: "legacy",
    trigger: "When Influence or Label shifts involve someone from your legacy",
    text: md(`Mark potential and take +1 forward when:

- you take Influence over someone from your legacy
- you give someone from your legacy Influence over you
- someone from your legacy causes your Labels to shift`),
    followUps: ["mark-potential"],
  }),
  rollMove({
    id: "legacy-never-give-up",
    name: "Never Give Up, Never Surrender",
    category: "playbook",
    playbookId: "legacy",
    trigger: "When you take a powerful blow from someone with far greater power than you",
    stat: "savior",
    before: md("Use this move instead of the basic move."),
    hit: md("You stand strong. Choose one."),
    weak: md("Mark a condition."),
    miss: md("You go down hard but leave your opponent off balance and vulnerable."),
    choices: [
      {
        title: "Options",
        list: md(`- you get an opportunity or opening against your attacker
- you rally from the hit, and it inspires the team; add 1 Team to the pool
- you keep your attacker’s attention`),
      },
    ],
    followUps: { strong: ["add-team"], weak: ["add-team"] },
  }),
  rollMove({
    id: "legacy-symbol-of-authority",
    name: "Symbol of Authority",
    category: "playbook",
    playbookId: "legacy",
    trigger: "When you give an NPC an order based on authority they recognize",
    stat: "savior",
    hit: md("They choose one."),
    strong: md("You also take +1 forward against them."),
    miss: md("They do as they please, and you take -1 forward against them."),
    choices: [
      {
        title: "Their options",
        list: md(`- do what you say
- get out of your way
- attack you at a disadvantage
- freeze`),
      },
    ],
  }),
  rollMove({
    id: "legacy-time-passes",
    name: "Legacy (Time Passes)",
    category: "playbook",
    playbookId: "legacy",
    trigger: "Whenever time passes, see how the members of your legacy react to your exploits",
    stat: "savior",
    before: md(`Ask the other players, and take -1 to the roll for each ‘no’:

- have you been upholding the traditions of your legacy?
- have you maintained the image of your legacy?
- have you made the other members of your legacy proud?`),
    hit: md("One of them offers you meaningful encouragement, an opportunity, or an advantage."),
    weak: md(
      "Another is upset with your most recent actions, and will make their displeasure known.",
    ),
    miss: md(
      "Something you did stirred up the hornet’s nest. Expect several members of your legacy to meddle with your life.",
    ),
  }),

  // THE NOVA (Burn & 10 Flares)
  rollMove({
    id: "nova-burn",
    name: "Burn",
    category: "playbook",
    playbookId: "nova",
    trigger: "When you charge up your powers",
    add: [{ value: "conditionsMarked", label: "Conditions" }],
    roll: "Roll + conditions you currently have marked.",
    before: md(`- Spend your burn on your flares.
- You lose all burn at the end of the scene.`),
    hit: md("Hold 3 burn."),
    weak: md("Mark a condition."),
    miss: md("Hold 2 burn and mark three conditions."),
  }),
  textMove({
    id: "nova-reality-storm",
    name: "Flare: Reality Storm",
    category: "playbook",
    playbookId: "nova",
    trigger: "Spend 1 burn to directly engage a threat using your powers",
    text: md(
      "Roll + Freak instead of + Danger. If you do, you’ll cause unwanted collateral damage unless you spend another burn.",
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
    text: md(`- **Spend another burn:** animate it independently of yourself.
- **At the end of the scene:** it dissolves.`),
  }),
  textMove({
    id: "nova-moat",
    name: "Flare: Moat",
    category: "playbook",
    playbookId: "nova",
    trigger: "Spend 1 burn to create a barrier",
    text: md(`It will hold back threats as long as you keep your attention on it.

The GM may call for you to spend another burn if the barrier is threatened by particularly powerful enemies.`),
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
    text: md(`Break through or slip past any barriers or restraints in your way.

- **Spend another burn:** move to any place you’ve previously been.`),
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
      "It can be any one object up to the size of a person, and you can take it from someone.",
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
    strong: md("Hold 3."),
    weak: md("Hold 2."),
    miss: md("Hold 1, but your people make an uncomfortable demand of you."),
    choices: [
      {
        title: "Spend your hold, 1 for 1, to",
        list: md(`- receive a useful piece of alien technology that lets you use any ability from another playbook once
- consult your people’s knowledge to ask the GM a question about the current situation
- clear a condition through the comfort of contact with your home`),
        on: "all",
      },
    ],
  }),
  rollMove({
    id: "outsider-alien-tech",
    name: "Alien Tech",
    category: "playbook",
    playbookId: "outsider",
    trigger: "When you alter a human device with your alien technology",
    stat: "freak",
    hit: md("You create a device that can do something impossible once and then fizzle."),
    strong: md(`Choose one:

- it works exceptionally well
- you get an additional use out of it`),
    miss: md(
      "The device works, but it has a completely unintended side effect that the GM will reveal when you use it.",
    ),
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
    text: md(`You can use it, rolling + Superior, to:

- unleash your powers
- directly engage a threat
- defend someone

**Your ship:** a vehicle from your home. Choose two strengths and two weaknesses.`),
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
    strong: md("Choose two."),
    weak: md("Choose one."),
    miss: md(
      "You inadvertently reveal more about yourself than you planned. Tell them a secret or vulnerability you haven’t shared with Earthlings before now.",
    ),
    choices: [
      {
        title: "Options",
        list: md(`- confess a flaw of your home; add 1 Team to the pool
- mislead them about your home; take Influence over them
- describe the glories of your home; clear a condition`),
      },
    ],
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
    hit: md(
      "Tell the team one important detail you’ve learned from your studies. The GM will tell you what, if anything, seems different from what you remember.",
    ),
    strong: md("Ask the GM a follow-up question. They will answer it honestly."),
    miss: md("The situation is well outside your base of knowledge. The GM will tell you why."),
  }),
  textMove({
    id: "protege-captain",
    name: "Captain",
    category: "playbook",
    playbookId: "protege",
    trigger: "When you enter battle as a team",
    text: md(`- Add an extra Team to the pool.
- If you’re the leader, carry +1 forward.`),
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
    roll: "Roll + the Label your mentor embodies.",
    hit: md("They will tell you what to do."),
    strong: md("If you follow their advice, mark potential and take +1 ongoing to follow through."),
    weak: md("If you do it their way, take +1 forward to see it through."),
    miss: md(
      "They don’t have time for you because something big has gone down. Mark a condition, GM’s choice.",
    ),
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
      "You can roll + the Label your mentor embodies, instead of + Mundane, to comfort or support someone.",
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
    hit: md("The world breaks before you, and you get what you want."),
    weak: md(`Choose one:

- mark a condition
- leave something behind
- take something with you`),
    miss: md(`You smash through, but it’s the GM’s choice:

- you leave devastation in your wake
- you wind up somewhere worse`),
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
    hit: md("They are thrown off and make themselves vulnerable to you, or they flee."),
    strong: md("Choose one complication."),
    weak: md("Choose two complications."),
    miss: md("They react with violence, hatred, and paranoia, and you suffer the brunt of it."),
    choices: [
      {
        title: "Complications",
        list: md(`- you frighten others you had not intended to scare
- you hurt someone or break something you shouldn’t have
- you feel like more of a monster afterward; mark a condition (GM’s choice)`),
      },
    ],
  }),
];

export default PLAYBOOK_MOVES_B;
