import { generateKeyBetween } from "fractional-indexing";
import type { Campaign } from "../../campaign/campaign";
import { newId } from "../../lib/ids";
import type { ItemDef } from "../../systems/types";
import type { ItemInstance } from "./types";
import { clearArtifactProgress, stepArtifactTrack } from "./artifactTrack";
import { baseOf, getCharacter } from "./queries";
import { instanceOf } from "./store";
import { systemOf } from "./system";

/*
 * A character's inventory.
 */

/**
 * A character's inventory, to change. A copy that's still carrying its
 * template's gear gets its own copy of it first.
 */
function inventoryOf(campaign: Campaign, characterId: string) {
  const m = campaign.characters.get(characterId);
  if (!m) return;
  const stored = m.get("inventory");
  if (stored || !m.get("base")) return stored;
  m.set("inventory", baseOf(campaign, m)?.get("inventory")?.read() ?? {});
  return m.get("inventory");
}

/** The order that puts an item after all of `items`. */
function orderAfter(items: ItemInstance[]) {
  const last = items.map((item) => item.order).sort().at(-1); // prettier-ignore
  return generateKeyBetween(last ?? null, null);
}

export function addItem(campaign: Campaign, characterId: string, def: ItemDef, equip = false) {
  const inv = inventoryOf(campaign, characterId);
  if (!inv) return;
  const item = instanceOf(def, orderAfter(inv.values()));
  if (equip && item.equippable) item.equipped = true;
  inv.set(item.id, item);
}

/** Hand an item over as it is, uses spent and all: it leaves `from`, and `to` has it. */
export function transferItem(
  campaign: Campaign,
  { from, to }: { from: string; to: string },
  itemId: string,
  equip = false,
) {
  if (from === to) return;
  const giver = inventoryOf(campaign, from);
  const receiver = inventoryOf(campaign, to);
  const item = giver?.get(itemId);
  if (!giver || !receiver || !item) return;
  // Copies of one template carry gear with the same ids.
  const id = receiver.get(itemId) ? newId() : itemId;
  giver.delete(itemId);
  receiver.set(id, {
    ...item,
    id,
    equipped: equip && item.equippable === true,
    order: orderAfter(receiver.values()),
  });
}

/** Items are replaced whole, so edit a copy: concurrent edits to one item keep the last writer's. */
export function updateItem(
  campaign: Campaign,
  characterId: string,
  itemId: string,
  patch: Partial<ItemInstance>,
) {
  const inv = inventoryOf(campaign, characterId);
  const item = inv?.get(itemId);
  if (inv && item) inv.set(itemId, { ...item, ...patch });
}

/** A player character's artifact, with its track as the system defines it. */
function artifactOf(campaign: Campaign, characterId: string, itemId: string) {
  const character = getCharacter(campaign, characterId);
  if (character?.kind !== "pc") return;
  const item = character.inventory.find((entry) => entry.id === itemId);
  const artifact =
    item &&
    systemOf(campaign).items.find((entry) => entry.id === (item.defId ?? item.id))?.artifact;
  return item && artifact ? { item, artifact } : undefined;
}

export function markArtifactTrack(
  campaign: Campaign,
  characterId: string,
  itemId: string,
  unlockId?: string,
): boolean {
  const found = artifactOf(campaign, characterId, itemId);
  if (!found) return false;
  const { item, artifact } = found;
  const next = stepArtifactTrack(
    {
      progress: item.artifactProgress ?? 0,
      unlocked: item.artifactUnlocked ?? [],
    },
    {
      capacity: artifact.capacity,
      unlockMode: artifact.unlockMode,
      unlockIds: artifact.unlocks.map((move) => move.id),
    },
    unlockId ?? "",
  );
  if (!next) return false;
  updateItem(campaign, characterId, itemId, {
    artifactProgress: next.progress,
    artifactUnlocked: next.unlocked,
  });
  return true;
}

export function clearArtifactTrack(
  campaign: Campaign,
  characterId: string,
  itemId: string,
  amount = 1,
): boolean {
  const item = artifactOf(campaign, characterId, itemId)?.item;
  if (!item || !Number.isInteger(amount)) return false;
  const next = clearArtifactProgress(item.artifactProgress ?? 0, amount);
  if (next === null) return false;
  updateItem(campaign, characterId, itemId, { artifactProgress: next });
  return true;
}

/** Spend one of an item's uses. */
export function spendItemUse(campaign: Campaign, characterId: string, itemId: string): boolean {
  const item = getCharacter(campaign, characterId)?.inventory.find((entry) => entry.id === itemId);
  if (item?.uses === undefined || (item.usesLeft ?? 0) <= 0) return false;
  updateItem(campaign, characterId, itemId, {
    usesLeft: (item.usesLeft ?? 0) - 1,
  });
  return true;
}

export function removeItem(campaign: Campaign, characterId: string, itemId: string) {
  inventoryOf(campaign, characterId)?.delete(itemId);
}
