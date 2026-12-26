import * as Y from "yjs";
import { persist, whenLoaded } from "../data/persistence";
import { store } from "../lib/store";
import { dataName } from "../platform/dataEpoch";
import { isNumber, isString, objectOf, oneOf, optional } from "../lib/guards";
import type { Guard } from "../lib/guards";
import { collection, lww, rootOf } from "../data/schema";

/**
 * The local list of campaigns on this device. It never syncs to peers: each
 * device keeps its own list of the campaigns it has created or joined.
 */
export interface CampaignSummary {
  id: string;
  name: string;
  systemId: string;
  role: "gm" | "player";
  /** Secret from the invite link; the key to this campaign's room. */
  roomKey?: string | undefined;
  createdAt: number;
  lastOpenedAt: number;
}

const isCampaignSummary: Guard<CampaignSummary> = objectOf({
  id: isString,
  name: isString,
  systemId: isString,
  role: oneOf("gm", "player"),
  roomKey: optional(isString),
  createdAt: isNumber,
  lastOpenedAt: isNumber,
});

const document = new Y.Doc();
const { campaigns: list } = rootOf(document, {
  campaigns: collection(lww(isCampaignSummary), "campaign entry"),
});
const persistence = persist(dataName("registry"), document);

export const campaigns = store<CampaignSummary[]>([]);
export const registryReady = store(false);
/** Whether the browser won't keep anything for this app, so no campaign can be made or opened. */
export const registryBlocked = store(false);

function refresh() {
  campaigns.value = list.values().sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
}

list.observe(refresh);

async function load() {
  try {
    await whenLoaded(persistence);
  } catch {
    registryBlocked.value = true;
    return;
  }
  refresh();
  registryReady.value = true;
}
void load();

export function upsertCampaign(summary: CampaignSummary) {
  list.set(summary.id, summary);
}

export const summaryOf = (id: string): CampaignSummary | undefined => list.get(id);

export function touchCampaign(id: string) {
  const existing = list.get(id);
  if (existing) list.set(id, { ...existing, lastOpenedAt: Date.now() });
}

export function renameCampaignEntry(id: string, name: string) {
  updateCampaignEntry(id, { name });
}

/** Bring this device's entry in line with the campaign (its name, its system), writing only if something changed. */
export function updateCampaignEntry(
  id: string,
  patch: Partial<Pick<CampaignSummary, "name" | "systemId">>,
) {
  const existing = list.get(id);
  if (!existing) return;
  const changed = (Object.keys(patch) as (keyof typeof patch)[]).some(
    (k) => patch[k] !== undefined && existing[k] !== patch[k],
  );
  if (changed) list.set(id, { ...existing, ...patch });
}

export function forgetCampaign(id: string) {
  list.delete(id);
}
