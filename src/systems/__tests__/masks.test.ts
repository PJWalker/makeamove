import { describe, expect, it } from "vite-plus/test";
import { checkSystem, getSystem, listSystems } from "..";
import { derive } from "../../features/characters/store";
import type { CharacterView } from "../../features/characters/types";
import { performMove, planMove } from "../../features/characters/moves";
import { ruleStartingScores } from "../../features/characters/creation";
import masks from "../masks";
import { CONDITIONS, LABELS, PLAYBOOKS } from "../masks/playbooks";

const hero = (over: Partial<CharacterView> = {}): CharacterView => ({
  id: "hero-1",
  kind: "pc",
  name: "Spark",
  owner: "me",
  scores: { danger: -1, freak: -1, savior: 2, superior: 0, mundane: 2 },
  data: { classId: "beacon", potential: 0, advances: 0 },
  resources: {},
  conditions: [],
  durations: {},
  modifiers: {},
  fields: {},
  inventory: [],
  learned: [],
  ...over,
});

const dice = (...values: number[]) => {
  let index = 0;
  return () => values[index++ % values.length]!;
};

describe("Masks: A New Generation", () => {
  it("registers cleanly and passes system integrity checks", () => {
    expect(checkSystem(masks)).toEqual([]);
    expect(getSystem("masks").id).toBe("masks");
    expect(listSystems().some((s) => s.id === "masks")).toBe(true);
  });

  it("defines all ten core playbooks with starting Labels summing to +2", () => {
    expect(PLAYBOOKS).toHaveLength(10);
    for (const playbook of PLAYBOOKS) {
      const rule = masks.creation?.classScoreRules?.[playbook.id];
      expect(rule).toBeDefined();
      const start = ruleStartingScores(rule!, masks.stats);
      const sum = LABELS.reduce((total, label) => total + (start[label.id] ?? 0), 0);
      expect(sum).toBe(2);
    }
  });

  it("applies emotional condition -2 penalties to their specific moves", () => {
    const afraidHero = hero({ conditions: ["afraid"] });
    const derived = derive(afraidHero, masks);
    const engage = masks.actions.find((a) => a.id === "directly-engage-a-threat")!;
    const unleash = masks.actions.find((a) => a.id === "unleash-your-powers")!;

    expect(planMove(masks, engage, afraidHero, derived).formula).toContain("-2[Afraid]");
    expect(planMove(masks, unleash, afraidHero, derived).formula).not.toContain("Afraid");
  });

  it("rolls Take a Powerful Blow with conditions marked and offers Mark potential on a miss", () => {
    const batteredHero = hero({ conditions: ["afraid", "angry", "guilty"] });
    const derived = derive(batteredHero, masks);
    const blow = masks.actions.find((a) => a.id === "take-a-powerful-blow")!;

    expect(planMove(masks, blow, batteredHero, derived).formula).toContain("+3[Conditions]");
    const outcome = performMove(masks, blow, batteredHero, derived, {}, dice(1, 1));
    expect(outcome.result).toBe("miss");
    expect(outcome.suggestions.some((s) => s.id === "mark-potential")).toBe(true);
  });

  it("shows condition progress on PC and Villain tokens", () => {
    const pc = hero({ conditions: ["angry", "insecure"] });
    expect(masks.tokenStats(pc, derive(pc, masks))[0]).toMatchObject({
      id: "conditions",
      value: 2,
      max: 5,
    });

    const villain = hero({
      kind: "npc",
      data: { maxConditions: 3 },
      conditions: ["afraid"],
    });
    expect(masks.tokenStats(villain, derive(villain, masks))[0]).toMatchObject({
      id: "conditions",
      value: 1,
      max: 3,
    });
  });

  it("includes GM reference sections and all five conditions", () => {
    expect(CONDITIONS).toHaveLength(5);
    expect(masks.gmReference?.length).toBeGreaterThanOrEqual(6);
    expect(masks.library?.map((c) => c.id)).toContain("playbooks");
  });
});
