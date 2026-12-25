import { useState } from "react";
import CommitInput from "../ui/CommitInput";

/** A height in scene units; a committed edit is one undoable scene change. */
function DistanceField({
  label,
  value,
  unit,
  onCommit,
}: {
  label: string;
  value: number;
  unit: string;
  onCommit: (distance: number) => void;
}) {
  const [error, setError] = useState(false);
  return (
    <label className="selection-bar-number">
      {label} ({unit})
      <CommitInput
        type="number"
        min={0}
        step="any"
        value={String(value)}
        aria-invalid={error}
        onCommit={(text) => {
          const distance = Number(text);
          const invalid = text === "" || !Number.isFinite(distance) || distance < 0;
          setError(invalid);
          if (!invalid) onCommit(distance);
        }}
      />
      {error && <span role="alert">Enter a finite, non-negative height.</span>}
    </label>
  );
}

export default DistanceField;
