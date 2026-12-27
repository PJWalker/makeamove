import { Counter } from "../../workspace/sheetParts";
import { commaListOf, formatCommaList } from "../../lib/list";
import { useCampaign } from "../../workspace/campaignContext";
import { setData } from "../../workspace/commands/characters";
import type useSheet from "../../workspace/sheetModel";
import { LABELS, playbookById } from "./playbooks";
import {
  BEACON_DRIVES,
  BULL_HEART_ROLES,
  DOOM_TRIGGERS,
  JANUS_OBLIGATIONS,
  PROTEGE_RESOURCES,
  SANCTUARY_DOWNSIDES,
  SANCTUARY_FEATURES,
} from "./playbookOptions";

type Sheet = ReturnType<typeof useSheet>;

const MAX_DOOM = 5;
const MAX_BURN = 3;

/** What a ticked item is saved as: the saved list is split at commas, so an item can't hold one. */
const savedItem = (item: string): string => item.replaceAll(",", "");

function ChecklistField({
  sheet,
  field,
  items,
  prefix = "",
}: {
  sheet: Sheet;
  field: string;
  items: readonly string[];
  prefix?: string;
}) {
  const context = useCampaign();
  const { c, editable } = sheet;
  const selected = new Set(commaListOf(c.data[field]));
  const toggle = (value: string) => {
    const next = new Set(selected);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    context.execute(setData, { id: c.id, key: field, value: formatCommaList([...next]) });
  };
  return (
    <ul className="masks-checklist">
      {items.map((item) => (
        <li key={item}>
          <label>
            <input
              type="checkbox"
              checked={selected.has(savedItem(item))}
              disabled={!editable}
              onChange={() => {
                toggle(savedItem(item));
              }}
            />
            <span>
              {prefix}
              {item}
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}

function BeaconExtras({ sheet }: { sheet: Sheet }) {
  const markedCount = commaListOf(sheet.c.data["beaconDrives"]).length;
  return (
    <details className="masks-details" open>
      <summary>Drives ({String(markedCount)} marked)</summary>
      <ChecklistField sheet={sheet} field="beaconDrives" items={BEACON_DRIVES} />
    </details>
  );
}

function BullExtras({ sheet }: { sheet: Sheet }) {
  const context = useCampaign();
  const { c, editable } = sheet;
  const selectedRoles = new Set(commaListOf(c.data["bullRoles"]));
  const toggleRole = (roleId: string) => {
    const next = new Set(selectedRoles);
    if (next.has(roleId)) next.delete(roleId);
    else next.add(roleId);
    context.execute(setData, { id: c.id, key: "bullRoles", value: formatCommaList([...next]) });
  };
  return (
    <details className="masks-details" open>
      <summary>The Bull’s Heart</summary>
      <div className="masks-inline-row">
        <label className="field">
          Love
          <input
            type="text"
            value={String(c.data["bullLove"] ?? "")}
            disabled={!editable}
            onChange={(event) => {
              context.execute(setData, {
                id: c.id,
                key: "bullLove",
                value: event.currentTarget.value,
              });
            }}
          />
        </label>
        <label className="field">
          Rival
          <input
            type="text"
            value={String(c.data["bullRival"] ?? "")}
            disabled={!editable}
            onChange={(event) => {
              context.execute(setData, {
                id: c.id,
                key: "bullRival",
                value: event.currentTarget.value,
              });
            }}
          />
        </label>
      </div>
      <ul className="masks-checklist">
        {BULL_HEART_ROLES.map((role) => (
          <li key={role.id}>
            <label>
              <input
                type="checkbox"
                checked={selectedRoles.has(role.id)}
                disabled={!editable}
                onChange={() => {
                  toggleRole(role.id);
                }}
              />
              <span>
                <strong>{role.name}:</strong> {role.text}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </details>
  );
}

function DoomedExtras({ sheet }: { sheet: Sheet }) {
  const context = useCampaign();
  const { c, editable } = sheet;
  const doom = Number(c.data["doomTrack"] ?? 0);
  return (
    <details className="masks-details" open>
      <summary>Doom, Nemesis & Sanctuary</summary>
      <Counter
        label="Doom Track"
        value={doom}
        max={MAX_DOOM}
        disabled={!editable}
        onChange={(by) => {
          context.execute(setData, {
            id: c.id,
            key: "doomTrack",
            value: Math.max(0, Math.min(MAX_DOOM, doom + by)),
          });
        }}
      />
      <label className="field">
        Nemesis
        <input
          type="text"
          value={String(c.data["nemesis"] ?? "")}
          disabled={!editable}
          onChange={(event) => {
            context.execute(setData, {
              id: c.id,
              key: "nemesis",
              value: event.currentTarget.value,
            });
          }}
        />
      </label>
      <p className="masks-note">What brings your doom closer (choose two):</p>
      <ChecklistField sheet={sheet} field="doomTriggers" items={DOOM_TRIGGERS} />
      <p className="masks-note">Sanctuary features (3) & downsides (2):</p>
      <ChecklistField sheet={sheet} field="sanctuaryFeatures" items={SANCTUARY_FEATURES} />
      <ChecklistField
        sheet={sheet}
        field="sanctuaryDownsides"
        items={SANCTUARY_DOWNSIDES}
        prefix="Downside: "
      />
    </details>
  );
}

function JanusExtras({ sheet }: { sheet: Sheet }) {
  const context = useCampaign();
  const { c, editable } = sheet;
  return (
    <details className="masks-details" open>
      <summary>The Mask & Secret Identity</summary>
      <label className="field">
        Mask’s Label
        <select
          value={String(c.data["maskLabel"] ?? "danger")}
          disabled={!editable}
          onChange={(event) => {
            context.execute(setData, {
              id: c.id,
              key: "maskLabel",
              value: event.currentTarget.value,
            });
          }}
        >
          {LABELS.flatMap((label) =>
            label.id === "mundane"
              ? []
              : [
                  <option key={label.id} value={label.id}>
                    {label.name}
                  </option>,
                ],
          )}
        </select>
      </label>
      <p className="masks-note">Civilian obligations (choose three):</p>
      {JANUS_OBLIGATIONS.map((group) => (
        <div key={group.group}>
          <p className="masks-note">{group.group}</p>
          <ChecklistField sheet={sheet} field="janusObligations" items={group.options} />
        </div>
      ))}
    </details>
  );
}

function NovaExtras({ sheet }: { sheet: Sheet }) {
  const context = useCampaign();
  const { c, editable } = sheet;
  const burn = Number(c.data["burn"] ?? 0);
  return (
    <div className="masks-inline-row">
      <Counter
        label="Burn"
        value={burn}
        max={MAX_BURN}
        disabled={!editable}
        onChange={(by) => {
          context.execute(setData, {
            id: c.id,
            key: "burn",
            value: Math.max(0, Math.min(MAX_BURN, burn + by)),
          });
        }}
      />
    </div>
  );
}

function ProtegeExtras({ sheet }: { sheet: Sheet }) {
  const context = useCampaign();
  const { c, editable } = sheet;
  return (
    <details className="masks-details" open>
      <summary>Mentor & Resources</summary>
      <div className="masks-inline-row">
        <label className="field">
          Mentor Embodies
          <select
            value={String(c.data["mentorEmbodies"] ?? "savior")}
            disabled={!editable}
            onChange={(event) => {
              context.execute(setData, {
                id: c.id,
                key: "mentorEmbodies",
                value: event.currentTarget.value,
              });
            }}
          >
            {LABELS.map((label) => (
              <option key={label.id} value={label.id}>
                {label.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Mentor Denies
          <select
            value={String(c.data["mentorDenies"] ?? "danger")}
            disabled={!editable}
            onChange={(event) => {
              context.execute(setData, {
                id: c.id,
                key: "mentorDenies",
                value: event.currentTarget.value,
              });
            }}
          >
            {LABELS.map((label) => (
              <option key={label.id} value={label.id}>
                {label.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="masks-note">Mentor’s resources (choose up to three):</p>
      <ChecklistField sheet={sheet} field="mentorResources" items={PROTEGE_RESOURCES} />
    </details>
  );
}

function PlaybookSpecific({ playbookId, sheet }: { playbookId: string; sheet: Sheet }) {
  switch (playbookId) {
    case "beacon": {
      return <BeaconExtras sheet={sheet} />;
    }
    case "bull": {
      return <BullExtras sheet={sheet} />;
    }
    case "doomed": {
      return <DoomedExtras sheet={sheet} />;
    }
    case "janus": {
      return <JanusExtras sheet={sheet} />;
    }
    case "nova": {
      return <NovaExtras sheet={sheet} />;
    }
    case "protege": {
      return <ProtegeExtras sheet={sheet} />;
    }
    default: {
      return null;
    }
  }
}

function PlaybookExtrasSection({ sheet }: { sheet: Sheet }) {
  const context = useCampaign();
  const { c, editable } = sheet;
  const playbook = playbookById(c.data["classId"]);
  if (!playbook) return null;

  return (
    <section className="form-section sheet-section" aria-label="Playbook Details">
      <h3 className="sheet-heading">{playbook.name}</h3>
      <p className="masks-note">{playbook.tagline}</p>

      <details className="masks-details">
        <summary>
          Moment of Truth {c.data["momentUnlocked"] === true ? "(Unlocked)" : "(Locked)"}
        </summary>
        <p>{playbook.momentOfTruth}</p>
        {editable && (
          <label className="check-option">
            <input
              type="checkbox"
              checked={c.data["momentUnlocked"] === true}
              onChange={(event) => {
                context.execute(setData, {
                  id: c.id,
                  key: "momentUnlocked",
                  value: event.currentTarget.checked,
                });
              }}
            />
            Moment of Truth unlocked
          </label>
        )}
      </details>

      <details className="masks-details">
        <summary>Team Moves</summary>
        <p>
          <strong>Triumphant celebration:</strong> {playbook.teamMoves.celebration}
        </p>
        <p>
          <strong>Vulnerability or weakness:</strong> {playbook.teamMoves.vulnerability}
        </p>
      </details>

      <PlaybookSpecific playbookId={playbook.id} sheet={sheet} />
    </section>
  );
}

export default PlaybookExtrasSection;
