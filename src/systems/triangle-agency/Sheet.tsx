import { SheetFrame, SheetSectionView } from "../../workspace/DeclarativeSheet";
import type { SheetProps as SheetProperties } from "../../workspace/DeclarativeSheet";
import useSheet from "../../workspace/sheetModel";
import { Counter } from "../../workspace/sheetParts";
import Button from "../../ui/Button";
import { IconRoll } from "../../ui/icons";
import parseInputNumber from "../../lib/number";
import { bumpData, bumpResource, setScore, startMove } from "../../workspace/commands/characters";
import { useCampaign } from "../../workspace/campaignContext";
import { MAX_QA, QUALITIES, qaResource, rankOf, standingOf } from "./qualities";
import { RULEBOOK } from "./rulebook";

type Sheet = ReturnType<typeof useSheet>;

/** Each Quality: a roll, its Quality Assurances left, and their maximum. */
function QualitiesSection({ sheet }: { sheet: Sheet }) {
  const context = useCampaign();
  const { c, d, editable } = sheet;
  return (
    <section className="form-section sheet-section" aria-label="Qualities">
      <h3 className="sheet-heading">
        Qualities <span className="muted">· Quality Assurances</span>
      </h3>
      <ul className="ta-qualities">
        {QUALITIES.map((quality) => {
          const max = d.values[quality.id] ?? 0;
          return (
            <li key={quality.id} className="ta-quality" title={quality.text}>
              <Button
                variant="secondary"
                aria-label={`Roll ${quality.name}`}
                onClick={() =>
                  context.execute(startMove, {
                    characterId: c.id,
                    move: `roll-${quality.id}`,
                  })
                }
              >
                <IconRoll size={18} /> {quality.name}
              </Button>
              <Counter
                label="QA"
                value={c.resources[qaResource(quality.id)] ?? 0}
                max={max}
                disabled={!editable}
                onChange={(by) =>
                  context.execute(bumpResource, {
                    id: c.id,
                    resource: qaResource(quality.id),
                    by,
                    max,
                  })
                }
              />
              <label className="stat-score-label">
                <span className="muted">Max</span>
                <input
                  className="stat-score"
                  type="number"
                  min={0}
                  max={MAX_QA}
                  aria-label={`${quality.name} maximum QA`}
                  value={c.scores[quality.id] ?? 0}
                  disabled={!editable}
                  onChange={(event) => {
                    const value = parseInputNumber(event.currentTarget.value);
                    if (
                      value !== undefined &&
                      Number.isInteger(value) &&
                      value >= 0 &&
                      value <= MAX_QA
                    )
                      context.execute(setScore, {
                        id: c.id,
                        stat: quality.id,
                        score: value,
                      });
                  }}
                />
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Commendations and Demerits, and the title and Standing they earn. */
function AgencySection({ sheet }: { sheet: Sheet }) {
  const context = useCampaign();
  const { c, editable } = sheet;
  const count = (field: string, label: string) => (
    <Counter
      label={label}
      value={Number(c.data[field] ?? 0)}
      disabled={!editable}
      onChange={(by) => context.execute(bumpData, { id: c.id, key: field, by })}
    />
  );
  return (
    <section className="form-section sheet-section" aria-label="The Agency">
      <h3 className="sheet-heading">
        {rankOf(Number(c.data["competencyTrack"] ?? 0))}{" "}
        <span className="muted">· {standingOf(Number(c.data["careerDemerits"] ?? 0))}</span>
      </h3>
      <div className="sheet-vitals">
        {count("commendations", "Commendations")}
        {count("demerits", "Demerits")}
        {count("careerCommendations", "Career Commendations")}
        {count("careerDemerits", "Career Demerits")}
      </div>
    </section>
  );
}

/** The rules the Agent's Reality and Competency hold them to. */
function AspectsSection({ sheet }: { sheet: Sheet }) {
  const { c } = sheet;
  const reality = RULEBOOK.realities.find((r) => r.id === c.data["reality"]);
  const competency = RULEBOOK.competencies.find((r) => r.id === c.data["competency"]);
  if (!reality && !competency) return null;
  return (
    <section className="form-section sheet-section" aria-label="Reality and Competency">
      <h3 className="sheet-heading">Reality & Competency</h3>
      <dl className="ta-aspects">
        {reality && (
          <>
            <dt>Burnout Release: {reality.burnoutRelease.name}</dt>
            <dd>{reality.burnoutRelease.text}</dd>
            <dt>Reality Trigger: {reality.trigger.name}</dt>
            <dd>{reality.trigger.text}</dd>
          </>
        )}
        {competency && (
          <>
            <dt>Prime Directive: {competency.primeDirective.name}</dt>
            <dd>{competency.primeDirective.text}</dd>
            <dt>Sanctioned Behaviours</dt>
            <dd>
              <ul>
                {competency.behaviours.map((behaviour) => (
                  <li key={behaviour}>{behaviour}</li>
                ))}
              </ul>
            </dd>
          </>
        )}
      </dl>
    </section>
  );
}

export function TriangleAgencySheet(properties: SheetProperties) {
  const sheet = useSheet(properties);
  const reality = RULEBOOK.realities.find((r) => r.id === sheet.c.data["reality"]);
  return (
    <SheetFrame {...sheet}>
      <SheetSectionView {...sheet} section={{ kind: "header" }} />
      <SheetSectionView {...sheet} section={{ kind: "choices" }} />
      <QualitiesSection sheet={sheet} />
      <AgencySection sheet={sheet} />
      <SheetSectionView
        {...sheet}
        section={{
          kind: "counters",
          items: [
            { label: "Anomaly", data: "anomalyTrack", max: "maxTrack" },
            { label: "Reality", data: "realityTrack", max: "maxTrack" },
            { label: "Competency", data: "competencyTrack", max: "maxTrack" },
            {
              label: reality?.trigger.track ?? "Reality Trigger",
              data: "realityTrigger",
              max: "maxTrigger",
            },
          ],
        }}
      />
      <AspectsSection sheet={sheet} />
      <SheetSectionView {...sheet} section={{ kind: "actions", label: "Abilities" }} />
      <SheetSectionView {...sheet} section={{ kind: "inventory" }} />
      <SheetSectionView
        {...sheet}
        section={{
          kind: "text",
          label: "Notes",
          fields: [
            { field: "notes", label: "Notes" },
            { field: "mission", label: "Mission" },
          ],
        }}
      />
    </SheetFrame>
  );
}

export function TriangleAgencyNpcSheet(properties: SheetProperties) {
  const sheet = useSheet(properties);
  return (
    <SheetFrame {...sheet}>
      <SheetSectionView {...sheet} section={{ kind: "header" }} />
      <SheetSectionView {...sheet} section={{ kind: "npcFields" }} />
      <SheetSectionView
        {...sheet}
        section={{ kind: "text", fields: [{ field: "notes", label: "Notes" }] }}
      />
    </SheetFrame>
  );
}
