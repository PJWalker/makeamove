import { useState } from "react";
import type useSheet from "../../workspace/sheetModel";
import { commaListOf } from "../../lib/list";
import Button from "../../ui/Button";
import { ContextMenu } from "../../ui/ContextMenu";
import { IconAdd, IconLock, IconRemove, IconRoll, IconUnlock } from "../../ui/icons";
import menuTrigger from "../../ui/menuTrigger";
import { signedStr as signedString } from "../../workspace/actionPresentation";
import { useCampaign } from "../../workspace/campaignContext";
import { setData } from "../../workspace/commands/characters";
import { roll } from "../../workspace/commands/chat";
import { shiftOneLabel, toggleLockLabel } from "./commands";
import { LABELS } from "./playbooks";
import { MAX_LABEL, MIN_LABEL } from "./rules";

const STEPS = Array.from({ length: MAX_LABEL - MIN_LABEL + 1 }, (_, index) => MIN_LABEL + index);

type Label = (typeof LABELS)[number];
type Sheet = ReturnType<typeof useSheet>;

/** The five Labels on their tracks: click one to roll it, right-click to lock it. */
function LabelsSection({ sheet }: { sheet: Sheet }) {
  const context = useCampaign();
  const { c, editable } = sheet;
  const locked = new Set(commaListOf(c.data["lockedLabels"]));
  const [menu, setMenu] = useState<{ x: number; y: number; label: Label } | null>(null);
  /** Said when a shift runs off the end of the track. */
  const [stuck, setStuck] = useState("");

  const shift = (label: Label, up: boolean) => {
    const moved = context.execute(shiftOneLabel, { characterId: c.id, label: label.id, up });
    setStuck(
      moved
        ? ""
        : `${label.name} is already at ${signedString(up ? MAX_LABEL : MIN_LABEL)}. Mark a condition instead.`,
    );
  };

  return (
    <section className="form-section sheet-section" aria-label="Labels">
      <h3 className="sheet-heading">Labels</h3>
      <ul className="masks-labels">
        {LABELS.map((label) => (
          <LabelRow
            key={label.id}
            label={label}
            value={c.scores[label.id] ?? 0}
            locked={locked.has(label.id)}
            editable={editable}
            onRoll={(formula) =>
              void context.execute(roll, { formula, comment: `${c.name} — ${label.name}` })
            }
            onShift={(up) => {
              shift(label, up);
            }}
            onMenu={(x, y) => {
              setMenu({ x, y, label });
            }}
          />
        ))}
      </ul>
      {stuck && <p className="masks-warning">{stuck}</p>}
      <BalanceWarning
        balance={Number(c.data["labelBalance"] ?? 0)}
        onDismiss={
          editable
            ? () => context.execute(setData, { id: c.id, key: "labelBalance", value: 0 })
            : undefined
        }
      />
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={[
            {
              label: `${locked.has(menu.label.id) ? "Unlock" : "Lock"} ${menu.label.name}`,
              Icon: locked.has(menu.label.id) ? IconUnlock : IconLock,
              onSelect: () =>
                context.execute(toggleLockLabel, { characterId: c.id, label: menu.label.id }),
            },
          ]}
          onClose={() => {
            setMenu(null);
          }}
        />
      )}
    </section>
  );
}

function LabelRow({
  label,
  value,
  locked,
  editable,
  onRoll,
  onShift,
  onMenu,
}: {
  label: Label;
  value: number;
  locked: boolean;
  editable: boolean;
  onRoll: (formula: string) => void;
  onShift: (up: boolean) => void;
  onMenu: (x: number, y: number) => void;
}) {
  const shiftButton = (up: boolean) => (
    <Button
      variant="secondary"
      className="masks-label-shift"
      label={`Shift ${label.name} ${up ? "up" : "down"}`}
      disabled={!editable || locked}
      onClick={() => {
        onShift(up);
      }}
    >
      {up ? <IconAdd size={16} /> : <IconRemove size={16} />}
    </Button>
  );
  return (
    <li
      className="masks-label-row"
      data-locked={locked || undefined}
      {...(editable ? menuTrigger(onMenu) : {})}
    >
      <Button
        variant="ghost"
        className="masks-label-roll"
        aria-label={`Roll ${label.name} (${signedString(value)})`}
        title={
          editable ? `Roll ${label.name}. Right-click to ${locked ? "un" : ""}lock.` : undefined
        }
        onClick={() => {
          onRoll(`2d6${value < 0 ? "-" : "+"}${String(Math.abs(value))}[${label.name}]`);
        }}
      >
        <IconRoll size={16} /> {label.name}
        {locked && <IconLock size={14} />}
      </Button>
      {shiftButton(false)}
      <ol className="masks-track" aria-hidden="true">
        {STEPS.map((step) => (
          <li key={step} data-current={step === value || undefined}>
            {step > 0 ? signedString(step) : String(step).replace("-", "−")}
          </li>
        ))}
      </ol>
      {shiftButton(true)}
    </li>
  );
}

const times = (n: number) => (n === 1 ? "a Label" : `${String(n)} Labels`);

/** Labels shift in pairs, one up and one down; this shows while a shift is missing its other half. */
function BalanceWarning({
  balance,
  onDismiss,
}: {
  balance: number;
  onDismiss: (() => void) | undefined;
}) {
  if (balance === 0) return null;
  const [done, missing] = balance > 0 ? ["up", "down"] : ["down", "up"];
  return (
    <output className="masks-unbalanced">
      <span className="masks-warning">
        You’ve shifted {times(Math.abs(balance))} {done}, but nothing {missing} to match.
      </span>
      {onDismiss && (
        <Button variant="ghost" onClick={onDismiss}>
          Dismiss
        </Button>
      )}
    </output>
  );
}

export default LabelsSection;
