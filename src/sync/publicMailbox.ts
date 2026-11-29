import type { OpenMailbox } from "./mailbox";

const openPublicMailbox: OpenMailbox = async (roomId, roomKey) => {
  const mod = await import(/* webpackChunkName: "nostr-mailbox" */ "./nostrMailbox");
  return mod.default(roomId, roomKey);
};

export default openPublicMailbox;
