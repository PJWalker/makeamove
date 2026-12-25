import type { Raised } from "../scene/detectHeights";
import { DETECT_MAX, DETECT_MIN } from "../scene/detectWalls";
import type { DetectSettings } from "../scene/detectWalls";
import type { DetectTarget, MapDetection, MapDetector } from "../scene/mapDetection";
import Button from "../ui/Button";
import { Segmented, ToggleGroup } from "../ui/Segmented";
import { IconHeight, IconWall } from "../ui/icons";
import { Counter } from "../workspace/sheetParts";

const TARGETS = [
  { id: "walls" as const, label: "Walls", icon: <IconWall size={22} /> },
  { id: "height" as const, label: "Height", icon: <IconHeight size={22} /> },
];

const RAISED: { id: Raised; label: string; title: string }[] = [
  { id: "dark", label: "Dark High", title: "Dark parts of the map stand up from the floor" },
  { id: "light", label: "Light High", title: "Light parts of the map stand up from the floor" },
];

/** What adding `wanted` of what's found does, or null if there's nothing to add. */
function addLabel(walls: number, wanted: readonly DetectTarget[]): string | null {
  const parts = [
    ...(wanted.includes("walls") && walls > 0
      ? [`${String(walls)} ${walls === 1 ? "Wall" : "Walls"}`]
      : []),
    ...(wanted.includes("height") ? ["Height"] : []),
  ];
  return parts.length > 0 ? `Add ${parts.join(" and ")}` : null;
}

/**
 * Finding the walls and heights on a map: which of them to add, how dark a
 * wall is, how much detail to find and which shades are high, all of which
 * look again as they change, then adding what was found.
 */
export default function DetectMapFields({
  detector,
  detection,
}: {
  detector: MapDetector;
  detection: MapDetection;
}) {
  const { settings, found, wanted, missing } = detection;
  if (missing) return <span className="selection-bar-hint">Image not on this device</span>;
  const counter = (key: keyof DetectSettings, label: string) => (
    <Counter
      key={key}
      label={label}
      value={settings[key]}
      max={DETECT_MAX}
      disabled={!found}
      onChange={(by) => {
        const value = Math.min(DETECT_MAX, Math.max(DETECT_MIN, settings[key] + by));
        void detector.tune({ [key]: value });
      }}
    />
  );
  const label = found && addLabel(found.walls.length, wanted);
  return (
    <>
      <ToggleGroup
        label="Find"
        value={[...wanted]}
        options={TARGETS}
        onChange={(next) => {
          detector.want(next);
        }}
      />
      {counter("darkness", "Darkness")}
      {counter("detail", "Detail")}
      {found && wanted.includes("height") && (
        <Segmented
          label="High Ground"
          value={found.raised}
          options={RAISED}
          onChange={(raised) => {
            void detector.raise(raised);
          }}
        />
      )}
      {found?.walls.length === 0 && wanted.includes("walls") && (
        <span className="selection-bar-hint">No walls found</span>
      )}
      <Button
        variant="primary"
        disabled={!label}
        onClick={() => {
          detector.commit();
        }}
      >
        {found ? (label ?? "Add") : "Looking…"}
      </Button>
    </>
  );
}

DetectMapFields.displayName = "DetectMapFields";
