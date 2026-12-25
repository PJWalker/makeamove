import DistanceField from "./DistanceField";

/** How high a token is, in scene units. */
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
