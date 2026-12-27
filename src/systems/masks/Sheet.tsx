import { useState } from "react";
import { SheetFrame, SheetSectionView } from "../../workspace/DeclarativeSheet";
import type { SheetProps as SheetProperties } from "../../workspace/DeclarativeSheet";
import useSheet from "../../workspace/sheetModel";
import { Counter } from "../../workspace/sheetParts";
import Button from "../../ui/Button";
import { IconLock, IconRoll } from "../../ui/icons";
import { commaListOf } from "../../lib/list";
import parseInputNumber from "../../lib/number";
import { signedStr as signedString } from "../../workspace/actionPresentation";
import { useCampaign } from "../../workspace/campaignContext";
import { setData, setScore, toggleCondition } from "../../workspace/commands/characters";
import { roll } from "../../workspace/commands/chat";
import { shiftLabels, takeAdvance, toggleLockLabel } from "./commands";
import { CONDITIONS, LABELS, playbookById } from "./playbooks";
import PlaybookExtrasSection from "./PlaybookExtras";
import {
  MAX_LABEL,
  MAX_PC_CONDITIONS,
  MAX_POTENTIAL,
  MIN_LABEL,
  canAdvance,
  canTakeMajorAdvance,
  isTakenOut,
  markPotential,
} from "./rules";

type Sheet = ReturnType<typeof useSheet>;

const DEFAULT_VILLAIN_CONDITIONS = 3;

function LabelsSection({ sheet }: { sheet: Sheet }) {
  const context = useCampaign();
  const { c, editable } = sheet;
  const locked = new Set(commaListOf(c.data["lockedLabels"]));
  const [up, setUp] = useState<string>("danger");
  const [down, setDown] = useState<string>("mundane");
  const [shiftNote, setShiftNote] = useState<string>("");

  const handleShift = () => {
    const result = context.execute(shiftLabels, { characterId: c.id, up, down });
    if (!result?.ok) {
      setShiftNote("Choose two different unlocked Labels.");
    } else if (result.markCondition) {
      setShiftNote("That shift would pass +3 or -2 — mark a condition instead (GM’s choice).");
    } else {
      setShiftNote("");
    }
  };

  return (
    <section className="form-section sheet-section" aria-label="Labels">
      <h3 className="sheet-heading">Labels</h3>
      <ul className="masks-labels">
        {LABELS.map((label) => {
          const value = c.scores[label.id] ?? 0;
          const isLocked = locked.has(label.id);
          return (
            <li key={label.id} className="masks-label-row">
              <Button
                variant="secondary"
                className="masks-label-roll"
                aria-label={`Roll ${label.name} (${signedString(value)})`}
                onClick={() => {
                  void context.execute(roll, {
                    formula: `2d6${value === 0 ? "" : signedString(value)}[${label.name}]`,
                    comment: `${c.name} — ${label.name}`,
                  });
                }}
              >
                <span>
                  <IconRoll size={16} /> {label.name}
                </span>
                <span className="masks-label-val">{signedString(value)}</span>
              </Button>
              <input
                className="stat-score"
                type="number"
                min={MIN_LABEL}
                max={MAX_LABEL}
                aria-label={`${label.name} score`}
                value={value}
                disabled={!editable || isLocked}
                onChange={(event) => {
                  const next = parseInputNumber(event.currentTarget.value);
                  if (
                    next !== undefined &&
                    Number.isInteger(next) &&
                    next >= MIN_LABEL &&
                    next <= MAX_LABEL
                  ) {
                    context.execute(setScore, { id: c.id, stat: label.id, score: next });
                  }
                }}
              />
              <Button
                variant={isLocked ? "primary" : "ghost"}
                aria-pressed={isLocked}
                aria-label={isLocked ? `Unlock ${label.name}` : `Lock ${label.name}`}
                title={isLocked ? "Label locked" : "Lock Label"}
                disabled={!editable}
                onClick={() => {
                  context.execute(toggleLockLabel, { characterId: c.id, label: label.id });
                }}
              >
                <IconLock size={14} />
              </Button>
            </li>
          );
        })}
      </ul>
      {editable && (
        <div className="masks-shift-bar">
          <select
            aria-label="Label to shift up"
            value={up}
            onChange={(event) => {
              setUp(event.target.value);
            }}
          >
            {LABELS.map((label) => (
              <option key={label.id} value={label.id} disabled={locked.has(label.id)}>
                +1 {label.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Label to shift down"
            value={down}
            onChange={(event) => {
              setDown(event.target.value);
            }}
          >
            {LABELS.map((label) => (
              <option key={label.id} value={label.id} disabled={locked.has(label.id)}>
                -1 {label.name}
              </option>
            ))}
          </select>
          <Button variant="secondary" onClick={handleShift}>
            Shift
          </Button>
        </div>
      )}
      {shiftNote && <p className="masks-warning">{shiftNote}</p>}
    </section>
  );
}

function ConditionsSection({ sheet, maxConditions }: { sheet: Sheet; maxConditions: number }) {
  const context = useCampaign();
  const { c, editable } = sheet;
  const markedSet = new Set(c.conditions);
  const markedCount = CONDITIONS.filter((cond) => markedSet.has(cond.id)).length;
  const takenOut = isTakenOut(markedCount, maxConditions);
  const isNpc = c.kind === "npc";

  return (
    <section className="form-section sheet-section" aria-label="Conditions">
      <h3 className="sheet-heading">
        Conditions ({String(markedCount)}/{String(maxConditions)})
      </h3>
      <ul className="masks-conditions">
        {CONDITIONS.map((cond) => {
          const checked = markedSet.has(cond.id);
          return (
            <li key={cond.id} className="masks-condition">
              <label className="masks-condition-row">
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!editable}
                  onChange={() => {
                    context.execute(toggleCondition, { id: c.id, condition: cond.id });
                  }}
                />
                <span>
                  <strong>{cond.name}</strong>{" "}
                  {!isNpc && <span className="muted">({cond.penalty})</span>}
                </span>
              </label>
              {!isNpc && checked && (
                <p className="masks-condition-meta">To clear: {cond.clearAction}.</p>
              )}
              {isNpc && checked && (
                <p className="masks-condition-meta">
                  Condition moves: {cond.villainMoves.join(" · ")}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {takenOut && (
        <p className="masks-warning">
          {isNpc
            ? "All conditions marked — if they must mark another, they are definitively defeated."
            : "All five conditions marked — if you must mark another, you are taken out."}
        </p>
      )}
    </section>
  );
}

function PotentialSection({ sheet }: { sheet: Sheet }) {
  const context = useCampaign();
  const { c, editable } = sheet;
  const potential = Number(c.data["potential"] ?? 0);
  const advances = Number(c.data["advances"] ?? 0);
  const playbook = playbookById(c.data["classId"]);
  const ready = canAdvance(potential);
  const majorUnlocked = canTakeMajorAdvance(advances);

  return (
    <section className="form-section sheet-section" aria-label="Potential and Advancement">
      <h3 className="sheet-heading">Potential & Advancement</h3>
      <div className="sheet-vitals">
        <Counter
          label="Potential"
          value={potential}
          max={MAX_POTENTIAL}
          disabled={!editable}
          onChange={(by) => {
            context.execute(setData, {
              id: c.id,
              key: "potential",
              value: markPotential(potential, by),
            });
          }}
        />
        <Counter
          label="Advances"
          value={advances}
          disabled={!editable}
          onChange={(by) => {
            context.execute(setData, {
              id: c.id,
              key: "advances",
              value: Math.max(0, advances + by),
            });
          }}
        />
      </div>
      {editable && ready && (
        <div className="sheet-advancement">
          <span>Potential full!</span>
          <Button
            onClick={() => {
              context.execute(takeAdvance, { characterId: c.id });
            }}
          >
            Advance (Clear Potential)
          </Button>
        </div>
      )}
      {playbook && (
        <details className="masks-details">
          <summary>
            Advancement list{" "}
            {majorUnlocked ? "(major advances unlocked)" : `(${String(advances)}/5 for major)`}
          </summary>
          <p className="masks-note">Standard advances:</p>
          <ul className="masks-checklist">
            {playbook.advancements.map((item) => (
              <li key={item}>• {item}</li>
            ))}
          </ul>
          <p className="masks-note">
            After 5 advances {majorUnlocked ? "(available now)" : "(locked)"}:
          </p>
          <ul className="masks-checklist">
            {playbook.majorAdvancements.map((item) => (
              <li key={item}>• {item}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

export function MasksSheet(properties: SheetProperties) {
  const sheet = useSheet(properties);
  const playbook = playbookById(sheet.c.data["classId"]);
  return (
    <SheetFrame {...sheet}>
      <SheetSectionView {...sheet} section={{ kind: "header" }} />
      <SheetSectionView {...sheet} section={{ kind: "choices", choices: ["playbook"] }} />
      <LabelsSection sheet={sheet} />
      <ConditionsSection sheet={sheet} maxConditions={MAX_PC_CONDITIONS} />
      <PotentialSection sheet={sheet} />
      <SheetSectionView {...sheet} section={{ kind: "modifiers", label: "Bonuses" }} />
      <PlaybookExtrasSection sheet={sheet} />
      <SheetSectionView {...sheet} section={{ kind: "actions", label: "Moves" }} />
      <SheetSectionView
        {...sheet}
        section={{
          kind: "text",
          label: "Hero & Story",
          fields: [
            { field: "realName", label: "Real Name" },
            { field: "look", label: "Look" },
            { field: "abilities", label: "Abilities" },
            {
              field: "influence",
              label: "Influence",
              placeholder:
                playbook?.influence ??
                "Who has Influence over you, and who do you have Influence over?",
            },
            {
              field: "relationships",
              label: "Relationships",
              placeholder: playbook?.relationships.join(" ") ?? "",
            },
            {
              field: "backstory",
              label: "Backstory",
              placeholder: playbook?.backstory.join(" ") ?? "",
            },
            { field: "notes", label: "Notes" },
          ],
        }}
      />
    </SheetFrame>
  );
}

export function MasksNpcSheet(properties: SheetProperties) {
  const sheet = useSheet(properties);
  const rawMax = Number(sheet.c.data["maxConditions"] ?? DEFAULT_VILLAIN_CONDITIONS);
  const maxConditions = Math.max(
    1,
    Math.min(MAX_PC_CONDITIONS, rawMax || DEFAULT_VILLAIN_CONDITIONS),
  );
  return (
    <SheetFrame {...sheet}>
      <SheetSectionView {...sheet} section={{ kind: "header" }} />
      <SheetSectionView
        {...sheet}
        section={{
          kind: "fields",
          label: "Threat Level",
          items: [
            {
              field: "maxConditions",
              label: "Max Conditions (1–5)",
              type: "number",
              min: 1,
              max: MAX_PC_CONDITIONS,
            },
          ],
        }}
      />
      <ConditionsSection sheet={sheet} maxConditions={maxConditions} />
      <SheetSectionView {...sheet} section={{ kind: "npcFields" }} />
      <SheetSectionView
        {...sheet}
        section={{ kind: "text", fields: [{ field: "notes", label: "Notes" }] }}
      />
    </SheetFrame>
  );
}
