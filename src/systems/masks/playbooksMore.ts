import { COMMON_MAJOR_ADVANCEMENTS } from "./playbookOptions";
import type { PlaybookDef } from "./playbookOptions";

const MORE_PLAYBOOKS: readonly PlaybookDef[] = [
  {
    id: "legacy",
    name: "The Legacy",
    tagline:
      "You’re the latest in a storied heroic lineage. Everybody is watching and waiting to see if you can uphold that tradition.",
    labels: { danger: -1, freak: 0, savior: 2, superior: 0, mundane: 1 },
    look: [
      "ambiguous, man, shifting, transgressing, woman",
      "Asian or South Asian, Black, Hispanic/Latino, Indigenous, Middle Eastern, White",
      "comfortable clothing, school uniform, traditional clothing, trendy clothing",
      "modern costume, traditional costume, unique costume, predecessor’s costume",
      "animal insignia, letter insignia, simple symbol insignia, no insignia",
    ],
    abilitiesPrompt:
      "You have powers that match your general line. Choose one suite of powers, but pick two powers that you don’t have from your suite:",
    abilities: [
      "super strength, invincibility, eye beams, flight, super senses",
      "super speed, regeneration, phasing, speed-reading/learning, air manipulation",
      "athletic perfection, Holmesian deduction, gadgetry, intimidation, fearsome reputation",
      "divine armor, magic weaponry, mythic might, legendary speed, god-like beauty",
      "shadow control, shadow portals, mind-clouding, shadow cloak stealth, shadow senses",
    ],
    momentOfTruth:
      "This is the moment when you prove how much the mantle belongs to you. You seize control of all your powers, and you defeat even impossible odds to prove you are worthy of the name you carry. You accomplish feats even your predecessors couldn’t do. Of course, after you prove something like that, you can expect still more responsibilities to be placed on your shoulders…",
    teamMoves: {
      celebration:
        "When you share a triumphant celebration with someone, tell them whether you see them as an equal. If you do, give them Influence over you and mark potential. If you don’t, shift Superior up and any other Label down.",
      vulnerability:
        "When you share a vulnerability or weakness with someone, tell them a secret about your legacy (including your own true feelings about it) to clear a condition and give them Influence over you.",
    },
    backstory: [
      "When did you officially become a part of your legacy?",
      "What’s the greatest accomplishment of your legacy?",
      "How does the public perceive your legacy?",
      "How does your legacy tie into your reasons for being a hero?",
      "Why do you care about the team?",
    ],
    whenTeamCameTogether:
      "All things considered, we did well and impressed an established hero. Who was it?",
    relationships: [
      "You once got caught doing something that shames your legacy with ___.",
      "You trust ___ and told them an important secret of your legacy.",
    ],
    influence:
      "You’re a part of this team, for better or worse, and you care what they think. Give Influence to all of your teammates.",
    startingMovesNote: "Choose two Legacy moves (plus your Legacy check).",
    requiredMoves: ["legacy-time-passes"],
    advancements: [
      "Take another move from your playbook (1)",
      "Take another move from your playbook (2)",
      "Take a move from another playbook",
      "Someone permanently loses Influence over you; add +1 to a Label",
      "Rearrange your Labels as you choose, and add +1 to a Label",
      "Unlock your Moment of Truth",
      "Take a Sanctuary from the Doomed playbook",
      "Unlock the remaining two powers of your suite",
    ],
    majorAdvancements: COMMON_MAJOR_ADVANCEMENTS,
  },
  {
    id: "nova",
    name: "The Nova",
    tagline:
      "You’re a font of power. Unleash it and you can do miracles — lose control for even a second, and other people get hurt.",
    labels: { danger: 1, freak: 2, savior: 0, superior: 0, mundane: -1 },
    look: [
      "ambiguous, man, shifting, transgressing, woman",
      "Asian or South Asian, Black, Hispanic/Latino, Indigenous, Middle Eastern, White",
      "glowing skin, inorganic skin, marked skin, normal skin",
      "fashionable clothing, casual clothing, formal clothing, dark clothing",
      "colorful costume, uniform costume, mythological costume, fantastical costume, no costume",
    ],
    abilitiesPrompt:
      "You can fundamentally control the world around you. Choose one option from the list as the broad base of your control.",
    abilities: [
      "telekinesis and telepathy",
      "sorcery",
      "biokinesis",
      "elemental control",
      "gravity manipulation",
      "cosmic energies",
    ],
    momentOfTruth:
      "Your mind’s eye opens, and you can see the world around you like never before. You can control it, at will, with ease. Of course, warping reality tends to have ramifications down the line, but in your moment of godhood… how could you possibly be worried?",
    teamMoves: {
      celebration:
        "When you share a triumphant celebration with someone, ask them if there is any fear in their eyes when they look at you. If they say no, take +1 forward and mark potential. If they say yes, immediately shift your Danger up and Savior down.",
      vulnerability:
        "When you share a vulnerability or weakness with someone, tell them how they could stop you, if it came down to it. Give them Influence over you and clear a condition.",
    },
    backstory: [
      "When did you first use your powers?",
      "Who was the first person you accidentally hurt with your powers?",
      "Who, outside the team, helps you control your powers?",
      "Why do you continue to use your powers?",
      "Why do you care about the team?",
    ],
    whenTeamCameTogether:
      "We destroyed our surroundings in the fight. Where was it? What did we destroy?",
    relationships: [
      "You hang out all the time with ___ to blow off steam.",
      "You once hurt ___ when you lost control of your powers.",
    ],
    influence:
      "Choose your demeanor: happy facade (give Influence to three teammates) or locked down (give Influence to one teammate).",
    startingMovesNote: "You start with Burn and choose four Flares.",
    requiredMoves: ["nova-burn"],
    advancements: [
      "Take a move from another playbook (1)",
      "Take a move from another playbook (2)",
      "Someone permanently loses Influence over you; add +1 to a Label",
      "Rearrange your Labels as you choose, and add +1 to a Label",
      "Unlock your Moment of Truth",
      "Unlock three new flares (1)",
      "Unlock three new flares (2)",
      "Take The Bull’s Heart from the Bull playbook",
    ],
    majorAdvancements: COMMON_MAJOR_ADVANCEMENTS,
  },
  {
    id: "outsider",
    name: "The Outsider",
    tagline:
      "You’re not from here. Your home is full of beauty and wonder, yet there’s something human here you’re missing.",
    labels: { danger: -1, freak: 1, savior: 0, superior: 2, mundane: 0 },
    look: [
      "ambiguous, man, shifting, transgressing, woman",
      "strange body, animalistic body, neon body, human body",
      "glowing eyes, animalistic eyes, metallic eyes, bizarre eyes",
      "flashy clothing, mismatched clothing, average clothing, no human clothing",
      "your people’s uniform, your station’s costume, practical costume, humanizing costume, no costume",
    ],
    abilitiesPrompt: "You can fly, and you’re pretty tough. Choose any two of the following:",
    abilities: [
      "density control",
      "heliokinesis",
      "stunning beauty or pheromones",
      "radical shapeshifting",
      "alien weaponry",
      "telepathy and mind blasts",
    ],
    momentOfTruth:
      "You embrace your home and call them for aid. They will answer your call—in force!—arriving exactly when you need them to turn the tide. They fight and serve you for the rest of the battle. Of course, when all is said and done… they’d probably like to take you home with them. You did, after all, just prove yourself worthy.",
    teamMoves: {
      celebration:
        "When you share a triumphant celebration with someone, take Influence over them if you show them meaningful affection, physical or emotional. They decide if it’s meaningful.",
      vulnerability:
        "When you share a vulnerability or weakness with someone, they tell you what you should do to fit in more. Take +1 forward to do it, and mark potential if you do.",
    },
    backstory: [
      "Where do you come from?",
      "Why did you come to Earth?",
      "Why do you want to stay here (for now at least)?",
      "Why do your people want you to come home?",
      "Why do you care about the team?",
    ],
    whenTeamCameTogether: "We didn’t trust each other at first, but that changed. How? Why?",
    relationships: [
      "You’ve been learning about Earth by spending time with ___.",
      "You have a crush on ___ but you keep it under wraps.",
    ],
    influence:
      "Choose your demeanor: haughty (give no one Influence) or cheerful (give everyone Influence over you).",
    startingMovesNote: "Choose three Outsider moves.",
    advancements: [
      "Take another move from your playbook (1)",
      "Take another move from your playbook (2)",
      "Take a move from another playbook",
      "Someone permanently loses Influence over you; add +1 to a Label",
      "Rearrange your Labels as you choose, and add +1 to a Label",
      "Unlock your Moment of Truth",
      "Choose two new abilities from any playbook as you come into your own",
      "You adopt a human life; take Secret Identity and The Mask from the Janus playbook",
    ],
    majorAdvancements: COMMON_MAJOR_ADVANCEMENTS,
  },
  {
    id: "protege",
    name: "The Protégé",
    tagline:
      "You proved yourself to an experienced hero. Now you have to decide: do you want to be them, or find your own path?",
    labels: { danger: -1, freak: 0, savior: 1, superior: 2, mundane: 0 },
    look: [
      "ambiguous, man, shifting, transgressing, woman",
      "Asian or South Asian, Black, Hispanic/Latino, Indigenous, Middle Eastern, White",
      "athletic body, compact body, lean body, muscular body",
      "school uniform, casual clothes, fashionable clothes, loose clothes",
      "colorful costume, mentor’s garb, protective wear, simple costume",
    ],
    abilitiesPrompt:
      "You are someone’s protégé. Pick one ability you both share and one ability for each of you that is uniquely yours:",
    abilities: [
      "superhuman physique",
      "weapons and gadgets",
      "stealth",
      "detective skills",
      "hacking",
      "power mimicry",
      "body elasticity",
      "powerful armor",
      "telepathy/telekinesis",
      "intimidation and fear",
      "impossible fighting skills",
      "elemental control",
    ],
    momentOfTruth:
      "The moment that you show who you really are: your mentor, or something different. You can do whatever your mentor could do and more. You can do the incredible, even the things they always failed to accomplish. Of course, they’re not going to see you the same way, no matter which path you choose…",
    teamMoves: {
      celebration:
        "When you share a triumphant celebration with someone, ask them if you’ve been a good leader or effective teammate. If they say yes, your mentor loses Influence over you and you mark potential. If they say no, your mentor gains Influence over you, and you take +1 forward on using the Label your mentor embodies.",
      vulnerability:
        "When you share a vulnerability or weakness with someone, tell them a secret about your mentor (including your feelings towards them). Give them Influence over you and add 1 Team to the pool.",
    },
    backstory: [
      "How did you first meet your mentor?",
      "When and why did you choose to train with them?",
      "Why did they agree to train you?",
      "Who else, outside of the team, knows about your training?",
      "Why do you care about the team?",
    ],
    whenTeamCameTogether:
      "We stuck together after all was said and done. Why? How’d we keep in contact?",
    relationships: [
      "You and ___ teamed up a few times before the rest of you came together.",
      "Your mentor is cautious; they asked you to keep an eye on ___.",
    ],
    influence:
      "Choose your demeanor: playful (give Influence to two teammates) or business (give Influence to no teammates).",
    startingMovesNote: "Choose three Protégé moves.",
    advancements: [
      "Take another move from your playbook (1)",
      "Take another move from your playbook (2)",
      "Take a move from another playbook",
      "Someone permanently loses Influence over you; add +1 to a Label",
      "Rearrange your Labels as you choose, and add +1 to a Label",
      "Unlock your Moment of Truth",
      "Add +2 to the Label your mentor embodies or denies",
      "Choose up to four more resources from your mentor",
    ],
    majorAdvancements: COMMON_MAJOR_ADVANCEMENTS,
  },
  {
    id: "transformed",
    name: "The Transformed",
    tagline:
      "You can recall a time not too long ago when you looked normal — when no one thought of you as a monster.",
    labels: { danger: 1, freak: 3, savior: 0, superior: -1, mundane: -1 },
    look: [
      "ambiguous, man, shifting, transgressing, woman",
      "Asian or South Asian, Black, Hispanic/Latino, Indigenous, Middle Eastern, White",
      "strange eyes, upsetting eyes, piercing eyes, human eyes",
      "metallic flesh, scaled flesh, alien flesh, plated flesh, untouchable flesh, mottled flesh",
      "terrifying costume, strange costume, unnerving costume, no costume",
    ],
    abilitiesPrompt:
      "You appear obviously and clearly monstrous, and your powers are tied to your appearance. Choose two, and describe how they make you grotesque.",
    abilities: [
      "impenetrable armor",
      "inhuman might",
      "plant affinity",
      "superhuman senses",
      "technopathy",
      "transmuting flesh",
    ],
    momentOfTruth:
      "It’s so easy to forget that you’re not your body, and you’re not the voice in your head—you’re both. Be the monster, and save them anyway. Smash down walls, and speak softly. Because when you embrace it, you can do anything. Of course, putting on a display like this is sure to rile up those who see only the monster when they look at you…",
    teamMoves: {
      celebration:
        "When you share a triumphant celebration with someone, clear one condition if they treat you like a perfectly normal person and mark potential if they praise your power or abilities.",
      vulnerability:
        "When you share a vulnerability or weakness with someone, ask them if they think you’re losing or gaining humanity. If they say losing, mark a condition and mark potential. If they say gaining, clear a condition and shift Mundane up and any other Label down.",
    },
    backstory: [
      "Who were you before?",
      "When did you change? What caused it?",
      "Who, outside of the team, is helping you understand your new body?",
      "Why don’t you just try to hide yourself away?",
      "Why do you care about the team?",
    ],
    whenTeamCameTogether:
      "We drew attention and ire from plenty during the fight. One important person in particular now hates and fears us. Who is it?",
    relationships: [
      "___ comforted you when you were at your lowest.",
      "___ knew you before you changed.",
    ],
    influence:
      "You try not to care what other people think, even if you can’t shut everyone out. Give Influence to one teammate.",
    startingMovesNote: "Choose three Transformed moves.",
    advancements: [
      "Take another move from your playbook (1)",
      "Take another move from your playbook (2)",
      "Take a move from another playbook",
      "Take a doom, doomtrack, and doomsigns from the Doomed playbook",
      "Someone permanently loses Influence over you; add +1 to a Label",
      "Rearrange your Labels as you choose, and add +1 to a Label",
      "Unlock your Moment of Truth",
      "Mutate further and reveal another two new abilities (chosen from any playbook)",
    ],
    majorAdvancements: COMMON_MAJOR_ADVANCEMENTS,
  },
];

export default MORE_PLAYBOOKS;
