import { useState } from "react";
import { plainText } from "../../data/richText";
import type { CharacterView } from "../../features/characters/types";
import Button from "../../ui/Button";
import CommitInput from "../../ui/CommitInput";
import { useCampaign } from "../../workspace/campaignContext";
import { bumpData, setData } from "../../workspace/commands/characters";
import type useSheet from "../../workspace/sheetModel";
import { RichTextView } from "../../workspace/RichTextView";
import { Counter } from "../../workspace/sheetParts";
import { boxState, clickBox, strikeBox } from "./boxTrack";
import type { BoxTrack } from "./boxTrack";
import {
  ANSWER_SIZE,
  ENTERED,
  TRACK_SIZE,
  WORK_LIFE,
  agentAbilities,
  documentTrackField,
  documentsWithCode,
  enteredDocuments,
  openDocuments,
  practicedField,
  reviewField,
  reviewOf,
  withEntered,
  workLifeOf,
} from "./playwall";
import type { WorkLifeTrack } from "./playwall";
import { RULEBOOK } from "./rulebook";
import type { AbilityRules, PlaywallDocument } from "./rulebook";

/*
 * An Agent's Playwall: their Work/Life tracks, their abilities' Peer
 * Review, and the secret documents those have opened. Only the Agent's
 * owner and the GM see it.
 */

type Sheet = ReturnType<typeof useSheet>;

const ASPECTS = [
  { id: "anomaly", label: "Anomaly" },
  { id: "reality", label: "Reality" },
  { id: "competency", label: "Competency" },
  { id: "other", label: "Other" },
];

const NO_MILESTONES: Record<number, string> = {};

const abilitiesById = new Map(RULEBOOK.abilities.map((ability) => [ability.id, ability]));

/** The rules of an ability, from its id or a merged variant's. */
const abilityRules = (id: string): AbilityRules | undefined =>
  abilitiesById.get(id) ??
  RULEBOOK.abilities.find((ability) => id.startsWith(`${ability.id}-with-`));

/** A row of boxes, each marked, struck or free; milestones show the code they open. */
function Boxes({
  label,
  track,
  size,
  milestones = NO_MILESTONES,
  disabled,
  onChange,
}: {
  label: string;
  track: BoxTrack;
  size: number;
  milestones?: Record<number, string>;
  disabled: boolean;
  onChange: (track: BoxTrack) => void;
}) {
  return (
    <ol className="ta-boxes" aria-label={label}>
      {Array.from({ length: size }, (_, index) => {
        const box = index + 1;
        const state = boxState(track, box, size);
        const code = milestones[box];
        return (
          <li key={box}>
            <button
              type="button"
              className="ta-box"
              data-state={state}
              data-milestone={code !== undefined}
              aria-label={`${label} box ${String(box)}${code ? `, opens ${code}` : ""}: ${state}`}
              disabled={disabled}
              onClick={() => {
                onChange(clickBox(track, box, size));
              }}
            >
              {code}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Store a track's changes: only the fields that changed, each its own undo step. */
function useSaveTrack(c: CharacterView) {
  const context = useCampaign();
  return (fields: { marked: string; struck?: string }, before: BoxTrack, after: BoxTrack) => {
    if (after.marked !== before.marked)
      context.execute(setData, {
        id: c.id,
        key: fields.marked,
        value: after.marked,
      });
    if (fields.struck && after.struck !== before.struck)
      context.execute(setData, {
        id: c.id,
        key: fields.struck,
        value: after.struck,
      });
  };
}

function WorkLife({ sheet, track }: { sheet: Sheet; track: WorkLifeTrack }) {
  const save = useSaveTrack(sheet.c);
  const boxes = workLifeOf(sheet.c, track);
  return (
    <div className="ta-work-life">
      <h4 className="eyebrow">{track.label}</h4>
      <Boxes
        label={track.label}
        track={boxes}
        size={TRACK_SIZE}
        milestones={track.milestones}
        disabled={!sheet.editable}
        onChange={(next) => {
          save(track, boxes, next);
        }}
      />
      <Button
        variant="ghost"
        disabled={!sheet.editable || boxes.marked + boxes.struck >= TRACK_SIZE}
        onClick={() => {
          save(track, boxes, strikeBox(boxes, TRACK_SIZE));
        }}
      >
        Strike a Box
      </Button>
    </div>
  );
}

/** An ability's Peer Review: whether it's been practised, and a track for each answer. */
function PeerReview({ sheet, ability }: { sheet: Sheet; ability: AbilityRules }) {
  const context = useCampaign();
  const save = useSaveTrack(sheet.c);
  const { c, editable } = sheet;
  if (!ability.practice) return null;
  const practiced = Boolean(c.data[practicedField(ability.id)]);
  return (
    <div className="ta-review">
      <label className="check-option">
        <input
          type="checkbox"
          checked={practiced}
          disabled={!editable}
          onChange={(event) => {
            context.execute(setData, {
              id: c.id,
              key: practicedField(ability.id),
              value: event.currentTarget.checked,
            });
          }}
        />
        <strong>{ability.name}</strong> practised
      </label>
      <p className="muted">{ability.practice.question}</p>
      <ul className="ta-answers">
        {ability.practice.answers.map((answer, index) => {
          const track = { marked: reviewOf(c, ability.id, index), struck: 0 };
          return (
            <li key={answer.unlocks}>
              <span>
                {answer.text} <span className="muted">→ {answer.unlocks}</span>
              </span>
              <Boxes
                label={answer.text}
                track={track}
                size={ANSWER_SIZE}
                disabled={!editable}
                onChange={(next) => {
                  save({ marked: reviewField(ability.id, index) }, track, next);
                }}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** A document's text, or the abilities it grants when it has none of its own. */
function DocumentView({ sheet, document }: { sheet: Sheet; document: PlaywallDocument }) {
  const context = useCampaign();
  const { c, campaign, editable } = sheet;
  const granted = document.abilities.flatMap((grant) => abilitiesById.get(grant.ability) ?? []);
  const entered = enteredDocuments(c).includes(document.id);
  const field = documentTrackField(document.id);
  return (
    <details className="ta-document">
      <summary>
        <span className="ta-code">{document.code}</span> {document.name}
      </summary>
      {plainText(document.text).trim() ? (
        <RichTextView campaign={campaign} text={document.text} characterId={c.id} />
      ) : (
        granted.map((ability) => (
          <div key={ability.id}>
            <strong>{ability.name}</strong>
            <RichTextView campaign={campaign} text={ability.text} characterId={c.id} />
          </div>
        ))
      )}
      {document.track !== undefined && (
        <Counter
          label={`${document.code} track`}
          value={Number(c.data[field] ?? 0)}
          max={document.track}
          disabled={!editable}
          onChange={(by) =>
            context.execute(bumpData, {
              id: c.id,
              key: field,
              by,
              max: document.track,
            })
          }
        />
      )}
      {entered && (
        <Button
          variant="ghost"
          disabled={!editable}
          onClick={() =>
            context.execute(setData, {
              id: c.id,
              key: ENTERED,
              value: withEntered(c, document.id, false),
            })
          }
        >
          Close {document.code}
        </Button>
      )}
    </details>
  );
}

/** A field for turning to a code by hand, asking which document when several share it. */
function TurnTo({ sheet }: { sheet: Sheet }) {
  const context = useCampaign();
  const { c, editable } = sheet;
  const [problem, setProblem] = useState("");
  const [choices, setChoices] = useState<PlaywallDocument[]>([]);
  const open = (document: PlaywallDocument) => {
    setChoices([]);
    context.execute(setData, {
      id: c.id,
      key: ENTERED,
      value: withEntered(c, document.id, true),
    });
  };
  return (
    <div className="ta-turn-to">
      <label>
        <span className="eyebrow">Turn to</span>
        <CommitInput
          value=""
          placeholder="Code, such as J2"
          disabled={!editable}
          onCommit={(code) => {
            const matches = documentsWithCode(code);
            setProblem(matches.length === 0 && code ? `There's no document ${code}.` : "");
            if (matches.length === 1 && matches[0]) open(matches[0]);
            else setChoices(matches);
          }}
        />
      </label>
      {problem && <p className="ta-problem">{problem}</p>}
      {choices.length > 0 && (
        <div className="sheet-row">
          {choices.map((document) => (
            <Button
              key={document.id}
              variant="secondary"
              onClick={() => {
                open(document);
              }}
            >
              {document.code} ({ASPECTS.find((a) => a.id === document.aspect)?.label})
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

function PlaywallSection({ sheet }: { sheet: Sheet }) {
  const { c } = sheet;
  const documents = openDocuments(c);
  const reviewed = agentAbilities(c).flatMap((id) => {
    const ability = abilityRules(id);
    return ability?.practice ? [ability] : [];
  });
  return (
    <section className="form-section sheet-section ta-playwall" aria-label="Playwall">
      <h3 className="sheet-heading">Playwall</h3>
      {WORK_LIFE.map((track) => (
        <WorkLife key={track.aspect} sheet={sheet} track={track} />
      ))}
      {reviewed.length > 0 && <h4 className="eyebrow">Peer Review</h4>}
      {reviewed.map((ability) => (
        <PeerReview key={ability.id} sheet={sheet} ability={ability} />
      ))}
      {ASPECTS.map((aspect) => {
        const open = documents.filter((document) => document.aspect === aspect.id);
        return (
          open.length > 0 && (
            <div key={aspect.id} className="ta-documents">
              <h4 className="eyebrow">{aspect.label} documents</h4>
              {open.map((document) => (
                <DocumentView key={document.id} sheet={sheet} document={document} />
              ))}
            </div>
          )
        );
      })}
      <TurnTo sheet={sheet} />
    </section>
  );
}

export default PlaywallSection;
