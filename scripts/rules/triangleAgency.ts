import { generateJSON } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import Window from "happy-dom/lib/window/Window";
import type { RichText } from "../../src/data/richText";
import { isNumber, isObject, isString } from "../../src/lib/guards";
import { readReferenceJson } from "./readReference";
import slug from "./slug";

/*
 * Triangle Agency's rules text, from the Foundry VTT system's compendium
 * sources (reference/triangleagency/packs/src). The publishers allow its use
 * in virtual tabletops.
 */

const window = new Window();
Object.assign(globalThis, {
  window,
  document: window.document,
  DOMParser: window.DOMParser,
});

type Data = Record<string, unknown>;

/** A compendium document: an item, or a folder, which has no type. */
interface Entry {
  id: string;
  name: string;
  type: string;
  system: Data;
}

const asEntry = (value: unknown): Entry[] => {
  if (!isObject<Data>(value)) return [];
  const { _id: id, name, type, system } = value;
  return isString(id) && isString(name)
    ? [
        {
          id,
          name,
          type: isString(type) ? type : "",
          system: isObject<Data>(system) ? system : {},
        },
      ]
    : [];
};

const entries = readReferenceJson("triangleagency/packs/src/item-agency-data")
  .flatMap((json) => asEntry(json))
  .toSorted((a, b) => a.name.localeCompare(b.name));
const ofType = (type: string) => entries.filter((e) => e.type === type);

/** A value at a dotted path in an entry's system data. */
function field(e: Entry, path: string): unknown {
  let value: unknown = e.system;
  for (const key of path.split(".")) value = isObject<Data>(value) ? value[key] : undefined;
  return value;
}
const text = (e: Entry, path: string) => {
  const value = field(e, path);
  return isString(value) ? value.trim() : "";
};
const number = (e: Entry, path: string, fallback: number) => {
  const value = field(e, path);
  return isNumber(value) ? value : fallback;
};

const QUALITIES = [
  "attentiveness",
  "duplicity",
  "dynamism",
  "empathy",
  "initiative",
  "persistence",
  "presence",
  "professionalism",
  "subtlety",
];
const title = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);

/** Foundry's HTML as rich text, with its [quality] placeholders named. */
function rich(html: string, quality = ""): RichText {
  const named = html
    .replaceAll("[quality]", `<strong>${title(quality) || "the Quality"}</strong>`)
    .replaceAll(
      new RegExp(`\\[(${QUALITIES.join("|")})\\]`, "g"),
      (_, q: string) => `<strong>${title(q)}</strong>`,
    );
  return generateJSON(named.trim() || "<p></p>", [StarterKit]);
}

const OUTCOME_PREFIX: Record<string, string> = {
  success: "On a success",
  spend3s: "Spend 3s on",
  eachplus3: "For each additional 3",
  every3rd3: "On every third 3",
  sixplus3s: "On six or more 3s",
  triscendence: "On Triscendence",
  failure: "On a failure",
};
const SUCCESS_PARTS = ["success", "spend3s", "eachplus3", "every3rd3", "sixplus3s"];

/** An outcome's text after its lead-in, "On a success, …"; empty if the ability has none. */
function outcome(a: Entry, key: string) {
  const body = text(a, `outcomes.${key}`).replace(/^<p>/, "");
  if (!body) return "";
  const prefix = `<p><strong>${OUTCOME_PREFIX[key] ?? key}</strong>, `;
  return body.startsWith("<") ? `${prefix}</p>${body}` : `${prefix}${body}`;
}

/** Its Practice question and the answers that lead on along the Playwall. */
function practice(a: Entry) {
  const question = text(a, "improvement.question");
  if (!question) return "";
  const answers = ["answer1", "answer2"]
    .map((key) => text(a, `improvement.answers.${key}.text`).replace(/^\./, ""))
    .filter(Boolean)
    .map((answer) => `<li>${answer}</li>`);
  return `<p><strong>Practice:</strong> ${question}</p><ul>${answers.join("")}</ul>`;
}

const hasReference = (a: Entry) => (text(a, "reference") ? 1 : 0);

function abilities() {
  const anomalies = new Map(ofType("Anomaly").map((a) => [a.id, a.name]));
  const seen = new Set<string>();
  // Starting abilities first, so they keep the plain id and Playwall upgrades of them take their reference.
  return ofType("AnomalyAbility")
    .toSorted((a, b) => hasReference(a) - hasReference(b))
    .map((a) => {
      const anomaly = anomalies.get(text(a, "anomaly")) ?? "";
      const quality = text(a, "quality");
      const reference = text(a, "reference");
      let id = slug(`${anomaly} ${a.name}`);
      if (seen.has(id)) id = slug(`${id} ${reference}`);
      seen.add(id);
      const success = SUCCESS_PARTS.map((key) => outcome(a, key)).join("");
      const failure = outcome(a, "failure");
      return {
        id,
        name: a.name,
        anomaly: slug(anomaly),
        quality,
        reference,
        synopsis: text(a, "synopsis"),
        text: rich(text(a, "description") + practice(a), quality),
        ...(outcome(a, "success") || failure
          ? {
              outcomes: {
                success: rich(success, quality),
                triscendence: rich(success + outcome(a, "triscendence"), quality),
                failure: rich(failure, quality),
              },
            }
          : {}),
      };
    });
}

/** The GM documents' text pages. */
const gmReference = () =>
  readReferenceJson("triangleagency/packs/src/journalentry-gm-documents").flatMap((journal) => {
    const pages =
      isObject<Data>(journal) && Array.isArray(journal["pages"]) ? journal["pages"] : [];
    return pages.flatMap((page: unknown) => {
      if (!isObject<Data>(page) || !isString(page["name"]) || page["type"] !== "text") return [];
      const content = isObject<Data>(page["text"]) ? page["text"]["content"] : undefined;
      return isString(content)
        ? [{ id: slug(page["name"]), title: page["name"], text: rich(content) }]
        : [];
    });
  });

const DEFAULT_TRIGGER_SIZE = 5;

/** Triangle Agency's anomalies, abilities, realities, competencies, requisitions and GM tools. */
const triangleAgency = () => {
  const requisitionIds = new Map(ofType("Requisition").map((q) => [q.id, slug(q.name)]));
  return {
    anomalies: ofType("Anomaly").map((a) => ({
      id: slug(a.name),
      name: a.name,
      text: rich(text(a, "description")),
    })),
    abilities: abilities(),
    realities: ofType("Reality").map((r) => ({
      id: slug(r.name),
      name: r.name,
      text: rich(text(r, "description")),
      burnoutRelease: {
        name: text(r, "burnoutRelease.blurb"),
        text: text(r, "burnoutRelease.description"),
      },
      trigger: {
        name: text(r, "realityTrigger.blurb"),
        text: text(r, "realityTrigger.description"),
        track: text(r, "realityTrigger.track.name"),
        size: number(r, "realityTrigger.track.size", DEFAULT_TRIGGER_SIZE),
      },
      questions: ["question1", "question2", "question3"].map((q) => text(r, `relationships.${q}`)),
    })),
    competencies: ofType("Competency").map((c) => ({
      id: slug(c.name),
      name: c.name,
      text: rich(text(c, "description")),
      primeDirective: {
        name: text(c, "primeDirectiveBlurb"),
        text: text(c, "primeDirective"),
      },
      behaviours: ["act1", "act2", "act3"].map((act) => text(c, `sanctionedBehaviors.${act}`)),
      requisition: requisitionIds.get(text(c, "initialRequisition")) ?? "",
    })),
    requisitions: ofType("Requisition").map((q) => ({
      id: slug(q.name),
      name: q.name,
      cost: number(q, "cost", 0),
      uses: number(q, "totalUses", 1),
      unlimited: field(q, "unlimited") === true,
      text: rich(text(q, "description")),
    })),
    chaosEffects: ofType("ChaosEffect").map((e) => ({
      id: slug(e.name),
      name: e.name,
      cost: number(e, "cost", 0),
      text: rich(text(e, "description")),
    })),
    connectionBenefits: ofType("ConnectionBenefit").map((b) => ({
      id: slug(b.name),
      name: b.name,
      text: rich(text(b, "description")),
    })),
    gmReference: gmReference(),
  };
};

export default triangleAgency;
