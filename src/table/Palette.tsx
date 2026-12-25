import { Fragment } from "react";
import type { ReactNode, RefObject } from "react";
import Avatar from "../ui/Avatar";
import { PROMINENT_ICON_SIZE } from "../ui/icons";
import { ContextMenu } from "../ui/ContextMenu";
import type { Campaign } from "../campaign/campaign";
import { useQuery } from "../ui/useQuery";
import { useCampaign } from "../workspace/campaignContext";
import { argSlotId, entityKindLabel, resolvedPreview } from "./paletteModel";
import { usePalette } from "./usePalette";
import type { PaletteState } from "./usePalette";

const SUBJECT_INPUT_PX = 92;
const COMPACT_INPUT_PX = 18;
const TARGET_INPUT_PX = 104;
const ARG_INPUT_PX = 108;
const VERB_TOKEN_ICON_PX = 18;

/** The command palette: Subject (avatar anchor), Verb, Object (target well), and extra-argument tray. */
function Palette({ campaign }: { campaign: Campaign }) {
  const context = useCampaign();
  const open = useQuery(context.table.paletteOpen);
  return open ? <PaletteBody campaign={campaign} /> : null;
}

function PaletteBody({ campaign }: { campaign: Campaign }) {
  const { rootRef, listRef, handleKeyDown, menu, setMenu, note, state } = usePalette(campaign);
  return (
    // Arrow/Enter/Tab handling for the whole palette lives on the dialog.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <dialog
      open
      className="palette panel"
      aria-label="Command palette"
      ref={rootRef}
      onKeyDown={handleKeyDown}
    >
      <PaletteBar p={state} />
      <PaletteTray p={state} />
      <PaletteList p={state} listRef={listRef} />
      {menu && (
        <ContextMenu
          {...menu}
          onClose={() => {
            setMenu(null);
          }}
        />
      )}
      <output className="palette-note">{note}</output>
    </dialog>
  );
}

function PaletteSubject({ p }: { p: PaletteState }) {
  const { focus, focusSlot, subject, committed, uses, queries, setSlotQuery, registerInput } = p;
  const dimmed = !committed && focus === "verb" && !uses.subject;
  const isFocused = focus === "subject";
  const showName = !isFocused && Boolean(subject && !subject.isSelf);

  return (
    <label
      className={`palette-subject${dimmed ? " palette-slot-dim" : ""}`}
      data-focused={isFocused}
      data-has-name={showName}
      title={subject ? subject.name : "No subject"}
    >
      {subject ? (
        <Avatar id={subject.id} name={subject.name} />
      ) : (
        <span className="palette-subject-empty" aria-hidden="true">
          ?
        </span>
      )}
      {showName && subject && <span className="palette-subject-name">{subject.name}</span>}
      <input
        ref={registerInput("subject")}
        className={isFocused ? "palette-mini-input" : "palette-hidden-input"}
        style={isFocused ? { width: SUBJECT_INPUT_PX } : undefined}
        type="text"
        aria-label="Subject"
        placeholder={subject ? subject.name : "Who…"}
        autoComplete="off"
        spellCheck={false}
        value={queries.subject}
        onFocus={() => {
          if (!isFocused) focusSlot("subject", "end");
        }}
        onInput={(e) => {
          setSlotQuery("subject", e.currentTarget.value);
        }}
      />
    </label>
  );
}

function PaletteObject({ p }: { p: PaletteState }) {
  const { focus, focusSlot, object, previewAction, uses, queries, setSlotQuery, registerInput } = p;
  const isFocused = focus === "object";
  const dimmed = !uses.object;
  const prep = previewAction?.preposition ?? "on";
  const showToken = Boolean(object && (!isFocused || queries.object === ""));
  const showPlaceholder = !isFocused && !object;

  return (
    <label
      className={`palette-target${dimmed ? " palette-slot-dim" : ""}`}
      data-focused={isFocused}
    >
      <span className="palette-prep">{prep}</span>
      {showToken && object && (
        <>
          <span className="palette-avatar-sm">
            <Avatar id={object.id} name={object.name} />
          </span>
          <span className="palette-target-name">{object.name}</span>
        </>
      )}
      {showPlaceholder && <span className="palette-target-empty">target…</span>}
      <input
        ref={registerInput("object")}
        className={isFocused ? "palette-mini-input" : "palette-hidden-input"}
        style={isFocused ? { width: showToken ? COMPACT_INPUT_PX : TARGET_INPUT_PX } : undefined}
        type="text"
        aria-label="Object"
        placeholder={object ? "" : "target…"}
        autoComplete="off"
        spellCheck={false}
        value={queries.object}
        onFocus={() => {
          if (!isFocused) focusSlot("object", "end");
        }}
        onInput={(e) => {
          setSlotQuery("object", e.currentTarget.value);
        }}
      />
    </label>
  );
}

function PaletteBar({ p }: { p: PaletteState }) {
  const {
    focus,
    focusSlot,
    committed,
    uncommitVerb,
    queries,
    setSlotQuery,
    registerInput,
    verbResults,
    activeIndex,
  } = p;

  return (
    <div className="palette-bar">
      <PaletteSubject p={p} />
      <label className="palette-verb" data-focused={focus === "verb"}>
        {committed ? (
          <button
            type="button"
            className="palette-verb-token"
            onClick={() => {
              uncommitVerb(true);
            }}
          >
            {committed.icon && <committed.icon size={VERB_TOKEN_ICON_PX} />}
            <span>{committed.title}</span>
          </button>
        ) : (
          <input
            ref={registerInput("verb")}
            className="palette-input"
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={
              verbResults[activeIndex] ? `palette-${String(activeIndex)}` : undefined
            }
            aria-label="Search actions"
            placeholder="Search actions, moves, or roll 2d6+1…"
            autoComplete="off"
            spellCheck={false}
            value={queries.verb}
            onFocus={() => {
              if (focus !== "verb") focusSlot("verb", "end");
            }}
            onInput={(e) => {
              setSlotQuery("verb", e.currentTarget.value);
            }}
          />
        )}
      </label>
      <PaletteObject p={p} />
    </div>
  );
}

function PaletteTray({ p }: { p: PaletteState }) {
  const {
    focus,
    focusSlot,
    subject,
    object,
    committed,
    previewAction,
    argValues,
    queries,
    setSlotQuery,
    registerInput,
    canRunCommitted,
    executeCurrent,
  } = p;
  const trayAction = committed ?? (previewAction?.args?.length ? previewAction : null);
  const isPreview = !committed && Boolean(trayAction);

  return (
    <div className="palette-tray" data-preview={isPreview || !trayAction}>
      {trayAction?.args?.length ? (
        trayAction.args.map((arg, index) => {
          if (isPreview) {
            return (
              <span key={arg.key} className="palette-tray-ghost">
                {arg.label}
                {arg.required ? "" : "?"}
              </span>
            );
          }
          const slot = argSlotId(index);
          const chosen = argValues[arg.key];
          const query = queries.args[arg.key] ?? "";
          const showChip = Boolean(chosen && query === "");
          return (
            <label key={arg.key} className="palette-arg-field" data-focused={focus === slot}>
              <span className="palette-arg-key">{arg.label}</span>
              {showChip && chosen && <span className="palette-arg-val">{chosen.label}</span>}
              <input
                ref={registerInput(slot)}
                className="palette-mini-input"
                style={{ width: showChip ? COMPACT_INPUT_PX : ARG_INPUT_PX }}
                type="text"
                aria-label={arg.label}
                placeholder={chosen ? "" : (arg.placeholder ?? `${arg.label}…`)}
                autoComplete="off"
                spellCheck={false}
                value={query}
                onFocus={() => {
                  if (focus !== slot) focusSlot(slot, "end");
                }}
                onInput={(e) => {
                  setSlotQuery(slot, e.currentTarget.value, arg.key);
                }}
              />
            </label>
          );
        })
      ) : (
        <span className="palette-tray-idle">
          {resolvedPreview(previewAction, { subject, object }, argValues)}
        </span>
      )}
      {committed && canRunCommitted && (
        <button
          type="button"
          className="btn btn-primary palette-run-btn"
          onClick={() => {
            executeCurrent();
          }}
        >
          Run ↵
        </button>
      )}
    </div>
  );
}

interface ListRowModel {
  key: string;
  icon: ReactNode;
  title: ReactNode;
  detail?: string;
  /** What this row and the ones after it share, named once above them. */
  heading?: string;
  trailing?: ReactNode;
  unavailable?: boolean;
  handleClick: () => void;
  triggers?: ReturnType<PaletteState["rowTriggers"]>;
}

/** Rows in a row with the same detail (a character's name, say) give it up to one heading above them. */
function shareDetails(rows: ListRowModel[]): ListRowModel[] {
  return rows.map((row, index) => {
    const { detail, ...rest } = row;
    const sameAs = (other: ListRowModel | undefined) =>
      detail !== undefined && !row.unavailable && !other?.unavailable && other?.detail === detail;
    const first = !sameAs(rows[index - 1]);
    if (first && !sameAs(rows[index + 1])) return row;
    return first && detail ? { ...rest, heading: detail } : rest;
  });
}

function buildRows(p: PaletteState): { rows: ListRowModel[]; emptyText: string } {
  if (p.focus === "verb") {
    return {
      emptyText: p.queries.verb ? "No matches." : "Nothing recent yet. Start typing.",
      rows: shareDetails(
        p.verbResults.map((action, index) => {
          const off = action.available !== true;
          return {
            key: action.id,
            icon: action.icon ? <action.icon size={PROMINENT_ICON_SIZE} /> : null,
            title: (
              <>
                <span>{action.title}</span>
                {action.args?.map((arg) => (
                  <span key={arg.key} className="palette-arg-hint">
                    {arg.label}
                    {arg.required ? "" : "?"}
                  </span>
                ))}
              </>
            ),
            detail: action.available === true ? (action.detail ?? action.source) : action.available,
            trailing: action.hint ? <kbd>{action.hint}</kbd> : null,
            unavailable: off,
            handleClick: () => {
              p.chooseAction(action);
            },
            triggers: p.rowTriggers(action, index),
          };
        }),
      ),
    };
  }

  if (p.focus.startsWith("arg:")) {
    const argDef = p.committed?.args?.[p.activeArgIndex];
    return {
      emptyText: "No matching options.",
      rows: p.argResults.map((option) => ({
        key: option.id,
        icon: option.icon ? <option.icon size={PROMINENT_ICON_SIZE} /> : null,
        title: option.label,
        ...(option.detail ? { detail: option.detail } : {}),
        trailing:
          argDef && p.argValues[argDef.key]?.id === option.id ? (
            <span className="palette-chosen">Chosen</span>
          ) : null,
        handleClick: () => {
          p.pickArg(p.activeArgIndex, option);
        },
      })),
    };
  }

  const slot = p.focus === "subject" ? "subject" : "object";
  const current = slot === "subject" ? p.subject : p.object;
  return {
    emptyText: "No matching characters or tokens.",
    rows: p.entityResults.map((entity) => ({
      key: entity.id,
      icon: <Avatar id={entity.id} name={entity.name} />,
      title: entity.name,
      detail: entityKindLabel(entity),
      trailing: current?.id === entity.id ? <span className="palette-chosen">Current</span> : null,
      handleClick: () => {
        p.pickEntity(slot, entity);
      },
    })),
  };
}

function PaletteList({
  p,
  listRef,
}: {
  p: PaletteState;
  listRef: RefObject<HTMLUListElement | null>;
}) {
  const { rows, emptyText } = buildRows(p);
  return (
    <ul id="palette-list" className="palette-list" role="listbox" ref={listRef}>
      {rows.map((row, index) => (
        <Fragment key={row.key}>
          {row.heading && (
            <li className="palette-heading eyebrow" aria-hidden="true">
              {row.heading}
            </li>
          )}
          {/* Options are chosen by keyboard through the dialog's onKeyDown. */}
          {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events */}
          <li
            id={`palette-${String(index)}`}
            role="option"
            aria-selected={index === p.activeIndex}
            aria-disabled={row.unavailable}
            data-active={index === p.activeIndex}
            data-unavailable={row.unavailable}
            onPointerMove={() => {
              if (p.activeIndex !== index) p.setCursor(index);
            }}
            onClick={row.handleClick}
            {...row.triggers}
          >
            <span className="palette-icon">{row.icon}</span>
            <span className="palette-text">
              <span className="palette-title">{row.title}</span>
              {row.detail && <span className="palette-detail">{row.detail}</span>}
            </span>
            {row.trailing}
          </li>
        </Fragment>
      ))}
      {rows.length === 0 && (
        <li className="palette-empty" role="presentation">
          {emptyText}
        </li>
      )}
    </ul>
  );
}

export default Palette;
