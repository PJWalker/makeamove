import { useState } from "react";
import CommitInput from "../ui/CommitInput";

/** Height in scene units; a committed edit is one undoable scene change. */
function ElevationField({
  value,
  unit,
  onCommit,
}: {
  value: number;
  unit: string;
  onCommit: (elevation: number) => void;
}) {
  const [error, setError] = useState(false);
  return (
    <label className="selection-bar-number" data-tutorial="token-elevation">
      Elevation ({unit})
      <CommitInput
        type="number"
        min={0}
        step="any"
        value={String(value)}
        aria-invalid={error}
        onCommit={(text) => {
          const elevation = Number(text);
          const invalid = text === "" || !Number.isFinite(elevation) || elevation < 0;
          setError(invalid);
          if (!invalid) onCommit(elevation);
        }}
      />
      {error && <span role="alert">Enter a finite, non-negative height.</span>}
    </label>
  );
}

export default ElevationField;
