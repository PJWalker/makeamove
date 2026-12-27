import { isString, objectOf } from "../../lib/guards";
import { commaListOf, formatCommaList } from "../../lib/list";
import { getCharacter, setData, setScore } from "../../features/characters/api";
import { characterCommand } from "../../workspace/commands/characters";
import { canAdvance, shiftLabel } from "./rules";

/*
 * Masks: A New Generation character commands: shifting Labels (with lock and
 * bound enforcement via verified rules), locking/unlocking a Label, and
 * spending 5 Potential to record an advance.
 */

export const shiftLabels = characterCommand<
  { characterId: string; up: string; down: string },
  { ok: boolean; markCondition: boolean }
>({
  id: "masks.shiftLabels",
  params: objectOf({ characterId: isString, up: isString, down: isString }),
  title: "Shift Labels",
  run: ({ campaign }, { characterId, up, down }) => {
    const character = getCharacter(campaign, characterId);
    if (!character) return { ok: false, markCondition: false };
    const locked = new Set(commaListOf(character.data["lockedLabels"]));
    const upVal = character.scores[up] ?? 0;
    const downVal = character.scores[down] ?? 0;
    const result = shiftLabel({
      upValue: upVal,
      downValue: downVal,
      upLocked: locked.has(up),
      downLocked: locked.has(down),
      sameLabel: up === down,
    });
    if (!result.ok) return { ok: false, markCondition: false };
    if (!result.markCondition) {
      setScore(campaign, characterId, up, result.upValue);
      setScore(campaign, characterId, down, result.downValue);
    }
    return { ok: true, markCondition: result.markCondition };
  },
});

export const toggleLockLabel = characterCommand<{ characterId: string; label: string }, boolean>({
  id: "masks.toggleLockLabel",
  params: objectOf({ characterId: isString, label: isString }),
  title: "Lock or Unlock Label",
  run: ({ campaign }, { characterId, label }) => {
    const character = getCharacter(campaign, characterId);
    if (!character) return false;
    const locked = new Set(commaListOf(character.data["lockedLabels"]));
    if (locked.has(label)) locked.delete(label);
    else locked.add(label);
    setData(campaign, characterId, "lockedLabels", formatCommaList([...locked]));
    return true;
  },
});

export const takeAdvance = characterCommand<{ characterId: string }, boolean>({
  id: "masks.takeAdvance",
  params: objectOf({ characterId: isString }),
  title: "Take Advance",
  run: ({ campaign }, { characterId }) => {
    const character = getCharacter(campaign, characterId);
    if (!character) return false;
    const potential = Number(character.data["potential"] ?? 0);
    if (!canAdvance(potential)) return false;
    const advances = Number(character.data["advances"] ?? 0);
    setData(campaign, characterId, "potential", 0);
    setData(campaign, characterId, "advances", advances + 1);
    return true;
  },
});

export const masksCommands = [shiftLabels, toggleLockLabel, takeAdvance];
