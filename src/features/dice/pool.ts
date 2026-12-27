//@ backend dafny
/**
 * Something picked from the dice tray: a die, a +1 or −1 token, or a token
 * adding one of the character's stats (its label and current value).
 */
export type TrayPick =
  | { kind: "die"; sides: number }
  | { kind: "modifier"; value: -1 | 1 }
  | { kind: "stat"; stat: string; value: number };

export interface DieCount {
  sides: number;
  count: number;
}

export interface StatPick {
  stat: string;
  value: number;
}

export interface GroupedPool {
  dice: DieCount[];
  modifier: number;
  stats: StatPick[];
}

function findDieSides(dice: readonly DieCount[], sides: number): number {
  //@ verify
  //@ ensures \result === -1 || (0 <= \result && \result < dice.length && dice[\result].sides === sides)
  //@ ensures \result === -1 ==> forall(i, 0 <= i && i < dice.length ==> dice[i].sides !== sides)
  let i = 0;
  while (i < dice.length) {
    //@ invariant 0 <= i && i <= dice.length
    //@ invariant forall(k, 0 <= k && k < i ==> dice[k].sides !== sides)
    //@ decreases dice.length - i
    if (dice[i]!.sides === sides) return i;
    i++;
  }
  return -1;
}

/** Group tray picks into distinct die counts (first-seen order), net modifier, and stat picks. */
export function groupPoolPicks(picked: readonly TrayPick[]): GroupedPool {
  //@ verify
  //@ ensures forall(i, 0 <= i && i < \result.dice.length ==> \result.dice[i].count >= 1)
  //@ ensures forall(i, forall(j, 0 <= i && i < j && j < \result.dice.length ==> \result.dice[i].sides !== \result.dice[j].sides))
  let dice: DieCount[] = [];
  let modifier = 0;
  let stats: StatPick[] = [];
  let i = 0;
  while (i < picked.length) {
    //@ invariant 0 <= i && i <= picked.length
    //@ invariant forall(k, 0 <= k && k < dice.length ==> dice[k].count >= 1)
    //@ invariant forall(a, forall(b, 0 <= a && a < b && b < dice.length ==> dice[a].sides !== dice[b].sides))
    //@ decreases picked.length - i
    const pick = picked[i]!;
    if (pick.kind === "die") {
      const at = findDieSides(dice, pick.sides);
      dice =
        at === -1
          ? [...dice, { sides: pick.sides, count: 1 }]
          : dice.with(at, { sides: pick.sides, count: dice[at]!.count + 1 });
    } else if (pick.kind === "modifier") {
      modifier += pick.value;
    } else {
      stats = [...stats, { stat: pick.stat, value: pick.value }];
    }
    i++;
  }
  return { dice, modifier, stats };
}

/** A number written with its sign, as a chip shows it: "+1", "−2". */
export const signed = (value: number) => (value < 0 ? `−${-value}` : `+${value}`);

/** What a chip for a number term shows: its signed value, under its label if it has one. */
export const chipText = (value: number, label?: string) =>
  label ? `${label}\n${signed(value)}` : signed(value);

/** How a pick reads on its tray button: "d6", "+1", "−1", "STR". */
export function pickName(pick: TrayPick): string {
  switch (pick.kind) {
    case "die": {
      return `d${pick.sides}`;
    }
    case "stat": {
      return pick.stat;
    }
    case "modifier": {
      return signed(pick.value);
    }
  }
}

export const samePick = (a: TrayPick, b: TrayPick) => pickName(a) === pickName(b);

/**
 * The formula for a handful of picks made one at a time: dice grouped by type
 * in the order each type was first picked, then the tokens' net modifier,
 * then each stat as a labelled number.
 * d20, d6, +1, STR, d20, +1 → "2d20+1d6+2+3[STR]". Empty when there's nothing to roll.
 */
export function poolFormula(picked: TrayPick[]): string {
  const { dice, modifier, stats } = groupPoolPicks(picked);
  const terms = dice.map(({ sides, count }) => `+${count}d${sides}`);
  if (modifier) terms.push(`${modifier < 0 ? "-" : "+"}${Math.abs(modifier)}`);
  for (const s of stats) terms.push(`${s.value < 0 ? "-" : "+"}${Math.abs(s.value)}[${s.stat}]`);
  const raw = terms.join("");
  return raw.startsWith("+") ? raw.slice(1) : raw;
}

/** The quick-dice tray: the picks being rolled now, and those queued for the roll after. */
export interface DiceTray {
  queued: TrayPick[];
  rolling: TrayPick[];
  /** Counts the rolls that have ended, which tells one roll's card from the next's. */
  round: number;
}

/** Queues a pick. It never joins a roll that has already started. */
export function queuePick(tray: DiceTray, pick: TrayPick): DiceTray {
  //@ verify
  //@ ensures \result.queued.length === tray.queued.length + 1
  //@ ensures \result.queued[tray.queued.length] === pick
  //@ ensures forall(i, 0 <= i && i < tray.queued.length ==> \result.queued[i] === tray.queued[i])
  //@ ensures \result.rolling === tray.rolling && \result.round === tray.round
  return { ...tray, queued: [...tray.queued, pick] };
}

/** Starts rolling everything queued. */
export function startRoll(tray: DiceTray): DiceTray {
  //@ verify
  //@ requires tray.rolling.length === 0
  //@ ensures \result.rolling === tray.queued && \result.queued.length === 0
  //@ ensures \result.round === tray.round
  return { ...tray, queued: [], rolling: tray.queued };
}

/** Ends the roll under way; whatever was queued during it stays queued. */
export function endRoll(tray: DiceTray): DiceTray {
  //@ verify
  //@ ensures \result.queued === tray.queued && \result.rolling.length === 0
  //@ ensures \result.round === tray.round + 1
  return { ...tray, rolling: [], round: tray.round + 1 };
}

/** The picks the tray's card shows: the roll under way, or else what's queued. */
export function cardPicks(tray: DiceTray): TrayPick[] {
  //@ verify
  //@ ensures tray.rolling.length > 0 ==> \result === tray.rolling
  //@ ensures tray.rolling.length === 0 ==> \result === tray.queued
  return tray.rolling.length > 0 ? tray.rolling : tray.queued;
}
