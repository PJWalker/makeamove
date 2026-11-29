import { afterEach, describe, expect, it } from "vite-plus/test";
import { PeerHarness } from "./peerHarness";

let harness: PeerHarness | null = null;

afterEach(() => {
  harness?.destroy();
  harness = null;
});

describe("between-session sync via mailbox", () => {
  it("syncs campaign creation, root edits, and unopened subdocuments without overlapping online", async () => {
    harness = new PeerHarness({ mailbox: true });

    // GM creates a campaign, adds a scene, and goes completely offline.
    const gm = await harness.create("gm", "Gwen", "The Lost Barrows");
    await harness.settle();
    const sceneId = gm.do((c) => c.addScene("The Bog"));
    gm.stop();

    // Player joins by invite while the GM is offline, and adds another scene.
    const pat = await harness.join("pat", "Pat");
    expect(pat.campaign.ready.value).toBe(true);
    expect(pat.campaign.name).toBe("The Lost Barrows");
    expect(pat.campaign.sceneViews().map((s) => s.name)).toContain("The Bog");

    const patSceneId = pat.do((c) => c.addScene("The Crypt"));
    const patScene = pat.do((c) => c.sceneSubdoc(patSceneId));
    expect(patScene).not.toBeNull();
    patScene!.load();
    patScene!.getMap("elements").set("torch-1", "lit");
    pat.stop();

    // GM comes back online while Pat is offline: receives Pat's scene and its subdoc update.
    await gm.start();
    await harness.settle();
    expect(gm.campaign.sceneViews().map((s) => s.name)).toContain("The Crypt");
    expect(gm.campaign.sceneViews().map((s) => s.id)).toContain(sceneId);

    const gmCrypt = gm.do((c) => c.sceneSubdoc(patSceneId));
    expect(gmCrypt).not.toBeNull();
    gmCrypt!.load();
    await harness.settle();
    expect(gmCrypt!.getMap("elements").get("torch-1")).toBe("lit");
  });
});
