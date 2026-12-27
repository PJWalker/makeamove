import type { ReactNode } from "react";

/** A list of things to tick off. */
function Checklist({
  items,
  ticked,
  disabled,
  onToggle,
}: {
  items: readonly { id: string; label: ReactNode; disabled?: boolean }[];
  ticked: ReadonlySet<string>;
  disabled: boolean;
  onToggle: (id: string) => void;
}) {
  return (
    <ul className="masks-checklist">
      {items.map((item) => (
        <li key={item.id}>
          <label>
            <input
              type="checkbox"
              checked={ticked.has(item.id)}
              disabled={disabled || item.disabled}
              onChange={() => {
                onToggle(item.id);
              }}
            />
            <span>{item.label}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

export default Checklist;
