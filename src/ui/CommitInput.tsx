import { useRef, useState } from "react";
import type { FocusEvent, InputHTMLAttributes, KeyboardEvent, Ref } from "react";

type Field = HTMLInputElement | HTMLTextAreaElement;

type CommitProperties<E extends Field> = Omit<
  InputHTMLAttributes<E>,
  "defaultValue" | "onChange" | "value"
> & {
  value: string;
  onCommit: (value: string) => void;
  ref?: Ref<E>;
};

/** An edit kept to the field until it loses focus or Enter is pressed; Escape drops it. */
function useCommit<E extends Field>({
  value,
  onCommit,
  onFocus,
  onBlur,
  onKeyDown,
}: Pick<CommitProperties<E>, "onBlur" | "onCommit" | "onFocus" | "onKeyDown" | "value">) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);
  return {
    value: draft ?? value,
    onFocus: (e: FocusEvent<E>) => {
      setDraft(value);
      onFocus?.(e);
    },
    onChange: (e: { currentTarget: E }) => {
      setDraft(e.currentTarget.value);
    },
    onBlur: (e: FocusEvent<E>) => {
      const next = draft?.trim();
      setDraft(null);
      if (!cancelled.current && next !== undefined && next !== value) onCommit(next);
      cancelled.current = false;
      onBlur?.(e);
    },
    onKeyDown: (e: KeyboardEvent<E>) => {
      if (e.key === "Enter") e.currentTarget.blur();
      else if (e.key === "Escape" && draft !== null && draft !== value) {
        e.stopPropagation();
        e.preventDefault();
        cancelled.current = true;
        e.currentTarget.blur();
      }
      onKeyDown?.(e);
    },
  };
}

/**
 * A text field that commits when it loses focus or on Enter, so an edit is
 * one change rather than one per keystroke. Escape puts it back. It follows
 * `value` whenever it isn't being edited.
 */
function CommitInput({
  onCommit,
  className = "input",
  ref,
  ...rest
}: CommitProperties<HTMLInputElement>) {
  const field = useCommit({ onCommit, ...rest });
  return <input ref={ref} autoComplete="off" {...rest} {...field} className={className} />;
}

/** A CommitInput that wraps, growing to show all of a longer line. */
export function CommitTextArea({
  onCommit,
  className = "input",
  ref,
  ...rest
}: CommitProperties<HTMLTextAreaElement>) {
  const field = useCommit({ onCommit, ...rest });
  return (
    <textarea
      ref={ref}
      autoComplete="off"
      rows={1}
      {...rest}
      {...field}
      className={`${className} commit-area`}
    />
  );
}

export default CommitInput;
