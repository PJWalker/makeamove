import { SheetFrame, SheetSectionView } from "../../workspace/DeclarativeSheet";
import type { SheetProps as SheetProperties } from "../../workspace/DeclarativeSheet";
import BonusTokensSection from "../../workspace/BonusTokens";
import { CharacterText } from "../../workspace/CharacterText";
import useSheet from "../../workspace/sheetModel";
import { Counter } from "../../workspace/sheetParts";
import { commaListOf } from "../../lib/list";
import slug from "../../lib/slug";
import { useCampaign } from "../../workspace/campaignContext";
import { setData, toggleCondition } from "../../workspace/commands/characters";
import { advanceItems } from "./advances";
import Checklist from "./Checklist";
import { toggleAdvance } from "./commands";
import LabelsSection from "./Labels";
import { CONDITIONS, playbookById } from "./playbooks";
import PlaybookExtrasSection from "./PlaybookExtras";
import {
  MAX_PC_CONDITIONS,
  MAX_POTENTIAL,
  canAdvance,
  canTakeMajorAdvance,
  isTakenOut,
  markPotential,
} from "./rules";

type Sheet = ReturnType<typeof useSheet>;

const DEFAULT_VILLAIN_CONDITIONS = 3;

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
  const playbook = playbookById(c.data["classId"]);
  const taken = new Set(commaListOf(c.data["advancesTaken"]));
  const majorUnlocked = canTakeMajorAdvance(taken.size);
  const toggle = (advance: string) => {
    context.execute(toggleAdvance, { characterId: c.id, advance });
  };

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
      </div>
      {playbook && (
        <>
          {canAdvance(potential) && (
            <p className="masks-ready">Potential’s full. Tick an advance to spend it.</p>
          )}
          <Checklist
            items={advanceItems(playbook.advancements)}
            ticked={taken}
            disabled={!editable}
            onToggle={toggle}
          />
          <p className="masks-note">
            {majorUnlocked ? "You can take these now:" : "Once you’ve taken five advances:"}
          </p>
          <Checklist
            items={advanceItems(playbook.majorAdvancements).map((item) => ({
              ...item,
              disabled: !majorUnlocked && !taken.has(item.id),
            }))}
            ticked={taken}
            disabled={!editable}
            onToggle={toggle}
          />
        </>
      )}
    </section>
  );
}

/** The playbook's backstory questions, each with its own short answer. */
function BackstorySection({ sheet }: { sheet: Sheet }) {
  const { campaign, c, editable } = sheet;
  const playbook = playbookById(c.data["classId"]);
  if (!playbook) return null;
  return (
    <section className="form-section sheet-section masks-backstory" aria-label="Backstory">
      <h3 className="sheet-heading">Backstory</h3>
      {playbook.backstory.map((question) => (
        <CharacterText
          key={question}
          campaign={campaign}
          c={c}
          // Kept by question, so an answer never ends up under another playbook's.
          field={`backstory:${slug(question)}`}
          label={question}
          editable={editable}
        />
      ))}
    </section>
  );
}

export function MasksSheet(properties: SheetProperties) {
  const sheet = useSheet(properties);
  return (
    <SheetFrame {...sheet}>
      <SheetSectionView {...sheet} section={{ kind: "header" }} />
      <SheetSectionView {...sheet} section={{ kind: "choices", choices: ["playbook"] }} />
      <LabelsSection sheet={sheet} />
      <ConditionsSection sheet={sheet} maxConditions={MAX_PC_CONDITIONS} />
      <PotentialSection sheet={sheet} />
      <BonusTokensSection {...sheet} />
      <PlaybookExtrasSection sheet={sheet} />
      <SheetSectionView {...sheet} section={{ kind: "actions", label: "Moves" }} />
      <SheetSectionView
        {...sheet}
        section={{
          kind: "text",
          label: "Hero",
          fields: [
            { field: "realName", label: "Real Name" },
            { field: "look", label: "Look" },
            { field: "abilities", label: "Abilities" },
          ],
        }}
      />
      <BackstorySection sheet={sheet} />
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
    </SheetFrame>
  );
}
