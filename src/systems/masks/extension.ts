import type { SystemExtension } from "../extensionTypes";
import { masksCommands } from "./commands";
import { MasksNpcSheet, MasksSheet } from "./Sheet";

const masksExtension: SystemExtension = {
  sheets: { pc: MasksSheet, npc: MasksNpcSheet },
  commands: masksCommands,
};

export default masksExtension;
