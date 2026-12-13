/*
 * Triangle Agency's nine Qualities, and the titles and Standing an Agent's
 * record earns them.
 */

export const QUALITIES = [
  {
    id: "attentiveness",
    name: "Attentiveness",
    text: "Showing attention to detail, understanding complicated information, discovering what someone is trying to hide.",
  },
  {
    id: "duplicity",
    name: "Duplicity",
    text: "Lying, convincing while unconvinced, supporting while internally unsupportive.",
  },
  {
    id: "dynamism",
    name: "Dynamism",
    text: "Aggressing, dominating, taking action, using force to get your point across.",
  },
  {
    id: "empathy",
    name: "Empathy",
    text: "Relating to others, expressing concern, finding weaknesses, connecting.",
  },
  {
    id: "initiative",
    name: "Initiative",
    text: "Forward thinking, moving quickly, handling things before they become a problem.",
  },
  {
    id: "persistence",
    name: "Persistence",
    text: "Refusing to back down, putting pressure on, overwhelming and irritating others into action.",
  },
  {
    id: "presence",
    name: "Presence",
    text: "Standing out in a crowd, commanding a group, inspiring, intimidating.",
  },
  {
    id: "professionalism",
    name: "Professionalism",
    text: "Showing poise under pressure, resisting distraction, interrupting mind-altering effects.",
  },
  {
    id: "subtlety",
    name: "Subtlety",
    text: "Working quietly, avoiding attention, acting with careful precision.",
  },
] as const;

/** The most Quality Assurances a Quality can hold. */
export const MAX_QA = 9;

/** The resource holding a Quality's current Quality Assurances. */
export const qaResource = (quality: string) => `qa-${quality}`;

/** Titles in order, one for every three boxes marked on the Competency track. */
const RANKS = [
  "Trainee",
  "Associate",
  "Sr. Associate",
  "Asst. Director",
  "Director",
  "Reg. Director",
  "Vice President",
  "Senior VP",
  "Executive VP",
  "Chair",
];
const BOXES_PER_RANK = 3;

/** Standing by career Demerits, from none to ten or more. */
export const STANDINGS = [
  "Good Standing",
  "Needs Improvement",
  "Needs Serious Improvement",
  "That Employee",
  "Alone at Lunch",
  "Target of Passive Aggression",
  "Disinvited to Parties",
  "We Had Such High Hopes For You",
  "There Is Still Time to Change",
  "Please Do Not Do This",
  "FROZEN YOGURT ROOM ACCESS REVOKED",
];

const clampIndex = (index: number, length: number) =>
  Math.max(0, Math.min(length - 1, Math.floor(index)));

/** The title an Agent holds with this many boxes marked on the Competency track. */
export const rankOf = (competency: number) =>
  RANKS[clampIndex(competency / BOXES_PER_RANK, RANKS.length)]!;

export const standingOf = (careerDemerits: number) =>
  STANDINGS[clampIndex(careerDemerits, STANDINGS.length)]!;
