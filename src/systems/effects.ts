import { applyModifyOp, compareEffectKeys } from "./effectOrder";
import type { Effect } from "./effectTypes";

/*
 * The effect resolver. A character's effective values are the base values
 * plus every active effect, applied in a fixed order so they never depend on
 * which peer computed them: by priority band, and inside a band set, then
 * add, then multiply, then min and max. Each change records its source, so
 * the sheet can explain a number.
 */

export interface EffectSource {
  /** Who it comes from, for the explanation: "Chainmail", "Fighter". */
  name: string;
  effects: Effect[];
}

export interface Resolved {
  values: Record<string, number>;
  /** Per path, a line for each source that changed it. */
  why: Record<string, string[]>;
  moves: string[];
  tags: string[];
  bonuses: { source: string; stat?: string; moves?: string[]; value: number }[];
}

export function resolveEffects(base: Record<string, number>, sources: EffectSource[]): Resolved {
  const values = { ...base };
  const why: Record<string, string[]> = {};
  const moves = new Set<string>();
  const tags = new Set<string>();
  const bonuses: Resolved["bonuses"] = [];

  type Module = Extract<Effect, { type: "modify" }> & {
    from: string;
    order: number;
  };
  const mods: Module[] = [];
  for (const s of sources) {
    for (const e of s.effects) {
      switch (e.type) {
        case "modify": {
          mods.push({ ...e, from: s.name, order: mods.length });
          break;
        }
        case "grantMove": {
          moves.add(e.move);
          break;
        }
        case "grantTag": {
          tags.add(e.tag);
          break;
        }
        default: {
          bonuses.push({
            source: s.name,
            ...(e.stat ? { stat: e.stat } : {}),
            ...(e.moves ? { moves: e.moves } : {}),
            value: e.value,
          });
        }
      }
    }
  }

  mods.sort((a, b) =>
    compareEffectKeys(
      { priority: a.priority ?? 0, op: a.op, order: a.order },
      { priority: b.priority ?? 0, op: b.op, order: b.order },
    ),
  );
  for (const m of mods) {
    const before = values[m.path] ?? 0;
    const after = applyModifyOp(before, m.op, m.value);
    values[m.path] = after;
    if (after !== before) (why[m.path] ??= []).push(`${m.from}: ${before} → ${after}`);
  }
  return { values, why, moves: [...moves], tags: [...tags], bonuses };
}
