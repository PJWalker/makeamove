import type { ReactNode, SubmitEvent } from "react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import {
  IconAdd,
  IconBackupFolder,
  IconDelete,
  IconDraw,
  IconExpand,
  IconExport,
  IconFog,
  IconHelp,
  IconImport,
  IconLibraries,
  IconMembers,
  IconPhone,
} from "../ui/icons";
import { goToCampaign, pendingInvite } from "../navigation/router";
import { exportBackupFile, importBackupFile } from "../campaign/backup";
import { createCampaign, deleteLocalCampaign, joinCampaign } from "../campaign/campaign";
import { importFromFolder } from "../campaign/folderBackup";
import { canUseFolders } from "../platform/files";
import { store } from "../lib/store";
import { device, setDeviceName } from "../platform/device";
import { campaigns, registryReady } from "../campaign/registry";
import type { CampaignSummary } from "../campaign/registry";
import { getSystem, listSystems, NO_SYSTEM_ID } from "../systems";
import Button from "../ui/Button";
import { ContextMenu } from "../ui/ContextMenu";
import menuTrigger from "../ui/menuTrigger";
import { leave, showFromOrigin } from "../ui/morph";
import { useQuery } from "../ui/useQuery";
import { createTutorialCampaign } from "../tutorial/create";
import LobbyBackdrop from "./LobbyBackdrop";
import YourNameField from "./YourNameField";

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

function ago(ts: number): string {
  const mins = Math.round((ts - Date.now()) / 60_000);
  if (mins > -60) return relative.format(mins, "minute");
  const hours = Math.round(mins / 60);
  if (hours > -24) return relative.format(hours, "hour");
  return relative.format(Math.round(hours / 24), "day");
}

/**
 * The order the list was last shown in. Opening a campaign makes it the most
 * recent, but re-sorting while you're away would move its row, so the zoom
 * back to the list would land somewhere else. The order stays put until the
 * page reloads; new campaigns go on top.
 */
let shownOrder: string[] | null = null;

function stableOrder(list: CampaignSummary[]): CampaignSummary[] {
  if (shownOrder) {
    const rank = new Map(shownOrder.map((id, index) => [id, index]));
    list = [...list].sort((a, b) => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1));
  }
  shownOrder = list.map((c) => c.id);
  return list;
}

/** Why the last backup import or export failed. */
const backupError = store<string | null>(null);

async function runBackup(act: () => Promise<unknown>) {
  backupError.value = null;
  try {
    await act();
  } catch (error) {
    backupError.value = error instanceof Error ? error.message : String(error);
  }
}

function Lobby({ error }: { error: string | null }) {
  const list = stableOrder(useQuery(campaigns));
  const ready = useQuery(registryReady);
  const invite = useQuery(pendingInvite);
  const failed = useQuery(backupError);
  const [creating, setCreating] = useState(false);
  const create = () => {
    setCreating(true);
  };

  return (
    <main className="lobby">
      <section className="lobby-hero" aria-labelledby="lobby-title">
        <LobbyBackdrop />
        <div className="lobby-hero-content">
          <h1 id="lobby-title">Make a Move</h1>
          <div className="lobby-hero-actions">
            <Button
              variant="primary"
              icon={IconAdd}
              onClick={create}
              autoFocus={ready && list.length === 0}
            >
              Create a Campaign
            </Button>
            <Button
              variant="ghost"
              icon={IconImport}
              onClick={() => void runBackup(importBackupFile)}
            >
              Import Backup…
            </Button>
            <TutorialButton />
          </div>
          {error && (
            <p className="lobby-error" role="alert">
              {error}
            </p>
          )}
          {failed && (
            <p className="lobby-error" role="alert">
              {failed}
            </p>
          )}
        </div>
        <a className="lobby-more" href="#lobby-more" aria-label="More below">
          <IconExpand size={20} />
        </a>
      </section>

      <div className="lobby-inner" id="lobby-more">
        {ready && list.length > 0 && (
          <section className="panel window lobby-section" aria-labelledby="your-campaigns">
            <div className="lobby-section-header">
              <h2 id="your-campaigns" className="eyebrow">
                Your Campaigns
              </h2>
              <Button variant="primary" icon={IconAdd} onClick={create}>
                New Campaign
              </Button>
            </div>
            <ul className="campaign-list">
              {list.map((c) => (
                <CampaignRow key={c.id} c={c} />
              ))}
            </ul>
          </section>
        )}
        <Features />
        {canUseFolders() && (
          <div className="lobby-imports">
            <Button
              variant="ghost"
              icon={IconBackupFolder}
              onClick={() => void runBackup(importFromFolder)}
            >
              Import from Folder…
            </Button>
          </div>
        )}

        {creating && (
          <NewCampaignDialog
            onClose={() => {
              setCreating(false);
            }}
          />
        )}
        {invite && <JoinInviteDialog invite={invite} />}
      </div>
    </main>
  );
}

const FEATURES = [
  {
    Icon: IconMembers,
    title: "P2P & Offline",
    description: "No server required. Play together or keep playing offline.",
  },
  {
    Icon: IconLibraries,
    title: "Pluggable",
    description: "Extensions bring in new systems and tools.",
  },
  {
    Icon: IconFog,
    title: "Fog & Lighting",
    description: "Dynamic atmosphere, visibility, and concealment.",
  },
  {
    Icon: IconDraw,
    title: "Drawing Tools",
    description: "Sketch maps and mark the table in real time.",
  },
  {
    Icon: IconPhone,
    title: "Mobile Responsive",
    description: "Keep the table close on phones and tablets.",
  },
];

/** What the table offers, below the backdrop. */
function Features() {
  return (
    <section className="lobby-features" aria-labelledby="features-title">
      <h2 id="features-title" className="eyebrow">
        At the Table
      </h2>
      <ul className="lobby-features-list">
        {FEATURES.map(({ Icon, title, description }) => (
          <li key={title}>
            <Icon size={28} />
            <strong>{title}</strong>
            <span>{description}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Make a campaign with the tutorial's tiny dungeon in it, and open it. */
function TutorialButton() {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="ghost"
      icon={IconHelp}
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void createTutorialCampaign(device.value.name || "GM").then(goToCampaign);
      }}
    >
      Take a Tour
    </Button>
  );
}

/**
 * A lobby modal, shown as soon as it mounts. The parent unmounts it on
 * onClose, which the dialog fires however it closes.
 */
function LobbyModal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // In a layout effect, so a menu item's morph catches it (ui/morph.ts).
  useLayoutEffect(() => {
    const d = dialogRef.current;
    if (d)
      showFromOrigin(d, () => {
        d.showModal();
      });
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="lobby-modal panel window"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        closeModal(e);
      }}
      onClose={onClose}
    >
      <h2 id={titleId} className="eyebrow">
        {title}
      </h2>
      {children}
    </dialog>
  );
}

/** Closes the modal the event's control sits in, shrinking it back into what opened it. */
function closeModal(e: { currentTarget: Element }) {
  const d = e.currentTarget.closest("dialog");
  if (d)
    void leave(d, () => {
      d.close();
    });
}

function CampaignRow({ c }: { c: CampaignSummary }) {
  const [confirming, setConfirming] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const trigger = menuTrigger((x, y) => {
    setMenu({ x, y });
  });

  return (
    <li className="campaign-row">
      <button
        type="button"
        className="campaign-open"
        data-campaign-id={c.id}
        onClick={() => {
          goToCampaign(c.id);
        }}
        {...trigger}
      >
        <span className="campaign-name">{c.name}</span>
        <span className="campaign-meta">
          {c.role === "gm" ? "GM" : "Player"} · {getSystem(c.systemId).name} · opened{" "}
          {ago(c.lastOpenedAt)}
        </span>
      </button>
      {menu && (
        <ContextMenu
          {...menu}
          label={`${c.name} actions`}
          items={[
            {
              label: "Export Backup…",
              Icon: IconExport,
              onSelect: () => void runBackup(() => exportBackupFile(c.id, c.name)),
            },
            "divider",
            {
              label: "Delete…",
              Icon: IconDelete,
              danger: true,
              onSelect: () => {
                setConfirming(true);
              },
            },
          ]}
          onClose={() => {
            setMenu(null);
          }}
        />
      )}
      {confirming && (
        <DeleteCampaignDialog
          campaignName={c.name}
          onClose={() => {
            setConfirming(false);
          }}
          onConfirm={() => void deleteLocalCampaign(c.id)}
        />
      )}
    </li>
  );
}

function DeleteCampaignDialog({
  campaignName,
  onClose,
  onConfirm,
}: {
  campaignName: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <LobbyModal title="Delete Campaign?" onClose={onClose}>
      <p>
        Remove <strong>{campaignName}</strong> from this device? This cannot be undone.
      </p>
      <div className="form-actions">
        <Button variant="ghost" autoFocus onClick={closeModal}>
          Cancel
        </Button>
        <Button
          variant="danger"
          onClick={(e) => {
            onConfirm();
            closeModal(e);
          }}
        >
          Delete from This Device
        </Button>
      </div>
    </LobbyModal>
  );
}

function NewCampaignDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [yourName, setYourName] = useState(device.value.name);
  const [systemId, setSystemId] = useState(NO_SYSTEM_ID);
  const [busy, setBusy] = useState(false);
  const system = listSystems().find((s) => s.id === systemId);

  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!name.trim() || !yourName.trim() || !system) return;
    setBusy(true);
    setDeviceName(yourName.trim());
    const id = await createCampaign(name.trim(), yourName.trim(), system.id);
    goToCampaign(id);
  }

  return (
    <LobbyModal title="New Campaign" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)}>
        <label className="field">
          Campaign name
          <input
            name="name"
            value={name}
            onInput={(e) => {
              setName(e.currentTarget.value);
            }}
            placeholder="The Lost Barrows"
            // The field is the dialog's one input.
            // react-doctor-disable-next-line react-doctor/no-autofocus
            autoFocus
            required
          />
        </label>
        <YourNameField value={yourName} onChange={setYourName} />
        <label className="field">
          System
          <select
            name="system"
            value={systemId}
            onChange={(e) => {
              setSystemId(e.currentTarget.value);
            }}
            required
          >
            <option value="" disabled>
              Choose a system
            </option>
            {listSystems().map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <div className="form-actions">
          <Button variant="ghost" onClick={closeModal}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={busy || !name.trim() || !yourName.trim()}
          >
            Create Campaign
          </Button>
        </div>
      </form>
    </LobbyModal>
  );
}

function JoinInviteDialog({ invite }: { invite: NonNullable<typeof pendingInvite.value> }) {
  const [yourName, setYourName] = useState(device.value.name);

  function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!yourName.trim()) return;
    setDeviceName(yourName.trim());
    const id = joinCampaign(invite);
    pendingInvite.value = null;
    goToCampaign(id);
  }

  return (
    <LobbyModal title="Join a Campaign" onClose={() => (pendingInvite.value = null)}>
      <p>You&apos;ve been invited to a campaign.</p>
      <form
        onSubmit={(e) => {
          submit(e);
        }}
      >
        {/* The field is the dialog's one input. */}
        <YourNameField value={yourName} onChange={setYourName} autoFocus />
        <div className="form-actions">
          <Button variant="ghost" onClick={closeModal}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={!yourName.trim()}>
            Join
          </Button>
        </div>
      </form>
    </LobbyModal>
  );
}

export default Lobby;
