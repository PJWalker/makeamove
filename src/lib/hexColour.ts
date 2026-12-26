/*
 * Which stored text is a colour the canvas can draw: Pixi throws on anything
 * else, which would stop the whole map. Read by hand so LemmaScript can prove
 * what's accepted: `#` and then 3, 6 or 8 hex digits.
 */

const DIGIT_0 = 48;
const DIGIT_9 = 57;
const UPPER_A = 65;
const UPPER_F = 70;
const LOWER_A = 97;
const LOWER_F = 102;

/** `#rgb`, `#rrggbb` and `#rrggbbaa`, counting the `#`. */
const SHORT = 4;
const FULL = 7;
const WITH_ALPHA = 9;

/**
 * A hex digit, in either case.
 * @public Used by the proofs' specs.
 */
export function isHexCode(c: number): boolean {
  //@ verify
  return (
    (c >= DIGIT_0 && c <= DIGIT_9) ||
    (c >= UPPER_A && c <= UPPER_F) ||
    (c >= LOWER_A && c <= LOWER_F)
  );
}

/** Whether `s` is `#rgb`, `#rrggbb` or `#rrggbbaa`. */
export default function hexColourText(s: string): boolean {
  //@ verify
  //@ ensures \result ==> s.length === 4 || s.length === 7 || s.length === 9
  //@ ensures \result ==> s[0] === "#"
  //@ ensures \result ==> forall(k: nat, k >= 1 && k < s.length ==> isHexCode(s.charCodeAt(k)))
  //@ ensures !\result && (s.length === 4 || s.length === 7 || s.length === 9) && s[0] === "#" ==> exists(k: nat, k >= 1 && k < s.length && !isHexCode(s.charCodeAt(k)))
  if (s.length !== SHORT && s.length !== FULL && s.length !== WITH_ALPHA) return false;
  // eslint-disable-next-line @typescript-eslint/prefer-string-starts-ends-with -- the proof reads characters
  if (s[0] !== "#") return false;
  let index = 1;
  while (index < s.length) {
    //@ invariant 1 <= index && index <= s.length
    //@ invariant forall(k: nat, k >= 1 && k < index ==> isHexCode(s.charCodeAt(k)))
    //@ decreases s.length - index
    // eslint-disable-next-line unicorn/prefer-code-point -- the proof models UTF-16 code units, and hex digits are ASCII
    if (!isHexCode(s.charCodeAt(index))) return false;
    index++;
  }
  return true;
}
