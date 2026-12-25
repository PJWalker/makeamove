import DistanceField from "./DistanceField";

/** How high something is over the scene's floor, in scene units. */
function ElevationField({
  value,
  unit,
  onCommit,
}: {
  value: number;
  unit: string;
  onCommit: (elevation: number) => void;
}) {
  return (
    <div data-tutorial="token-elevation">
      <DistanceField label="Elevation" value={value} unit={unit} onCommit={onCommit} />
    </div>
  );
}

export default ElevationField;
