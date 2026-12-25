/* The conditions a token shows by its look, not just its pip. */

/** What a condition looks like on a token for as long as it lasts. */
export type ConditionLook =
  | "bleeding"
  | "blessed"
  | "burning"
  | "charmed"
  | "frightened"
  | "frozen"
  | "invisible"
  | "poisoned"
  | "rooted"
  | "sleeping"
  | "stunned";

/** Systems name their conditions as they like, so the look goes by what the name says. */
const LOOKS: readonly (readonly [RegExp, ConditionLook])[] = [
  [/poison|sicken|nause|disease/i, "poisoned"],
  [/burn|ablaze|on fire|ignit/i, "burning"],
  [/sleep|unconscious|knocked out/i, "sleeping"],
  [/stun|daze|incapacitat|confus|distract/i, "stunned"],
  [/froz|chill|paraly|petrif/i, "frozen"],
  [/restrain|grappl|root|entangl|webbed/i, "rooted"],
  [/charm|infatuat/i, "charmed"],
  [/frighten|scared|afraid|terrif/i, "frightened"],
  [/bleed/i, "bleeding"],
  [/invisib/i, "invisible"],
  [/bless|inspir/i, "blessed"],
];

/** The look of a condition by its name, if it has one. */
export const conditionLook = (name: string): ConditionLook | undefined =>
  LOOKS.find(([pattern]) => pattern.test(name))?.[1];
