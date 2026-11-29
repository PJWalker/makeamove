import type * as Y from "yjs";
import { store, watch } from "../lib/store";
import type { ReadonlyStore } from "../lib/store";
import { colourOf, Presence } from "../scene/presence";
import { PeerBlobs } from "../media/images";
import { BlobExchange } from "../sync/blobs";
import SyncSession from "../sync/session";
import { PeerClock } from "../sync/peerClock";
import { SoundCues } from "../features/sound/cues";
import type { Device } from "../platform/device";
import type { OpenMailbox } from "../sync/mailbox";
import type { JoinRoom } from "../sync/transport";
import { getBlob, putBlob } from "../platform/blobs";

export default class CampaignConnection {
  readonly presence = new Presence();
  readonly peerCount = store(0);
  readonly online = store<ReadonlySet<string>>(new Set());
  /** Images this device lacks, fetched from peers while connected. */
  readonly peerBlobs = new PeerBlobs();
  /** The table's shared clock: a GM's, as this device reckons it. */
  readonly clock: PeerClock;
  /** Soundboard plays, heard from the GM over presence. */
  readonly cues: SoundCues;
  private cleanups: (() => void)[] = [];
  private session: SyncSession | null = null;
  private blobs: BlobExchange | null = null;

  private readonly id: string;
  private readonly document: Y.Doc;
  private readonly device: ReadonlyStore<Device>;
  private readonly joinRoom: JoinRoom;
  private readonly openMailbox: OpenMailbox | undefined;

  constructor(
    id: string,
    document: Y.Doc,
    device: ReadonlyStore<Device>,
    joinRoom: JoinRoom,
    isGm: (deviceId: string) => boolean,
    openMailbox?: OpenMailbox,
  ) {
    this.id = id;
    this.document = document;
    this.device = device;
    this.joinRoom = joinRoom;
    this.openMailbox = openMailbox;
    this.clock = new PeerClock(() => this.device.value.id, isGm);
    this.cues = new SoundCues(isGm, () => this.clock.now());
  }

  async connect(roomKey: string, isDestroyed: () => boolean): Promise<boolean> {
    if (this.session) return false;
    let transport;
    try {
      transport = await this.joinRoom(this.id, roomKey);
    } catch {
      return false;
    }
    let mailbox;
    if (this.openMailbox) {
      try {
        mailbox = await this.openMailbox(this.id, roomKey);
      } catch {
        // Store-and-forward is optional; live WebRTC sync still carries on.
      }
    }
    if (isDestroyed()) {
      transport.close();
      mailbox?.close();
      return false;
    }

    const session = new SyncSession(this.document, transport, mailbox);
    this.session = session;
    const refresh = () => {
      this.peerCount.value = session.peerIds().length;
      const ids = new Set<string>([this.device.value.id]);
      for (const state of session.awareness.getStates().values()) {
        const user = state["user"] as { id?: string } | undefined;
        if (user?.id) ids.add(user.id);
      }
      this.online.value = ids;
    };
    this.blobs = new BlobExchange(session, { get: getBlob, put: putBlob });
    const exchange = this.blobs;
    this.peerBlobs.connect((hash) => exchange.fetch(hash));
    this.presence.attach(session.awareness);
    this.cues.attach(session.awareness);
    this.clock.attach(session);
    session.onChange = refresh;
    const stopIdentity = watch([this.device], () => {
      const currentDevice = this.device.value;
      session.awareness.setLocalStateField("user", {
        id: currentDevice.id,
        name: currentDevice.name,
        colour: colourOf(currentDevice),
      });
    });
    this.cleanups.push(stopIdentity);
    refresh();
    return true;
  }

  get sync(): SyncSession | null {
    return this.session;
  }

  disconnect() {
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups = [];
    this.peerBlobs.connect(null);
    this.presence.detach();
    this.cues.detach();
    this.clock.detach();
    this.blobs?.close();
    this.blobs = null;
    this.session?.destroy();
    this.session = null;
    this.peerCount.value = 0;
    this.online.value = new Set([this.device.value.id]);
  }
}
