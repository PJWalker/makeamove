/* Playbook-specific option lists and shared types for Masks playbooks. */

export type LabelId = "danger" | "freak" | "mundane" | "savior" | "superior";

export interface PlaybookDef {
  id: string;
  name: string;
  tagline: string;
  labels: Record<LabelId, number>;
  look: string[];
  abilitiesPrompt: string;
  abilities: string[];
  momentOfTruth: string;
  teamMoves: { celebration: string; vulnerability: string };
  backstory: string[];
  whenTeamCameTogether: string;
  relationships: string[];
  influence: string;
  startingMovesNote: string;
  requiredMoves?: string[];
  advancements: string[];
  majorAdvancements: string[];
}

export const COMMON_MAJOR_ADVANCEMENTS = [
  "Unlock your Moment of Truth after it’s been used once",
  "Change playbooks",
  "Take an adult move (1)",
  "Take an adult move (2)",
  "Lock a Label, and add +1 to a Label of your choice",
  "Retire from the life or become a paragon of the city",
];

export const BEACON_DRIVES: readonly string[] = [
  "Lead the team successfully in battle",
  "Kiss someone dangerous",
  "Punch someone you probably shouldn’t",
  "Help a teammate when they most need you",
  "Take down a threat all on your own",
  "Outperform an adult hero",
  "Pull off a ridiculous stunt",
  "Save a teammate’s life",
  "Get drunk or high with a teammate",
  "Drive a fantastical vehicle",
  "Get a new costume",
  "Get a new hero name",
  "Earn the respect of a hero you admire",
  "Make out with a teammate",
  "Punch out a teammate",
  "Break up with someone",
  "Stop a fight with calm words",
  "Tell someone your true feelings for them",
  "Travel to an incredible place (or time)",
  "Reject someone who tells you “you shouldn’t be here”",
];

export const BULL_HEART_ROLES: readonly { id: string; name: string; text: string }[] = [
  {
    id: "defender",
    name: "Defender",
    text: "When you leap to defend your love or rival in battle, roll + Danger instead of + Savior to defend them.",
  },
  {
    id: "friend",
    name: "Friend",
    text: "When you comfort or support your love or rival, mark potential on a hit. When your love or rival comforts or supports you, mark potential when they roll a hit.",
  },
  {
    id: "listener",
    name: "Listener",
    text: "When you pierce the mask of your love or rival, you can always let them ask you a question to ask them an additional question in turn, even on a miss. These additional questions do not have to be on the list.",
  },
  {
    id: "enabler",
    name: "Enabler",
    text: "When you provoke your love or rival, roll + Danger if you are trying to provoke them to rash or poorly thought out action.",
  },
];

export const DOOM_TRIGGERS: readonly string[] = [
  "Overexerting yourself",
  "Injuring innocents",
  "Facing danger alone",
  "Frightening loved ones",
  "Showing mercy",
  "Talking about it openly",
];

export const SANCTUARY_FEATURES: readonly string[] = [
  "An aide or assistant",
  "Locks and traps",
  "A library of valuable tomes",
  "A scattering of ancient relics",
  "A teleportal",
  "A containment system",
  "A powerful computer",
  "Useful tools",
  "A meditation space",
  "A power battery",
  "A power enhancement system",
  "Healing equipment",
  "Art, music, and food",
];

export const SANCTUARY_DOWNSIDES: readonly string[] = [
  "Difficult to access",
  "Draws dangerous attention",
  "Location known to many",
  "Easily damaged or tampered with",
  "Tied intricately to your doom",
];

export const JANUS_OBLIGATIONS: readonly { group: string; options: string[] }[] = [
  {
    group: "Jobs",
    options: [
      "Barista",
      "Intern",
      "Host/ess",
      "Salesperson",
      "Delivery person",
      "Fast-food worker",
      "Babysitter",
      "Dishwasher",
      "Tech support",
      "Waitress/er",
    ],
  },
  {
    group: "School",
    options: [
      "Schoolwork",
      "Athletic team",
      "Chess club",
      "Photography club",
      "Student government",
    ],
  },
  {
    group: "Home",
    options: ["Caring for someone", "Household chores", "Paying bills", "Surrogate parenting"],
  },
  {
    group: "Social",
    options: ["Significant other", "Best friend", "Popularity", "Close relative", "Coach/teacher"],
  },
];

export const PROTEGE_RESOURCES: readonly string[] = [
  "A hidden base",
  "A vehicle",
  "A supercomputer",
  "Communicators",
  "Surveillance equipment",
  "False identities",
  "Badges of authority",
  "A chem lab",
  "A med lab",
  "A teleportal",
  "A weapon of last resort",
  "Security systems",
  "Simple robots",
];
