import { batch } from "../../lib/store";
import { systemCampaignData } from "../../campaign/campaign";
import type { Campaign } from "../../campaign/campaign";
import { device } from "../../platform/device";
import type { ActionDef } from "../../systems/types";
import { addToRoll, bumpCounterMessage, bumpSystemCount, postRoll, myName } from "../chat/send";
import type { MoveSuggestion, MoveTarget } from "../chat/types";
import { removeBonusToken } from "./bonusTokens";
import { asksFirst, performMove } from "./moves";
import type { MoveChoice } from "./moves";
import { getCharacter, listCharacters } from "./queries";
import { claimSessionMove, sessionMoveUsed } from "./sessionMoves";
import { bumpData, bumpResource, setField, setModifier } from "./sheet";
import { derive } from "./store";
import { systemOf } from "./system";

/*
 * Making a move at the table: asking for what it needs, rolling, and posting it.
 */

/**
 * Use a move: first ask for targets if it's aimed at someone, then for any
 * stat or number it needs, then roll.
 */
export function startMove(
  campaign: Campaign,
  characterId: string,
  move: ActionDef,
  targets?: MoveTarget[],
  { choice, area }: { choice?: Pick<MoveChoice, "extra">; area?: string } = {},
) {
  if (sessionMoveUsed(campaign, characterId, move)) return;
  batch(() => {
    if (move.target && !targets) {
      campaign.moves.ask(null);
      campaign.moves.targets({ moveId: move.id, characterId });
      return;
    }
    campaign.moves.targets(null);
    if (asksFirst(systemOf(campaign), move, getCharacter(campaign, characterId)))
      campaign.moves.ask({
        moveId: move.id,
        characterId,
        ...(targets ? { targets } : {}),
        ...(area ? { area } : {}),
        ...(choice ? { choice } : {}),
      });
    else {
      campaign.moves.ask(null);
      void makeMove(campaign, characterId, move, {}, { targets, area });
    }
  });
}

export function makeMove(
  campaign: Campaign,
  characterId: string,
  move: ActionDef,
  choice: MoveChoice = {},
  { targets, area }: { targets?: MoveTarget[] | undefined; area?: string | undefined } = {},
) {
  const system = systemOf(campaign);
  const c = getCharacter(campaign, characterId);
  if (!c) return;
  if (!claimSessionMove(campaign, characterId, move)) return;
  const d = derive(c, system);
  const valueAt = (t: MoveTarget, key: string) => {
    const tc = getCharacter(campaign, t.characterId);
    return tc ? derive(tc, system).values[key] : undefined;
  };
  const { spent, spentTokens, ...result } = performMove(system, move, c, d, choice, undefined, {
    ...(targets ? { targets } : {}),
    valueAt,
    campaign: systemCampaignData(campaign),
  });
  // A roll uses up modifiers that last for one roll; text-only moves leave them.
  for (const id of spent) setModifier(campaign, c.id, id, 0);
  for (const id of spentTokens) removeBonusToken(campaign, c.id, id);
  const aftermath = system.afterMove?.(move, result.result);
  if (aftermath?.partyBumps?.length)
    for (const character of listCharacters(campaign))
      if (character.kind === "pc")
        for (const { field, by } of aftermath.partyBumps)
          bumpData(campaign, character.id, field, by);
  // A concentration spell ends any other.
  if (move.concentration) setField(campaign, c.id, "concentration", move.id);
  return campaign.chat.post(
    {
      kind: "move",
      moveId: move.id,
      moveName: move.name,
      trigger: move.trigger,
      characterId: c.id,
      characterName: c.name,
      ...result,
      ...(result.targets?.length ? { targets: result.targets } : {}),
      ...(area ? { area } : {}),
    },
    { id: device.value.id, name: myName(campaign) },
  );
}

/**
 * Carry out a suggestion button from the move card `messageId`: every part
 * it has, so a chip added to the roll can also spend the resource it costs.
 */
export function applySuggestion(
  campaign: Campaign,
  s: MoveSuggestion,
  { characterId, messageId }: { characterId: string; messageId?: string | undefined },
) {
  if (s.bump) bumpData(campaign, characterId, s.bump.field, s.bump.by);
  if (s.resource) {
    const system = systemOf(campaign);
    const c = getCharacter(campaign, characterId);
    const max = system.resources.find((r) => r.id === s.resource!.id)?.max;
    const limit = c && max ? derive(c, system).values[max] : undefined;
    bumpResource(campaign, characterId, s.resource.id, s.resource.by, limit);
  }
  if (s.chip && messageId)
    addToRoll(campaign, messageId, { kind: "stat", stat: s.chip.label, value: s.chip.value });
  if (s.count?.messageId) bumpCounterMessage(campaign, s.count.messageId, s.count.by);
  else if (s.count?.systemCounter) {
    const counter = systemOf(campaign).counters?.find((c) => c.id === s.count!.systemCounter);
    if (counter && campaign.isGm()) void bumpSystemCount(campaign, counter, s.count.by);
  }
  if (s.roll) {
    const { formula, comment, damage, targets } = s.roll;
    void postRoll(
      campaign,
      formula,
      "public",
      comment,
      damage && targets?.length ? { type: damage, targets } : undefined,
    );
  }
}
