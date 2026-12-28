import { describe, expect, it } from "vite-plus/test";
import { checkSystem, getSystem, listSystems } from "..";
import { derive } from "../../features/characters/store";
import type { CharacterView } from "../../features/characters/types";
import { asksFirst, performMove, planMove } from "../../features/characters/moves";
import { ruleStartingScores } from "../../features/characters/creation";
import { plainText } from "../../data/richText";
import masks from "../masks";
import { advanceItems } from "../masks/advances";
import { CONDITIONS, LABELS, PLAYBOOKS } from "../masks/playbooks";

const hero = (over: Partial<CharacterView> = {}): CharacterView => ({
  id: "hero-1",
  kind: "pc",
  name: "Spark",
  owner: "me",
  scores: { danger: -1, freak: -1, savior: 2, superior: 0, mundane: 2 },
  data: { classId: "beacon", potential: 0 },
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

  it("draws no bar on a token, and names Labels in full", () => {
    const pc = hero({ conditions: ["angry"] });
    expect(masks.tokenStats(pc, derive(pc, masks))).toEqual([]);
    expect(masks.stats.map((stat) => stat.abbr)).toEqual(LABELS.map((label) => label.name));
  });

  it("gives a hero only their own playbook's team moves", () => {
    const beacon = hero();
    const team = masks
      .actionsFor(beacon, derive(beacon, masks))
      .filter((move) => move.category === "team");
    expect(team.map((move) => move.id)).toEqual(["beacon-celebration", "beacon-vulnerability"]);
  });

  it("lists a move's choices in its text, and with each result that offers them", () => {
    const provoke = masks.actions.find((a) => a.id === "provoke-someone")!;
    const [step] = provoke.steps;
    const outcomes = step?.kind === "check" ? step.outcomes : {};
    const npc = "• they err: you gain a critical opportunity";
    const pc = "• if they do it, add a Team to the pool";
    expect(plainText(provoke.text).split("\n")).toEqual(expect.arrayContaining([npc, pc]));
    expect(plainText(outcomes["strong"])).toContain(pc);
    expect(plainText(outcomes["strong"])).not.toContain(npc);
    expect(plainText(outcomes["weak"])).toContain(npc);
    expect(plainText(outcomes["miss"])).toBe("The GM makes a move.");
  });

  it("adds chosen bonus tokens to a roll, using up only the single-use ones", () => {
    const helped = hero({
      bonusTokens: [
        { id: "a", label: "Good plan", value: 1, uses: "once" },
        { id: "b", label: "Mentor's advice", value: 2, uses: "many" },
        { id: "c", label: "Unused", value: 1, uses: "once" },
      ],
    });
    const derived = derive(helped, masks);
    const move = masks.actions.find((a) => a.id === "unleash-your-powers")!;
    expect(asksFirst(masks, move, helped)).toBe(true);
    expect(asksFirst(masks, move, hero())).toBe(false);
    const made = performMove(masks, move, helped, derived, { bonusTokens: ["a", "b"] }, dice(3, 4));
    expect(made.roll?.formula).toBe("2d6-1[Freak]+1[Good plan]+2[Mentor's advice]");
    expect(made.roll?.total).toBe(9);
    expect(made.spentTokens).toEqual(["a"]);
  });

  it("gives every advance and checklist item an id of its own", () => {
    for (const playbook of PLAYBOOKS) {
      const ids = advanceItems([...playbook.advancements, ...playbook.majorAdvancements]).map(
        (item) => item.id,
      );
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("includes GM reference sections and all five conditions", () => {
    expect(CONDITIONS).toHaveLength(5);
    expect(masks.gmReference?.length).toBeGreaterThanOrEqual(6);
    expect(masks.library?.map((c) => c.id)).toContain("playbooks");
  });
});
