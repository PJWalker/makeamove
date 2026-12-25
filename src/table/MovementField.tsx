import type { MoveStyle } from "../scene/moveTime";
import type { ElementPatch } from "../scene/sceneDoc";
import { MOVE_STYLES } from "../scene/tokenMotion";
import type { TokenElement } from "../scene/types";

/** How these tokens move, if they all move the same way. */
function sharedStyle(tokens: readonly TokenElement[]): MoveStyle | undefined {
  const style = tokens[0]?.moveStyle ?? "walk";
  return tokens.every((t) => (t.moveStyle ?? "walk") === style) ? style : undefined;
}

/** How tokens get about, which is how their moves look: walking, flying and so on. */
function MovementField({
  tokens,
  set,
}: {
  tokens: readonly TokenElement[];
  set: (patch: ElementPatch) => void;
}) {
  const value = sharedStyle(tokens);
  return (
    <label className="selection-bar-number" data-tutorial="token-movement">
      Movement
      <select
        className="input"
        value={value ?? ""}
        onChange={(e) => {
          const style = MOVE_STYLES.find((s) => s.id === e.currentTarget.value);
          if (style) set({ moveStyle: style.id === "walk" ? undefined : style.id });
        }}
      >
        {!value && <option value="">Mixed</option>}
        {MOVE_STYLES.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export default MovementField;
