import type { Campaign } from "../../campaign/campaign";
import { newId } from "../../lib/ids";
import { device } from "../../platform/device";
import { readRollState } from "../chat/rollState";
import { addToRoll, postNotice } from "../chat/send";
import type { ChatMessage } from "../chat/types";
import { signed } from "../dice/pool";
import { getCharacter } from "./queries";
import type { BonusToken } from "./types";

/*
 * Bonus tokens: labelled bonuses the GM hands to a character. Their player
 * adds one to a move as it's rolled (moves.ts), or to a roll already in the
 * chat; a single-use token is gone once it's added.
 */

/** How a token reads: "+1 Reading the room". */
export const bonusTokenName = ({ label, value }: Pick<BonusToken, "label" | "value">) =>
  `${signed(value)} ${label}`;

export const USES_LABEL: Record<BonusToken["uses"], string> = {
  once: "single use",
  many: "multi-use",
};

/** A label as a roll's formula can hold it: square brackets mark where labels start and end. */
const rollLabel = (label: string) => label.replaceAll(/[[\]]/g, "").trim() || "Bonus";

/** Hand a character a token, and say so in the chat. */
export function giveBonusToken(campaign: Campaign, id: string, token: Omit<BonusToken, "id">) {
  const name = campaign.characters.get(id)?.get("name");
  if (name === undefined || !Number.isInteger(token.value) || token.value === 0) return;
  const given = { ...token, label: rollLabel(token.label) };
  campaign.characters.get(id)?.ensure("bonusTokens").set(newId(), given);
  void postNotice(campaign, `${name} gets ${bonusTokenName(given)} (${USES_LABEL[given.uses]})`);
}

export function removeBonusToken(campaign: Campaign, id: string, token: string) {
  const held = campaign.characters.get(id)?.get("bonusTokens");
  held?.delete(token);
}

/** The character's latest roll in the chat: a move they made, or a roll by their player or this one. */
export function latestRoll(campaign: Campaign, id: string, owner: string): ChatMessage | undefined {
  return campaign.chat.messages.value.findLast((m) =>
    m.kind === "move"
      ? m.roll !== undefined && m.characterId === id
      : m.kind === "roll" && (m.author === device.value.id || m.author === owner),
  );
}

/** The roll a token would be added to: the character's latest, unless the token's already in it. */
export function rollForBonusToken(campaign: Campaign, id: string, token: string) {
  const c = getCharacter(campaign, id);
  const bonus = c?.bonusTokens?.find((held) => held.id === token);
  const m = c && latestRoll(campaign, id, c.owner);
  if (!bonus || !m || (m.kind !== "move" && m.kind !== "roll") || !m.roll) return undefined;
  const { roll } = readRollState(campaign.messageState, m.id, m.roll);
  return roll.terms.some((term) => term.label === bonus.label)
    ? undefined
    : { messageId: m.id, bonus };
}

/** Add a token to the character's latest roll, using it up if it's single use. */
export function addBonusTokenToRoll(campaign: Campaign, id: string, token: string) {
  const found = rollForBonusToken(campaign, id, token);
  if (!found) return;
  const { messageId, bonus } = found;
  addToRoll(campaign, messageId, { kind: "stat", stat: bonus.label, value: bonus.value });
  if (bonus.uses === "once") removeBonusToken(campaign, id, token);
}
