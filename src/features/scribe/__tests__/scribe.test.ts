import { describe, expect, it } from "vite-plus/test";
import { Doc } from "yjs";
import { rootOf } from "../../../data/schema";
import { store } from "../../../lib/store";
import { contentFromText } from "../../chat/content";
import type { ChatMessage } from "../../chat/types";
import { scribeShape } from "../schema";
import { Scribe } from "../scribe";
import { FakeModel } from "./fakeModel";
import { FakeSpeech } from "./fakeSpeech";

/** Few enough tokens that a long session has to be folded into a summary. */
const SMALL_CONTEXT = 1400;
const LONG_SESSION = 40;

let n = 0;
const STAMP_WIDTH = 9;
const stamp = () => `${String(++n).padStart(STAMP_WIDTH, "0")}:0000:x`;
function said(by: { id: string; name: string }, text: string, to?: string[]): ChatMessage {
  return {
    kind: "text",
    id: `m${String(n)}`,
    hlc: stamp(),
    author: by.id,
    name: by.name,
    text: contentFromText(text),
    ...(to ? { to } : {}),
  };
}
const pat = { id: "pat", name: "Pat" };
const gwen = { id: "gm", name: "Gwen" };

function setUp(model = new FakeModel(), speech = new FakeSpeech()) {
  const memory = rootOf(new Doc(), scribeShape);
  const messages = store<ChatMessage[]>([]);
  const turn = store<string | null>(null);
  const scribe = new Scribe({ gm: "gm", messages, turn }, memory, { model, speech });
  return { scribe, memory, messages, model, speech };
}

describe("the Scribe's model", () => {
  it("says so, and does nothing, where there's no on-device model", async () => {
    const { scribe } = setUp(new FakeModel("unavailable"));
    await scribe.check();
    expect(scribe.status.value).toEqual({ kind: "unavailable" });
  });

  it("downloads the model when the GM asks it to watch, showing progress", async () => {
    const { scribe } = setUp(new FakeModel("downloadable"));
    await scribe.check();
    expect(scribe.status.value.kind).toBe("downloadable");
    const seen: string[] = [];
    scribe.status.subscribe(() => seen.push(JSON.stringify(scribe.status.value)));
    await scribe.begin();
    expect(seen).toContain(JSON.stringify({ kind: "downloading", progress: 0.5 }));
    expect(scribe.status.value).toEqual({ kind: "ready" });
    expect(scribe.watching.value).toBe(true);
  });

  it("doesn't read the session until the GM turns it on", async () => {
    const { scribe, messages, model } = setUp();
    await scribe.check();
    messages.value = [said(pat, "I open the door")];
    await scribe.think();
    expect(model.prompts).toEqual([]);
  });
});

describe("what the Scribe reads and remembers", () => {
  it("remembers what it suggests and learns, in its own memory", async () => {
    const { scribe, messages, model } = setUp();
    model.reply = JSON.stringify({
      ideas: ["The innkeeper's brother arrives, armed."],
      facts: [{ name: "Mirela", facts: ["runs the Gilded Goose"] }],
      threads: [{ title: "The missing caravan", resolved: false }],
    });
    await scribe.begin();
    messages.value = [said(gwen, "Mirela, who runs the inn, mentions the missing caravan")];
    await scribe.think();
    const v = scribe.view.value;
    expect(v.ideas.map((i) => i.text)).toEqual(["The innkeeper's brother arrives, armed."]);
    expect(v.facts).toMatchObject([{ name: "Mirela", facts: ["runs the Gilded Goose"] }]);
    expect(v.threads).toMatchObject([{ title: "The missing caravan", forgotten: false }]);
  });

  it("never reads a whisper between players", async () => {
    const { scribe, messages, model } = setUp();
    await scribe.begin();
    messages.value = [
      said(pat, "Let's steal the idol", ["sam"]),
      said(pat, "I ask the GM about the idol", ["gm"]),
    ];
    await scribe.think();
    expect(model.prompts.join("\n")).not.toContain("steal the idol");
    expect(model.prompts.join("\n")).toContain("ask the GM about the idol");
  });

  it("folds older lines into a summary when they no longer fit the model's context", async () => {
    const model = new FakeModel("available", SMALL_CONTEXT);
    const { scribe, messages, memory } = setUp(model);
    model.summary = "Pat opened many doors.";
    await scribe.begin();
    messages.value = Array.from({ length: LONG_SESSION }, (_, i) =>
      said(pat, `I open door number ${String(i)} and look around carefully`),
    );
    await scribe.think();
    expect(memory.shadowState.get("summary")).toBe("Pat opened many doors.");
    const analysis = model.prompts.at(-1)!;
    expect(analysis).toContain("Pat opened many doors.");
    expect(analysis).toContain(`door number ${String(LONG_SESSION - 1)}`);
    expect(analysis).not.toContain("door number 0 ");
  });
});

describe("the Scribe listening", () => {
  it("transcribes the GM only while they've turned listening on", async () => {
    const { scribe, speech } = setUp();
    speech.say("Before listening");
    await scribe.voice.start();
    expect(scribe.voice.status.value).toEqual({ kind: "listening" });
    speech.say("The bridge creaks under you.");
    scribe.voice.stop();
    speech.say("After listening");
    expect(scribe.voice.status.value).toEqual({ kind: "off" });
    expect(scribe.view.value.heard.map((l) => l.text)).toEqual([
      "GM (aloud): The bridge creaks under you.",
    ]);
  });

  it("won't listen without on-device speech recognition", async () => {
    const { scribe, speech } = setUp(new FakeModel(), new FakeSpeech("unavailable"));
    await scribe.voice.start();
    expect(scribe.voice.status.value).toEqual({ kind: "unavailable" });
    expect(speech.onPhrase).toBeNull();
  });

  it("sets up on-device speech recognition first if it isn't there yet", async () => {
    const { scribe, speech } = setUp(new FakeModel(), new FakeSpeech("downloadable"));
    await scribe.voice.start();
    expect(speech.installed).toBe(true);
    expect(scribe.voice.status.value).toEqual({ kind: "listening" });
  });
});
