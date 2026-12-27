import { isString } from "../../lib/guards";
import { COMMON_MAJOR_ADVANCEMENTS } from "./playbookOptions";
import type { LabelId, PlaybookDef } from "./playbookOptions";
import MORE_PLAYBOOKS from "./playbooksMore";

export type { LabelId, PlaybookDef } from "./playbookOptions";

/*
 * The ten core playbooks of Masks: A New Generation (Brendan Conway,
 * Magpie Games). Labels, looks, abilities, Moment of Truth, Team Moves,
 * backstory prompts, relationships, Influence, advancements, and
 * playbook-specific extras.
 */

export const LABELS: readonly { id: LabelId; name: string; abbr: string }[] = [
  { id: "danger", name: "Danger", abbr: "DGR" },
  { id: "freak", name: "Freak", abbr: "FRK" },
  { id: "savior", name: "Savior", abbr: "SVR" },
  { id: "superior", name: "Superior", abbr: "SUP" },
  { id: "mundane", name: "Mundane", abbr: "MND" },
];

export type ConditionId = "afraid" | "angry" | "guilty" | "hopeless" | "insecure";

export interface MasksConditionInfo {
  id: ConditionId;
  name: string;
  penalty: string;
  clearAction: string;
  moves: string[];
  colour: string;
  villainMoves: string[];
}

export const CONDITIONS: readonly MasksConditionInfo[] = [
  {
    id: "afraid",
    name: "Afraid",
    penalty: "-2 to directly engage a threat",
    clearAction: "Run from something difficult",
    moves: ["directly-engage-a-threat"],
    colour: "#7c6ae6",
    villainMoves: [
      "Hide out of harm’s way",
      "Flee from danger or difficulty",
      "Lash out without thought at a threat",
      "Plead for mercy",
      "Throw up blocks and walls",
    ],
  },
  {
    id: "angry",
    name: "Angry",
    penalty: "-2 to comfort or support or pierce the mask",
    clearAction: "Hurt someone or break something important",
    moves: ["comfort-or-support", "pierce-the-mask"],
    colour: "#d94b4b",
    villainMoves: [
      "Vent through unthinking violence",
      "Break the environment",
      "Shut down conversation",
      "Lash out at any vulnerability",
      "Escalate the situation dangerously",
    ],
  },
  {
    id: "guilty",
    name: "Guilty",
    penalty: "-2 to provoke someone or assess the situation",
    clearAction: "Make a sacrifice to absolve your guilt",
    moves: ["provoke-someone", "assess-the-situation"],
    colour: "#d9922b",
    villainMoves: [
      "Seek forgiveness",
      "Sacrifice anything or everything for redemption",
      "Turn to the unthinkable",
      "Implicate others in guilt",
      "Reveal the nature of their drive",
    ],
  },
  {
    id: "hopeless",
    name: "Hopeless",
    penalty: "-2 to unleash your powers",
    clearAction: "Fling yourself into easy relief",
    moves: ["unleash-your-powers"],
    colour: "#4c79c7",
    villainMoves: [
      "Give up without a fight",
      "Burn down the world around them",
      "Seek any light in the dark",
      "Undermine others’ beliefs",
      "Veer toward drastic and terrible action",
    ],
  },
  {
    id: "insecure",
    name: "Insecure",
    penalty: "-2 to defend someone or reject others’ influence",
    clearAction: "Take foolhardy action without talking to your team",
    moves: ["defend", "reject-influence"],
    colour: "#5fa378",
    villainMoves: [
      "Double down on broken plans or ideas",
      "Follow the lead of someone else",
      "Doubt and question their own allies and plans",
      "Admit wrongful action",
      "Recede into the background",
    ],
  },
];

const FIRST_PLAYBOOKS: readonly PlaybookDef[] = [
  {
    id: "beacon",
    name: "The Beacon",
    tagline:
      "You don’t have to do this. You’re out of your depth, with minor powers or just skill and gear — but this is awesome.",
    labels: { danger: -1, freak: -1, savior: 2, superior: 0, mundane: 2 },
    look: [
      "ambiguous, man, shifting, transgressing, woman",
      "Asian or South Asian, Black, Hispanic/Latino, Indigenous, Middle Eastern, White",
      "smiling face, naive face, average face, pretty face",
      "stylish clothing, comfortable clothing, simple clothing, casual clothing",
      "flashy costume, stylish costume, gaudy costume, iconic costume",
    ],
    abilitiesPrompt:
      "If you have superpowers, they’re pretty minor or not noticeable. If you have skills, you carry the necessary equipment. Choose two.",
    abilities: [
      "bow and trick arrows",
      "swords",
      "camouflage and stealth",
      "martial arts",
      "phasing",
      "acrobatics",
    ],
    momentOfTruth:
      "This is the moment when you show them exactly why you belong here. You do any one thing, take out any one enemy, no matter how insane, no matter how ridiculous, because that’s you. Their jaws are gonna drop when you’re done. Of course, pulling off a stunt like this tends to bring unwanted attention and a dangerous reputation…",
    teamMoves: {
      celebration:
        "When you share a triumphant celebration with someone, tell them how they’re awesome and add a Team to the pool. If they tell you how you’re awesome in return, add another Team to the pool.",
      vulnerability:
        "When you share a vulnerability or weakness with someone, ask them to confirm or deny that you should be here. If they confirm it, mark potential and give them Influence over you. If they deny it, mark Angry and shift one Label up and one Label down, your choice.",
    },
    backstory: [
      "How did you gain your skills?",
      "When did you first put on your costume?",
      "Who, outside of the team, thinks you shouldn’t be a superhero?",
      "Why do you try to be a hero?",
      "Why do you care about the team?",
    ],
    whenTeamCameTogether:
      "We found signs that this incident was just the start of something bigger. What were the signs?",
    relationships: [
      "___ is awesome, and you take every chance you get to hang out with them.",
      "You’ve got to prove yourself to ___ before you feel like a real hero.",
    ],
    influence: "You are so excited to be here. Give Influence over you to three of your teammates.",
    startingMovesNote: "Choose two Beacon moves.",
    advancements: [
      "Take another move from your playbook (1)",
      "Take another move from your playbook (2)",
      "Take a move from another playbook (1)",
      "Take a move from another playbook (2)",
      "Take a move from another playbook (3)",
      "Someone permanently loses Influence over you; add +1 to a Label",
      "Rearrange your Labels as you choose, and add +1 to a Label",
      "Unlock your Moment of Truth",
    ],
    majorAdvancements: COMMON_MAJOR_ADVANCEMENTS,
  },
  {
    id: "bull",
    name: "The Bull",
    tagline:
      "You’re big, strong, and tough — made into a perfect weapon, with a soft side only for the people you care about most.",
    labels: { danger: 2, freak: 1, savior: -1, superior: 1, mundane: -1 },
    look: [
      "ambiguous, man, shifting, transgressing, woman",
      "Asian or South Asian, Black, Hispanic/Latino, Indigenous, Middle Eastern, White",
      "calloused hands, dirty hands, inhuman hands, battered hands",
      "baggy clothing, ragged clothing, dirty clothing, casual clothing",
      "simple costume, memorable costume, over the top costume, no costume",
    ],
    abilitiesPrompt:
      "Someone or something changed you, made you into a perfect weapon: superhumanly tough, incredibly strong, and uniquely skilled at fighting. Decide how each of those abilities manifests.",
    abilities: ["superhumanly tough", "incredibly strong", "uniquely skilled at fighting"],
    momentOfTruth:
      "This is what you do best. You let loose, all the pent up strength and rage and glee, and you break whatever stands in your way. You are a walking demolition crew. What can stand up to you? Nothing. Not buildings. Not structures. Not enemies. Nothing. Of course, now the people who changed you know exactly where to find you…",
    teamMoves: {
      celebration:
        "When you share a triumphant celebration with someone, make them your love or rival immediately to mark potential. If they are already your love or rival, take Influence over them and mark potential.",
      vulnerability:
        "When you share a vulnerability or weakness with someone, give them Influence and hold 2. Spend that hold to help them as if it were Team in the pool.",
    },
    backstory: [
      "Who changed you?",
      "How did you escape from them?",
      "Who, outside the team, tries to take care of you now?",
      "Why do you try to be a hero?",
      "Why do you care about the team?",
    ],
    whenTeamCameTogether: "We defeated a dangerous enemy. Who or what was it?",
    relationships: [
      "___ is your love. You’ve opened up to them about the worst parts of your past.",
      "___ is your rival. They tried to control you at a crucial moment.",
    ],
    influence:
      "You’re selective about who you let in. Give your love and rival Influence over you, but that’s it.",
    startingMovesNote: "Choose two Bull moves.",
    advancements: [
      "Take another move from your playbook (1)",
      "Take another move from your playbook (2)",
      "Take a move from another playbook (1)",
      "Take a move from another playbook (2)",
      "Someone permanently loses Influence over you; add +1 to a Label",
      "Rearrange your Labels as you choose, and add +1 to a Label",
      "Unlock your Moment of Truth",
      "Choose another two roles for The Bull’s Heart",
    ],
    majorAdvancements: COMMON_MAJOR_ADVANCEMENTS,
  },
  {
    id: "delinquent",
    name: "The Delinquent",
    tagline:
      "You’ve got cool powers, and everyone keeps telling you how to use ’em. They need someone to give them trouble.",
    labels: { danger: 0, freak: 0, savior: -1, superior: 2, mundane: 1 },
    look: [
      "ambiguous, man, shifting, transgressing, woman",
      "Asian or South Asian, Black, Hispanic/Latino, Indigenous, Middle Eastern, White",
      "laughing eyes, jaded eyes, untrusting eyes, hateful eyes",
      "casual clothing, ragged clothing, rebellious clothing, garish clothing",
      "skimpy costume, showy costume, ridiculous costume, cheap costume, no costume",
    ],
    abilitiesPrompt: "Your powers are messy, deceiving, or frustrating. Choose two.",
    abilities: [
      "teleportation",
      "tricks/illusions",
      "gadgetry and hacking",
      "psychic weapons",
      "emotion control",
      "power negation",
    ],
    momentOfTruth:
      "This is when you show them what you really are. Whether you’re the hero underneath the rebel facade… or the one who can make the hard choices heroes can’t make. You do whatever it takes to show that truth, whether it’s saving the day from a terrible villain or stopping a bad guy once and for all. Of course, once you’ve shown what you really are, there’s no going back to playing the clown…",
    teamMoves: {
      celebration:
        "When you share a triumphant celebration with someone, ask them if they think you’re cool. If they say yes, give them Influence and take Influence over them. If they say no, mark a condition or spurn them immediately. If they’re a teammate, then either way, add a Team to the pool.",
      vulnerability:
        "When you share a vulnerability or weakness with someone, give them Influence over you, and ask them who they’d like you to be. Mark potential if you show them that person. If they’re a teammate, add a Team to the pool no matter what.",
    },
    backstory: [
      "How did you get your powers?",
      "What do you do for fun?",
      "Who, outside the team, thinks better of you than you do?",
      "Why do you try to be a hero?",
      "Why do you care about the team?",
    ],
    whenTeamCameTogether:
      "We totally broke some major rules to win the fight. What rules did we break? Whose rules were they?",
    relationships: [
      "You keep trying to impress ___ with your antics.",
      "You and ___ pulled an awesome (if illegal) stunt together.",
    ],
    influence: "You care way more than you let on. Give three teammates Influence over you.",
    startingMovesNote: "Choose three Delinquent moves.",
    advancements: [
      "Take another move from your playbook (1)",
      "Take another move from your playbook (2)",
      "Take a move from another playbook (1)",
      "Take a move from another playbook (2)",
      "Someone permanently loses Influence over you; add +1 to a Label",
      "Rearrange your Labels as you choose, and add +1 to a Label",
      "Unlock your Moment of Truth",
      "Add +1 to any two Labels",
    ],
    majorAdvancements: COMMON_MAJOR_ADVANCEMENTS,
  },
  {
    id: "doomed",
    name: "The Doomed",
    tagline:
      "Something about your powers dooms you. Until your doom comes, you’ve got a nemesis to fight and a world to save.",
    labels: { danger: 1, freak: 1, savior: 1, superior: -1, mundane: 0 },
    look: [
      "ambiguous, man, shifting, transgressing, woman",
      "Asian or South Asian, Black, Hispanic/Latino, Indigenous, Middle Eastern, White",
      "haunted eyes, angry eyes, empty eyes, steely eyes",
      "unassuming clothing, medical clothing, official clothing, adaptive clothing",
      "no costume, adaptive costume, medical costume, grim costume, containment suit",
    ],
    abilitiesPrompt:
      "Your powers are tied into your doom; think about the nature of your doom when you choose them. Choose up to three.",
    abilities: [
      "telekinesis",
      "body transmutation",
      "memory manipulation",
      "superhuman strength and speed",
      "psychic constructs",
      "vitality absorption",
    ],
    momentOfTruth:
      "The prickly tingling fear of your doom, always in your head—it holds you back most of the time. But right here, right now? It gives you the confidence to do anything. After all, what’s the worst that could happen? Is it worse than your doom? Do impossible things. Do anything. But mark a doomsign after you’re finished.",
    teamMoves: {
      celebration:
        "When you share a triumphant celebration with someone, give them Influence over you and spend 1 Team from the pool to clear one box on your doom track.",
      vulnerability:
        "When you share a vulnerability or weakness with someone, give them Influence over you and ask if they honestly think there’s hope for you. If they say yes, mark potential or clear one box of your doom track. If they say no, mark a condition or mark your doom track.",
    },
    backstory: [
      "When did you first learn of your doom?",
      "Where did you get your sanctuary?",
      "Why do you oppose your nemesis?",
      "Who, outside of the team, is crucial to defeating your nemesis?",
      "Why does the team matter to you?",
    ],
    whenTeamCameTogether: "We paid a high cost for victory. What was it?",
    relationships: [
      "You told ___ all about your doom and the danger you’re in.",
      "You’d love to kiss ___ before your doom comes.",
    ],
    influence:
      "These people matter for what you need to do. Give Influence to two of your teammates.",
    startingMovesNote:
      "Choose one Doomsign you already hold at character creation, plus Sanctuary.",
    requiredMoves: ["doomed-sanctuary"],
    advancements: [
      "Take a move from another playbook (1)",
      "Take a move from another playbook (2)",
      "Take a move from another playbook (3)",
      "Someone permanently loses Influence over you; add +1 to a Label",
      "Rearrange your Labels as you choose, and add +1 to a Label",
      "Unlock your Moment of Truth",
      "Clear a doomsign; you lose access to that move for now",
      "Get burn and three flares (from the Nova’s playbook)",
    ],
    majorAdvancements: [
      "Unlock your Moment of Truth after you’ve used it once",
      "Confront your doom on your terms; if you survive, change playbooks",
      "Take an adult move (1)",
      "Take an adult move (2)",
      "Lock a Label, and add +1 to a Label of your choice",
      "Become a paragon of the city for however long you have left",
    ],
  },
  {
    id: "janus",
    name: "The Janus",
    tagline:
      "Wake up. School. Work. Homework. Repeat. Until you put on the mask — and then, you can be someone else: a hero.",
    labels: { danger: 0, freak: -1, savior: 0, superior: 0, mundane: 3 },
    look: [
      "ambiguous, man, shifting, transgressing, woman",
      "Asian or South Asian, Black, Hispanic/Latino, Indigenous, Middle Eastern, White",
      "boring clothing, elegant clothing, formal clothing, upscale clothing",
      "iconic costume, concealing costume, distracting costume, flashy costume",
      "featureless mask, helmet, character mask, small mask, hood, full disguise",
    ],
    abilitiesPrompt:
      "Your appearance is unchanged by your abilities, and you can keep your powers hidden. You have heightened physical abilities (strength, agility, toughness), and choose two unique abilities:",
    abilities: [
      "rodent/insect control",
      "bone generation, venom, or webs",
      "energy absorption",
      "supernatural senses",
      "impossible mobility",
      "substance mimicry",
    ],
    momentOfTruth:
      "The mask is a lie, and some piece of you has always known that. Doesn’t matter if others can see it. You’re the one that can do the impossible. Mask off. Costume on. And you’re going to save the damn day. Of course, you better hope nobody nasty is watching…",
    teamMoves: {
      celebration:
        "When you share a triumphant celebration with someone, ask them if they see you as the person wearing the mask or the person underneath. If the former, mark potential and clear a condition. If the latter, take Influence over them if you reveal yourself.",
      vulnerability:
        "When you share a vulnerability or weakness with someone, tell them a secret about who you really are. Give them Influence, and shift your Mundane up and your mask’s Label down.",
    },
    backstory: [
      "When did you first put on the mask? Why?",
      "Why do you keep a secret identity?",
      "Who, outside of the team, knows about your dual identity?",
      "Who thinks the worst of your masked identity?",
      "Why do you care about the team?",
    ],
    whenTeamCameTogether:
      "We saved the life of someone important, either to the city or to us. Who was it? Why are they important?",
    relationships: [
      "___ knew you from your civilian life first.",
      "You refused to tell ___ your secret identity when they asked.",
    ],
    influence:
      "You look up to your teammates; they seem to have this superhero thing figured out. Give two of them Influence over you.",
    startingMovesNote: "You start with The Mask, Secret Identity, and two other Janus moves.",
    requiredMoves: ["janus-the-mask", "janus-secret-identity"],
    advancements: [
      "Take another move from your playbook (1)",
      "Take another move from your playbook (2)",
      "Take a move from another playbook (1)",
      "Take a move from another playbook (2)",
      "Someone permanently loses Influence over you; add +1 to a Label",
      "Change your mask’s Label; add +1 to your mask’s new Label",
      "Unlock your Moment of Truth",
      "Take drives from the Beacon’s playbook",
    ],
    majorAdvancements: COMMON_MAJOR_ADVANCEMENTS,
  },
];

export const PLAYBOOKS: readonly PlaybookDef[] = [...FIRST_PLAYBOOKS, ...MORE_PLAYBOOKS];

export const playbookById = (id: unknown): PlaybookDef | undefined =>
  isString(id) ? PLAYBOOKS.find((p) => p.id === id) : undefined;
