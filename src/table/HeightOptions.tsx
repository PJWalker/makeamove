import { useId } from "react";
import type { ReactNode } from "react";
import { LEVELS } from "../scene/relief";
import { HEIGHT_BRUSH_RANGE } from "../scene/tools";
import type { HeightPaint } from "../scene/tools";
import { Segmented } from "../ui/Segmented";
import { IconDraw } from "../ui/icons";
import { useQuery } from "../ui/useQuery";
import { useCampaign } from "../workspace/campaignContext";
import { SHAPE_OPTIONS } from "./effectOptionsData";

const HEIGHT_PAINTS: { id: HeightPaint; label: string; icon: ReactNode }[] = [
  { id: "brush", label: "Brush", icon: <IconDraw size={20} /> },
  ...SHAPE_OPTIONS,
];

const BRUSH_EDGES = [
  { id: "hard" as const, label: "Hard" },
  { id: "soft" as const, label: "Soft" },
];

/** A slider among the toolbar's options, with its number beside it. */
function RangeOption({
  label,
  value,
  range,
  onChange,
}: {
  label: string;
  value: number;
  range: { min: number; max: number; step?: number };
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div className="tool-range">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        {...range}
        value={value}
        onChange={(e) => {
          onChange(Number(e.currentTarget.value));
        }}
      />
      <output htmlFor={id}>{value}</output>
    </div>
  );
}

/** What the Height tool paints: how high, with its brush or a shape to fill, and how wide and soft the brush is. */
function HeightOptions() {
  const context = useCampaign();
  const { level, paint, size, soft } = useQuery(context.tools.heightTool);
  return (
    <fieldset className="tool-settings" aria-label="Height">
      <RangeOption
        label="Height"
        value={level}
        range={{ min: 0, max: LEVELS }}
        onChange={(next) => {
          context.tools.setHeightTool({ level: next });
        }}
      />
      <Segmented
        label="Paint With"
        value={paint}
        options={HEIGHT_PAINTS}
        onChange={(next) => {
          context.tools.setHeightTool({ paint: next });
        }}
      />
      {paint === "brush" && (
        <>
          <RangeOption
            label="Size"
            value={size}
            range={HEIGHT_BRUSH_RANGE}
            onChange={(next) => {
              context.tools.setHeightTool({ size: next });
            }}
          />
          <Segmented
            label="Edge"
            value={soft ? "soft" : "hard"}
            options={BRUSH_EDGES}
            onChange={(edge) => {
              context.tools.setHeightTool({ soft: edge === "soft" });
            }}
          />
        </>
      )}
    </fieldset>
  );
}

export default HeightOptions;
