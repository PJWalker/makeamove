import {
  getCharacter,
  listCharacters,
  setData,
  setScore,
  systemOf,
} from "../../features/characters/api";
import { commaListOf, formatCommaList } from "../../lib/list";
import { getState, setState } from "../../features/chat/messageState";
import { systemCampaignData, setSystemCampaignData } from "../../campaign/campaign";
import type { Campaign } from "../../campaign/campaign";
import {
  computeCrewTierCost,
  stepAttributeAdvance,
  stepCrewTier,
  stepCrewUpgrade,
} from "./progressionRules";
import { ATTRIBUTES } from "./index";

export function advanceAttribute(
  campaign: Campaign,
  characterId: string,
  attributeId: string,
  actionId: string,
): boolean {
  const character = getCharacter(campaign, characterId);
  const attribute = ATTRIBUTES.find((entry) => entry.id === attributeId);
  const mastery = commaListOf(systemCampaignData(campaign)["crewUpgrades"]).includes("mastery");
  if (
    systemOf(campaign).id !== "blades-in-the-dark" ||
    !character ||
    !attribute?.actions.includes(actionId)
  )
    return false;
  const next = stepAttributeAdvance(
    Number(character.data[`${attributeId}Xp`] ?? 0),
    character.scores[actionId] ?? 0,
    mastery,
  );
  if (!next) return false;
  campaign.doc.transact(() => {
    setScore(campaign, characterId, actionId, next.score);
    setData(campaign, characterId, `${attributeId}Xp`, next.xp);
  });
  return true;
}

export function advanceCrew(campaign: Campaign, reward: string): boolean {
  const system = systemOf(campaign);
  if (system.id !== "blades-in-the-dark") return false;
  const counterId = campaign.systemData.value("counter:crew-xp");
  const counter = campaign.chat.messages.value.find(
    (message) => message.id === counterId && message.kind === "counter",
  );
  if (counter?.kind !== "counter") return false;
  const needed = counter.max ?? 10;
  const xp = getState<number>(campaign.messageState, counter.id, "value") ?? counter.start;
  const state = systemCampaignData(campaign);
  const abilities = commaListOf(state["crewAbilities"]);
  const allowed = system.campaignFields
    ?.find((field) => field.id === "crewAbilities")
    ?.options?.some((option) => option.id === reward);
  if (xp < needed || (reward !== "upgrades" && (!allowed || abilities.includes(reward))))
    return false;
  campaign.doc.transact(() => {
    if (reward === "upgrades")
      setSystemCampaignData(
        campaign,
        "crewUpgradePoints",
        Number(state["crewUpgradePoints"] ?? 0) + 2,
      );
    else setSystemCampaignData(campaign, "crewAbilities", formatCommaList([...abilities, reward]));
    setState(campaign.messageState, counter.id, "value", 0);
    for (const character of listCharacters(campaign).filter((entry) => entry.kind === "pc"))
      setData(
        campaign,
        character.id,
        "stash",
        Number(character.data["stash"] ?? 0) + Number(state["crewTier"] ?? 0) + 2,
      );
  });
  return true;
}

export function buyCrewUpgrade(campaign: Campaign, upgrade: string): boolean {
  const system = systemOf(campaign);
  const allowed = system.campaignFields
    ?.find((field) => field.id === "crewUpgrades")
    ?.options?.some((option) => option.id === upgrade);
  if (system.id !== "blades-in-the-dark" || !allowed) return false;
  const state = systemCampaignData(campaign);
  const next = stepCrewUpgrade(
    Number(state["crewUpgradePoints"] ?? 0),
    commaListOf(state["crewUpgrades"]),
    upgrade,
  );
  if (!next) return false;
  campaign.doc.transact(() => {
    setSystemCampaignData(campaign, "crewUpgrades", formatCommaList(next.owned));
    setSystemCampaignData(campaign, "crewUpgradePoints", next.points);
  });
  return true;
}

export function crewTierCost(campaign: Campaign) {
  const state = systemCampaignData(campaign);
  const abilities = commaListOf(state["crewAbilities"]);
  return computeCrewTierCost({
    tier: Number(state["crewTier"] ?? 0),
    turf: Number(state["crewTurf"] ?? 0),
    wanted: Number(state["crewWanted"] ?? 0),
    hasFiends: abilities.includes("fiends"),
    hasPatron: abilities.includes("patron"),
  });
}

export function advanceCrewTier(campaign: Campaign): boolean {
  if (systemOf(campaign).id !== "blades-in-the-dark") return false;
  const state = systemCampaignData(campaign);
  const cost = crewTierCost(campaign);
  const next = stepCrewTier(
    {
      tier: Number(state["crewTier"] ?? 0),
      hold: state["crewHold"] === "weak" ? "weak" : "strong",
      rep: Number(state["crewRep"] ?? 0),
      coin: Number(state["crewCoin"] ?? 0),
    },
    cost,
  );
  if (!next) return false;
  campaign.doc.transact(() => {
    setSystemCampaignData(campaign, "crewRep", next.rep);
    setSystemCampaignData(campaign, "crewHold", next.hold);
    if (next.tier !== Number(state["crewTier"] ?? 0)) {
      setSystemCampaignData(campaign, "crewTier", next.tier);
      setSystemCampaignData(campaign, "crewCoin", next.coin);
    }
  });
  return true;
}
