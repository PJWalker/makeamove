//@ backend dafny
/*
 * Validation and parsing for `kind:id` entity link references (notes/links.ts).
 * Proved with LemmaScript: valid links split back into their exact kind and
 * non-empty id, even when the id itself contains colons.
 */

export function isLinkKind(kind: string): boolean {
  //@ verify
  //@ ensures \result <==> kind === "note" || kind === "character" || kind === "scene" || kind === "item" || kind === "move"
  return (
    kind === "note" ||
    kind === "character" ||
    kind === "scene" ||
    kind === "item" ||
    kind === "move"
  );
}

/** Whether `value` has the form `<kind>:<non-empty id>` for a known link kind. */
export function isLinkString(value: string): boolean {
  //@ verify
  //@ ensures \result ==> value.indexOf(":") > 0 && value.indexOf(":") < value.length - 1 && isLinkKind(value.slice(0, value.indexOf(":")))
  const index = value.indexOf(":");
  if (index <= 0 || index >= value.length - 1) return false;
  return isLinkKind(value.slice(0, index));
}

export interface ParsedLink {
  kind: string;
  id: string;
}

/** Split a valid `kind:id` link back into its kind and id (preserving any colons in `id`). */
export function splitLinkString(reference: string): ParsedLink {
  //@ verify
  //@ requires isLinkString(reference)
  //@ ensures isLinkKind(\result.kind) && \result.id.length > 0
  //@ ensures \result.kind + ":" + \result.id === reference
  const index = reference.indexOf(":");
  return { kind: reference.slice(0, index), id: reference.slice(index + 1) };
}
