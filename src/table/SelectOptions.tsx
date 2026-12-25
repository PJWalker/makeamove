import { ToggleGroup } from "../ui/Segmented";
import { useQuery } from "../ui/useQuery";
import { useCampaign } from "../workspace/campaignContext";
import SELECT_KINDS from "./selectKinds";

/** Which sorts of things the Select tool picks: in the toolbar, or in the Layers panel on a phone. */
function SelectOptions({ isGm }: { isGm: boolean }) {
  const context = useCampaign();
  const kinds = useQuery(context.tools.selectable);
  const options = SELECT_KINDS.filter((k) => isGm || !k.gmOnly);
  const shown = new Set(options.map((k) => k.id));
  return (
    <fieldset className="tool-settings select-options" aria-label="Select">
      <ToggleGroup
        label="Selects"
        value={kinds}
        options={options.map(({ id, label, Icon }) => ({
          id,
          label,
          icon: <Icon size={22} />,
        }))}
        // Sorts not offered here (the GM's, for a player) stay as they were.
        onChange={(next) => {
          context.tools.selectable.set([...next, ...kinds.filter((k) => !shown.has(k))]);
        }}
      />
    </fieldset>
  );
}

export default SelectOptions;
