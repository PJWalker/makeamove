import { readdirSync, readFileSync } from "node:fs";

const referenceUrl = (path: string) => new URL(`../../reference/${path}`, import.meta.url);

/** A rulebook from reference/ (not committed), read when the rules data is generated. */
const readReference = (path: string) => readFileSync(referenceUrl(path), "utf8");

/** Every JSON file in a folder of reference/, parsed, in file-name order. */
export const readReferenceJson = (folder: string): unknown[] =>
  readdirSync(referenceUrl(folder))
    .filter((file) => file.endsWith(".json"))
    .toSorted()
    .map((file): unknown => JSON.parse(readReference(`${folder}/${file}`)));

export default readReference;
