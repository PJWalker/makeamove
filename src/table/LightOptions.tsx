import type { LightToolMode } from "../scene/tools";
import { AREA_COLOURS } from "../scene/types";
import { Segmented } from "../ui/Segmented";
import { useQuery } from "../ui/useQuery";
import { useCampaign } from "../workspace/campaignContext";

const LIGHT_MODES: { id: LightToolMode; label: string }[] = [
  { id: "lamp", label: "Lamp" },
  { id: "light", label: "Area of light" },
  { id: "dark", label: "Area of dark" },
];

/** What the Lights tool places. */
function LightOptions() {
  const context = useCampaign();
  const mode = useQuery(context.tools.lightTool);
  return (
    <fieldset className="tool-settings" aria-label="Lights">
      <Segmented
        label="Place"
        value={mode}
        options={LIGHT_MODES.map((m) => ({ ...m, icon: <LightGlyph mode={m.id} /> }))}
        onChange={(next) => {
          context.tools.lightTool.set(next);
        }}
      />
    </fieldset>
  );
}

/** How strongly an area's glyph is filled. */
const AREA_OPACITY = { light: 0.35, dark: 0.6 };

const ink = (colour: string) => `var(--glyph-ink, ${colour})`;

/**
 * A small picture of what the Lights tool places, for its button. Drawn in its
 * own colours, or the selected segment's ink when chosen (--glyph-ink, Segmented.css).
 */
function LightGlyph({ mode }: { mode: LightToolMode }) {
  if (mode === "lamp") {
    return (
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <circle
          cx="9"
          cy="9"
          r="7.5"
          style={{ fill: "none", stroke: ink("#ffd27a") }}
          strokeOpacity="0.5"
          strokeWidth="1.5"
        />
        <circle cx="9" cy="9" r="3.5" style={{ fill: ink("#ffd27a") }} />
      </svg>
    );
  }
  const colour = AREA_COLOURS[mode];
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <polygon
        points="2,5 11,2 16,10 9,16 3,12"
        style={{ fill: ink(mode === "dark" ? "#000" : colour), stroke: ink(colour) }}
        fillOpacity={AREA_OPACITY[mode]}
        strokeWidth="1.5"
      />
    </svg>
  );
}

export default LightOptions;
