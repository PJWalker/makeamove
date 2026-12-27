import { postNotice } from "../../features/chat/send";
import { isBoolean, isString, objectOf } from "../../lib/guards";
import { commaListOf, formatCommaList } from "../../lib/list";
import { getCharacter, setData, setScore } from "../../features/characters/api";
import { characterCommand } from "../../workspace/commands/characters";
import { signedStr as signedString } from "../../workspace/actionPresentation";
import { majorAdvanceIds } from "./advances";
import { LABELS, playbookById } from "./playbooks";
import { canAdvance, canTakeMajorAdvance, shiftLabel } from "./rules";

/*
 * Masks: A New Generation character commands: shifting Labels (bounds and
 * locks enforced by verified rules), locking a Label, and taking advances.
 */

/** Shift one Label a step up or down, and say so in the chat. Returns whether it moved. */
export const shiftOneLabel = characterCommand<
  { characterId: string; label: string; up: boolean },
  boolean
>({
  id: "masks.shiftLabel",
  params: objectOf({ characterId: isString, label: isString, up: isBoolean }),
  title: "Shift Label",
  run: ({ campaign }, { characterId, label, up }) => {
    const character = getCharacter(campaign, characterId);
    const name = LABELS.find((entry) => entry.id === label)?.name;
    if (!character || !name) return false;
    const value = character.scores[label] ?? 0;
    const locked = commaListOf(character.data["lockedLabels"]).includes(label);
    const balance = Number(character.data["labelBalance"] ?? 0);
    const next = shiftLabel({ value, balance }, up, locked);
    if (next.value === value) return false;
    setScore(campaign, characterId, label, next.value);
    setData(campaign, characterId, "labelBalance", next.balance);
    void postNotice(
      campaign,
      `${character.name} shifts ${name} ${up ? "up" : "down"} to ${signedString(next.value)}`,
    );
    return true;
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

/** Tick an advance on the playbook's list, spending full Potential, or untick it. */
export const toggleAdvance = characterCommand<{ characterId: string; advance: string }, boolean>({
  id: "masks.toggleAdvance",
  params: objectOf({ characterId: isString, advance: isString }),
  title: "Take Advance",
  run: ({ campaign }, { characterId, advance }) => {
    const character = getCharacter(campaign, characterId);
    const playbook = playbookById(character?.data["classId"]);
    if (!character || !playbook) return false;
    const taken = new Set(commaListOf(character.data["advancesTaken"]));
    if (taken.has(advance)) taken.delete(advance);
    else {
      if (majorAdvanceIds(playbook).has(advance) && !canTakeMajorAdvance(taken.size)) return false;
      taken.add(advance);
      if (canAdvance(Number(character.data["potential"] ?? 0)))
        setData(campaign, characterId, "potential", 0);
    }
    setData(campaign, characterId, "advancesTaken", formatCommaList([...taken]));
    return true;
  },
});

export const masksCommands = [shiftOneLabel, toggleLockLabel, toggleAdvance];
