import { useState } from "react";
import type { Campaign } from "../campaign/campaign";
import { rollForBonusToken } from "../features/characters/api";
import { bonusTokenName, latestRoll, USES_LABEL } from "../features/characters/bonusTokens";
import type { BonusToken, CharacterView } from "../features/characters/types";
import parseInputNumber from "../lib/number";
import Button from "../ui/Button";
import { IconDelete } from "../ui/icons";
import { Segmented } from "../ui/Segmented";
import { useQuery } from "../ui/useQuery";
import { useCampaign } from "./campaignContext";
import { addBonusToken, giveBonusToken, removeBonusToken } from "./commands/characters";

/** The bonus tokens a character holds, and for the GM, a form to hand them another. */
function BonusTokensSection({
  campaign,
  c,
  editable,
}: {
  campaign: Campaign;
  c: CharacterView;
  editable: boolean;
}) {
  const gm = useQuery(campaign.members, () => campaign.isGm());
  const tokens = c.bonusTokens ?? [];
  return (
    <section className="form-section sheet-section" aria-label="Bonus tokens">
      <h3 className="sheet-heading">Bonus Tokens</h3>
      {tokens.length > 0 ? (
        <ul className="bonus-tokens">
          {tokens.map((token) => (
            <HeldToken key={token.id} campaign={campaign} c={c} token={token} editable={editable} />
          ))}
        </ul>
      ) : (
        !gm && <p className="muted">None yet. The GM hands these out.</p>
      )}
      {gm && <GiveToken c={c} />}
    </section>
  );
}

function HeldToken({
  campaign,
  c,
  token,
  editable,
}: {
  campaign: Campaign;
  c: CharacterView;
  token: BonusToken;
  editable: boolean;
}) {
  const context = useCampaign();
  // A roll to add it to can arrive in the chat, or be edited there.
  const last = useQuery(campaign.chat.messages, () => latestRoll(campaign, c.id, c.owner)?.id);
  const ready = useQuery(
    campaign.messageState,
    () => last !== undefined && rollForBonusToken(campaign, c.id, token.id) !== undefined,
  );
  return (
    <li className="bonus-token">
      <span>
        <strong>{bonusTokenName(token)}</strong>{" "}
        <span className="muted">· {USES_LABEL[token.uses]}</span>
      </span>
      {editable && (
        <>
          <Button
            variant="ghost"
            disabled={!ready}
            onClick={() => context.execute(addBonusToken, { id: c.id, token: token.id })}
          >
            Add to Last Roll
          </Button>
          <Button
            variant="icon"
            label={`Remove ${token.label}`}
            onClick={() => context.execute(removeBonusToken, { id: c.id, token: token.id })}
          >
            <IconDelete />
          </Button>
        </>
      )}
    </li>
  );
}

const MOST = 5;

function GiveToken({ c }: { c: CharacterView }) {
  const context = useCampaign();
  const [label, setLabel] = useState("");
  const [value, setValue] = useState("1");
  const [uses, setUses] = useState<BonusToken["uses"]>("once");
  const amount = parseInputNumber(value);
  const valid =
    label.trim() !== "" &&
    amount !== undefined &&
    Number.isInteger(amount) &&
    amount !== 0 &&
    Math.abs(amount) <= MOST;
  return (
    <form
      className="bonus-token-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        context.execute(giveBonusToken, { id: c.id, label, value: amount, uses });
        setLabel("");
      }}
    >
      <input
        type="text"
        className="input"
        name="label"
        aria-label="What the bonus is for"
        placeholder="What it’s for"
        value={label}
        onChange={(event) => {
          setLabel(event.currentTarget.value);
        }}
      />
      <input
        type="number"
        className="input"
        name="value"
        aria-label="Bonus"
        min={-MOST}
        max={MOST}
        value={value}
        onChange={(event) => {
          setValue(event.currentTarget.value);
        }}
      />
      <Segmented
        label="Uses"
        value={uses}
        options={[
          { id: "once", label: "Single Use" },
          { id: "many", label: "Multi-Use" },
        ]}
        onChange={setUses}
      />
      <Button type="submit" disabled={!valid}>
        Give Token
      </Button>
    </form>
  );
}

export default BonusTokensSection;
