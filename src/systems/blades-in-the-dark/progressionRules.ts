//@ backend dafny
/*
 * Pure progression rules for Blades in the Dark (progression.ts): attribute
 * advancement, crew upgrade purchases, tier costs, and hold/tier advancement.
 * Proved with LemmaScript.
 */
/* eslint-disable @typescript-eslint/no-magic-numbers */

export interface AttributeAdvanceResult {
  score: number;
  xp: number;
}

/** Advance an action rating when attribute XP reaches 6 and rating is below cap (3, or 4 with mastery). */
export function stepAttributeAdvance(
  xp: number,
  score: number,
  mastery: boolean,
): AttributeAdvanceResult | null {
  //@ verify
  //@ requires xp >= 0 && score >= 0
  //@ ensures \result === null <==> xp < 6 || score >= (mastery ? 4 : 3)
  //@ ensures \result !== null ==> \result.xp === 0 && \result.score === score + 1 && \result.score <= (mastery ? 4 : 3)
  const cap = mastery ? 4 : 3;
  if (xp < 6 || score >= cap) return null;
  return { score: score + 1, xp: 0 };
}

/** Upgrade point cost for a Blades crew upgrade. */
export function crewUpgradeCost(upgrade: string): number {
  //@ verify
  //@ ensures \result === 1 || \result === 2 || \result === 4
  //@ ensures upgrade === "mastery" <==> \result === 4
  //@ ensures upgrade === "cohort" <==> \result === 2
  if (upgrade === "mastery") return 4;
  if (upgrade === "cohort") return 2;
  return 1;
}

function hasUpgrade(owned: readonly string[], upgrade: string): boolean {
  //@ verify
  //@ ensures \result <==> exists(i, 0 <= i && i < owned.length && owned[i] === upgrade)
  let i = 0;
  while (i < owned.length) {
    //@ invariant 0 <= i && i <= owned.length
    //@ invariant forall(k, 0 <= k && k < i ==> owned[k] !== upgrade)
    //@ decreases owned.length - i
    if (owned[i] === upgrade) return true;
    i++;
  }
  return false;
}

export interface UpgradePurchaseResult {
  points: number;
  owned: string[];
}

/** Spend crew upgrade points to buy an unowned upgrade. */
export function stepCrewUpgrade(
  points: number,
  owned: readonly string[],
  upgrade: string,
): UpgradePurchaseResult | null {
  //@ verify
  //@ requires points >= 0
  //@ requires forall(i, forall(j, 0 <= i && i < j && j < owned.length ==> owned[i] !== owned[j]))
  //@ ensures \result === null <==> points < crewUpgradeCost(upgrade) || exists(i, 0 <= i && i < owned.length && owned[i] === upgrade)
  //@ ensures \result !== null ==> \result.points === points - crewUpgradeCost(upgrade) && \result.points >= 0
  //@ ensures \result !== null ==> \result.owned.length === owned.length + 1 && \result.owned[owned.length] === upgrade
  //@ ensures \result !== null ==> forall(i, forall(j, 0 <= i && i < j && j < \result.owned.length ==> \result.owned[i] !== \result.owned[j]))
  const cost = crewUpgradeCost(upgrade);
  if (hasUpgrade(owned, upgrade) || points < cost) return null;
  return { points: points - cost, owned: [...owned, upgrade] };
}

export interface TierCostInput {
  tier: number;
  turf: number;
  wanted: number;
  hasFiends: boolean;
  hasPatron: boolean;
}

export interface TierCost {
  rep: number;
  coin: number;
}

/** Rep and coin needed to advance hold or tier. */
export function computeCrewTierCost(input: TierCostInput): TierCost {
  //@ verify
  //@ requires input.tier >= 0
  //@ ensures \result.rep >= 6
  //@ ensures \result.coin === (input.tier + 1) * (input.hasPatron ? 4 : 8)
  //@ ensures \result.coin >= 4
  const wantedReduction = input.hasFiends ? input.wanted : 0;
  return {
    rep: Math.max(6, 12 - input.turf - wantedReduction),
    coin: (input.tier + 1) * (input.hasPatron ? 4 : 8),
  };
}

export type CrewHold = "strong" | "weak";

export interface CrewTierState {
  tier: number;
  hold: CrewHold;
  rep: number;
  coin: number;
}

/** Advance from weak to strong hold (spending rep), or from strong hold to the next tier (spending rep and coin). */
export function stepCrewTier(state: CrewTierState, cost: TierCost): CrewTierState | null {
  //@ verify
  //@ requires 0 <= state.tier && state.tier <= 4 && state.coin >= 0 && cost.rep >= 6 && cost.coin >= 0
  //@ ensures state.rep < cost.rep ==> \result === null
  //@ ensures state.hold === "weak" && state.rep >= cost.rep ==> \result !== null && \result.hold === "strong" && \result.tier === state.tier && \result.coin === state.coin && \result.rep === 0
  //@ ensures state.hold === "strong" && (state.coin < cost.coin || state.tier >= 4) ==> \result === null
  //@ ensures state.hold === "strong" && state.rep >= cost.rep && state.coin >= cost.coin && state.tier < 4 ==> \result !== null && \result.hold === "weak" && \result.tier === state.tier + 1 && \result.coin === state.coin - cost.coin && \result.rep === 0
  //@ ensures \result !== null ==> 0 <= \result.tier && \result.tier <= 4 && \result.coin >= 0 && \result.rep === 0
  const weak = state.hold === "weak";
  if (state.rep < cost.rep || (!weak && (state.coin < cost.coin || state.tier >= 4))) return null;
  return {
    rep: 0,
    hold: weak ? "strong" : "weak",
    tier: weak ? state.tier : state.tier + 1,
    coin: weak ? state.coin : state.coin - cost.coin,
  };
}
