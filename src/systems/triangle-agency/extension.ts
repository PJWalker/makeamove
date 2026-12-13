import type { SystemExtension } from "../extensionTypes";
import { TriangleAgencyNpcSheet, TriangleAgencySheet } from "./Sheet";

const triangleAgencyExtension: SystemExtension = {
  sheets: { pc: TriangleAgencySheet, npc: TriangleAgencyNpcSheet },
};

export default triangleAgencyExtension;
