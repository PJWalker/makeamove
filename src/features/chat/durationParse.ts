//@ backend dafny
/*
 * Regex-free duration parser for slash commands (chat/slash.ts):
 * supports clock syntax (MM:SS, H:MM:SS), bare seconds, and unit syntax
 * (Xh Ym/min Zs/sec). Proved with LemmaScript: always terminates and returns
 * a non-negative integer number of seconds or null.
 */
/* eslint-disable @typescript-eslint/no-magic-numbers */

function isDigitChar(ch: string): boolean {
  //@ verify
  return (
    ch === "0" ||
    ch === "1" ||
    ch === "2" ||
    ch === "3" ||
    ch === "4" ||
    ch === "5" ||
    ch === "6" ||
    ch === "7" ||
    ch === "8" ||
    ch === "9"
  );
}

function digitValue(ch: string): number {
  //@ verify
  //@ requires isDigitChar(ch)
  //@ ensures 0 <= \result && \result <= 9
  if (ch === "0") return 0;
  if (ch === "1") return 1;
  if (ch === "2") return 2;
  if (ch === "3") return 3;
  if (ch === "4") return 4;
  if (ch === "5") return 5;
  if (ch === "6") return 6;
  if (ch === "7") return 7;
  if (ch === "8") return 8;
  return 9;
}

function isSpaceChar(ch: string): boolean {
  //@ verify
  return ch === " " || ch === "\t" || ch === "\n" || ch === "\r";
}

function parseDigits(s: string, start: number, end: number): number | null {
  //@ verify
  //@ requires 0 <= start && start <= end && end <= s.length
  //@ ensures start === end ==> \result === null
  //@ ensures \result !== null ==> \result >= 0
  if (start === end) return null;
  let value = 0;
  let i = start;
  while (i < end) {
    //@ invariant start <= i && i <= end && value >= 0
    //@ decreases end - i
    const ch = s.slice(i, i + 1);
    if (!isDigitChar(ch)) return null;
    value = value * 10 + digitValue(ch);
    i++;
  }
  return value;
}

function parseTwoDigitUnder60(s: string, start: number, end: number): number | null {
  //@ verify
  //@ requires 0 <= start && start <= end && end <= s.length
  //@ ensures end - start !== 2 ==> \result === null
  //@ ensures \result !== null ==> 0 <= \result && \result < 60
  if (end - start !== 2) return null;
  const tens = s.slice(start, start + 1);
  const ones = s.slice(start + 1, start + 2);
  if (!isDigitChar(tens) || !isDigitChar(ones)) return null;
  const value = digitValue(tens) * 10 + digitValue(ones);
  return value < 60 ? value : null;
}

function parseClockDuration(t: string): number | null {
  //@ verify
  //@ ensures \result !== null ==> \result >= 0
  const firstColon = t.indexOf(":");
  if (firstColon <= 0) return null;
  const first = parseDigits(t, 0, firstColon);
  if (first === null) return null;
  const rest = t.slice(firstColon + 1);
  const secondColon = rest.indexOf(":");
  if (secondColon === -1) {
    const second = parseTwoDigitUnder60(rest, 0, rest.length);
    if (second === null) return null;
    return first * 60 + second;
  }
  const minutes = parseTwoDigitUnder60(rest, 0, secondColon);
  const seconds = parseTwoDigitUnder60(rest, secondColon + 1, rest.length);
  if (minutes === null || seconds === null) return null;
  return first * 3600 + minutes * 60 + seconds;
}

function skipSpaces(t: string, start: number): number {
  //@ verify
  //@ requires 0 <= start && start <= t.length
  //@ ensures start <= \result && \result <= t.length
  let i = start;
  while (i < t.length && isSpaceChar(t.slice(i, i + 1))) {
    //@ invariant start <= i && i <= t.length
    //@ decreases t.length - i
    i++;
  }
  return i;
}

function readUintEnd(t: string, start: number): number {
  //@ verify
  //@ requires 0 <= start && start <= t.length
  //@ ensures start <= \result && \result <= t.length
  let i = start;
  while (i < t.length && isDigitChar(t.slice(i, i + 1))) {
    //@ invariant start <= i && i <= t.length
    //@ decreases t.length - i
    i++;
  }
  return i;
}

/** Parse a trimmed, lower-cased duration string into seconds, or null if invalid. */
export default function parseDurationText(t: string): number | null {
  //@ verify
  //@ ensures t.length === 0 ==> \result === null
  //@ ensures \result !== null ==> \result >= 0
  if (t.length === 0) return null;
  // LemmaScript models `indexOf`, not `includes`.
  // eslint-disable-next-line @typescript-eslint/prefer-includes
  if (t.indexOf(":") !== -1) return parseClockDuration(t);
  const bare = parseDigits(t, 0, t.length);
  if (bare !== null) return bare;

  let i = 0;
  let total = 0;
  let stage = 0;
  let any = false;
  while (i < t.length) {
    //@ invariant 0 <= i && i <= t.length && total >= 0 && 0 <= stage && stage <= 3
    //@ decreases t.length - i
    const numStart = i;
    const numEnd = readUintEnd(t, numStart);
    if (numEnd === numStart || numEnd >= t.length) return null;
    const amount = parseDigits(t, numStart, numEnd);
    if (amount === null) return null;
    const unit = t.slice(numEnd, numEnd + 1);
    if (unit === "h" && stage < 1) {
      total += amount * 3600;
      stage = 1;
      any = true;
      i = skipSpaces(t, numEnd + 1);
    } else if (unit === "m" && stage < 2) {
      const after =
        numEnd + 3 <= t.length && t.slice(numEnd, numEnd + 3) === "min" ? numEnd + 3 : numEnd + 1;
      total += amount * 60;
      stage = 2;
      any = true;
      i = skipSpaces(t, after);
    } else if (unit === "s" && stage < 3) {
      const after =
        numEnd + 3 <= t.length && t.slice(numEnd, numEnd + 3) === "sec" ? numEnd + 3 : numEnd + 1;
      total += amount;
      stage = 3;
      any = true;
      i = skipSpaces(t, after);
    } else {
      return null;
    }
  }
  return any ? total : null;
}
