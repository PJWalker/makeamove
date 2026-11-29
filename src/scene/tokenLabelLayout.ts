//@ backend dafny
export interface LabelBox {
  id: string;
  x: number; //@ type real
  y: number; //@ type real
  w: number; //@ type real
  h: number; //@ type real
}

export interface TokenLabelPlan {
  id: string;
  bars: LabelBox | null;
  wideBars: LabelBox | null;
  name: LabelBox | null;
  small: boolean;
}

export interface OptionalBox {
  present: boolean;
  x: number; //@ type real
  y: number; //@ type real
  w: number; //@ type real
  h: number; //@ type real
}

export interface LabelEntry {
  id: string;
  bars: OptionalBox;
  wideBars: OptionalBox;
  name: OptionalBox;
  small: boolean;
}

export interface TokenLabelDecision {
  id: string;
  useWide: boolean;
  bar: OptionalBox;
  showBar: boolean;
  showName: boolean;
}

export function boxesOverlap(a: OptionalBox, b: OptionalBox): boolean {
  //@ verify
  //@ ensures \result === boxesOverlap(b, a)
  //@ ensures !a.present || !b.present ==> !\result
  return (
    a.present &&
    b.present &&
    a.x < b.x + b.w &&
    b.x < a.x + a.w &&
    a.y < b.y + b.h &&
    b.y < a.y + a.h
  );
}

function hasWideClash(plans: LabelEntry[], index: number, box: OptionalBox): boolean {
  //@ verify
  //@ requires 0 <= index && index < plans.length
  //@ ensures \result <==> exists(j, 0 <= j && j < plans.length && j !== index && !plans[j].small && boxesOverlap(box, plans[j].wideBars))
  let j = 0;
  while (j < plans.length) {
    //@ invariant 0 <= j && j <= plans.length
    //@ invariant forall(k, 0 <= k && k < j && k !== index && !plans[k].small ==> !boxesOverlap(box, plans[k].wideBars))
    //@ decreases plans.length - j
    const other = plans[j]!;
    if (j !== index && !other.small && boxesOverlap(box, other.wideBars)) return true;
    j++;
  }
  return false;
}

function hasBarClash(plans: LabelEntry[], bars: OptionalBox[], index: number): boolean {
  //@ verify
  //@ requires bars.length === plans.length && 0 <= index && index < plans.length
  //@ ensures \result <==> exists(j, 0 <= j && j < plans.length && j !== index && !plans[j].small && boxesOverlap(bars[index], bars[j]))
  const box = bars[index]!;
  let j = 0;
  while (j < plans.length) {
    //@ invariant 0 <= j && j <= plans.length
    //@ invariant forall(k, 0 <= k && k < j && k !== index && !plans[k].small ==> !boxesOverlap(bars[index], bars[k]))
    //@ decreases plans.length - j
    const other = plans[j]!;
    if (j !== index && !other.small && boxesOverlap(box, bars[j]!)) return true;
    j++;
  }
  return false;
}

interface NameClashContext {
  plans: LabelEntry[];
  bars: OptionalBox[];
  baseShowBars: boolean[];
}

function hasNameClash(ctx: NameClashContext, index: number): boolean {
  //@ verify
  //@ requires ctx.bars.length === ctx.plans.length && ctx.baseShowBars.length === ctx.plans.length && 0 <= index && index < ctx.plans.length
  //@ ensures \result <==> exists(j, 0 <= j && j < ctx.plans.length && j !== index && !ctx.plans[j].small && (boxesOverlap(ctx.plans[index].name, ctx.plans[j].name) || (ctx.baseShowBars[j] && boxesOverlap(ctx.plans[index].name, ctx.bars[j]))))
  const nameBox = ctx.plans[index]!.name;
  let j = 0;
  while (j < ctx.plans.length) {
    //@ invariant 0 <= j && j <= ctx.plans.length
    //@ invariant forall(k, 0 <= k && k < j && k !== index && !ctx.plans[k].small ==> !boxesOverlap(ctx.plans[index].name, ctx.plans[k].name) && !(ctx.baseShowBars[k] && boxesOverlap(ctx.plans[index].name, ctx.bars[k])))
    //@ decreases ctx.plans.length - j
    const other = ctx.plans[j]!;
    if (j !== index && !other.small) {
      if (boxesOverlap(nameBox, other.name)) return true;
      if (ctx.baseShowBars[j]! && boxesOverlap(nameBox, ctx.bars[j]!)) return true;
    }
    j++;
  }
  return false;
}

function isHoverId(id: string, hover: string): boolean {
  //@ verify
  return hover !== "" && id === hover;
}

export function resolveTokenLabelDecisions(
  plans: LabelEntry[],
  hover: string,
): TokenLabelDecision[] {
  //@ verify
  //@ ensures \result.length === plans.length
  //@ ensures forall(i, 0 <= i && i < plans.length ==> \result[i].id === plans[i].id)
  //@ ensures forall(i, 0 <= i && i < plans.length && isHoverId(plans[i].id, hover) ==> \result[i].showBar && \result[i].showName)
  //@ ensures forall(i, 0 <= i && i < plans.length && plans[i].small && !isHoverId(plans[i].id, hover) ==> !\result[i].showBar && !\result[i].showName)
  //@ ensures forall(i, forall(j, 0 <= i && i < plans.length && 0 <= j && j < plans.length && i !== j && \result[i].useWide && \result[j].useWide ==> !boxesOverlap(plans[i].wideBars, plans[j].wideBars)))
  //@ ensures forall(i, forall(j, 0 <= i && i < plans.length && 0 <= j && j < plans.length && i !== j && \result[i].showBar && \result[j].showBar && !isHoverId(plans[i].id, hover) && !isHoverId(plans[j].id, hover) ==> !boxesOverlap(\result[i].bar, \result[j].bar)))
  //@ ensures forall(i, forall(j, 0 <= i && i < plans.length && 0 <= j && j < plans.length && i !== j && \result[i].showName && \result[j].showName && !isHoverId(plans[i].id, hover) && !isHoverId(plans[j].id, hover) ==> !boxesOverlap(plans[i].name, plans[j].name)))
  //@ ensures forall(i, forall(j, 0 <= i && i < plans.length && 0 <= j && j < plans.length && i !== j && \result[i].showName && \result[j].showBar && !isHoverId(plans[i].id, hover) && !isHoverId(plans[j].id, hover) ==> !boxesOverlap(plans[i].name, \result[j].bar)))
  let wideFlags: boolean[] = [];
  let bars: OptionalBox[] = [];
  let i = 0;
  while (i < plans.length) {
    //@ invariant 0 <= i && i <= plans.length && wideFlags.length === i && bars.length === i
    //@ invariant forall(k, 0 <= k && k < i && wideFlags[k] ==> !plans[k].small && plans[k].wideBars.present && forall(m, 0 <= m && m < plans.length && m !== k && !plans[m].small ==> !boxesOverlap(plans[k].wideBars, plans[m].wideBars)))
    //@ decreases plans.length - i
    const plan = plans[i]!;
    const useWide = !plan.small && plan.wideBars.present && !hasWideClash(plans, i, plan.wideBars);
    wideFlags = [...wideFlags, useWide];
    bars = [...bars, useWide ? plan.wideBars : plan.bars];
    i++;
  }
  let baseShowBars: boolean[] = [];
  let b = 0;
  while (b < plans.length) {
    //@ invariant 0 <= b && b <= plans.length && baseShowBars.length === b
    //@ invariant forall(k, 0 <= k && k < b && baseShowBars[k] ==> !plans[k].small && bars[k].present && forall(m, 0 <= m && m < plans.length && m !== k && !plans[m].small ==> !boxesOverlap(bars[k], bars[m])))
    //@ decreases plans.length - b
    const plan = plans[b]!;
    const box = bars[b]!;
    const show = !plan.small && box.present && !hasBarClash(plans, bars, b);
    baseShowBars = [...baseShowBars, show];
    b++;
  }
  let decisions: TokenLabelDecision[] = [];
  let n = 0;
  while (n < plans.length) {
    //@ invariant 0 <= n && n <= plans.length && decisions.length === n
    //@ invariant forall(k, 0 <= k && k < n ==> decisions[k].id === plans[k].id && decisions[k].useWide === wideFlags[k] && decisions[k].bar === bars[k])
    //@ invariant forall(k, 0 <= k && k < n ==> decisions[k].showBar === (baseShowBars[k] || isHoverId(plans[k].id, hover)))
    //@ invariant forall(k, 0 <= k && k < n && isHoverId(plans[k].id, hover) ==> decisions[k].showName)
    //@ invariant forall(k, 0 <= k && k < n && !isHoverId(plans[k].id, hover) && decisions[k].showName ==> !plans[k].small && plans[k].name.present && forall(m, 0 <= m && m < plans.length && m !== k && !plans[m].small ==> !boxesOverlap(plans[k].name, plans[m].name) && !(baseShowBars[m] && boxesOverlap(plans[k].name, bars[m]))))
    //@ decreases plans.length - n
    const plan = plans[n]!;
    const hovered = isHoverId(plan.id, hover);
    const baseName =
      !plan.small && plan.name.present && !hasNameClash({ plans, bars, baseShowBars }, n);
    decisions = [
      ...decisions,
      {
        id: plan.id,
        useWide: wideFlags[n]!,
        bar: bars[n]!,
        showBar: baseShowBars[n]! || hovered,
        showName: baseName || hovered,
      },
    ];
    n++;
  }
  return decisions;
}

export function zoomTokenBars(box: LabelBox, height: number, gap: number, scales: number[]) {
  const extra = scales.reduce((total, scale) => total + height * (scale - 1), 0);
  let top = box.y - extra / 2;
  const bars = scales.map((scale) => {
    const width = box.w * scale;
    const barHeight = height * scale;
    const bar = {
      x: box.x + (box.w - width) / 2,
      y: top,
      w: width,
      h: barHeight,
    };
    top += barHeight + gap;
    return bar;
  });
  return { bars, nameOffset: extra / 2 };
}

const toOptionalBox = (box: LabelBox | null): OptionalBox =>
  box
    ? { present: true, x: box.x, y: box.y, w: box.w, h: box.h }
    : { present: false, x: 0, y: 0, w: 0, h: 0 };

export function resolveTokenLabelLayout(plans: TokenLabelPlan[], hover: string | null) {
  const entries: LabelEntry[] = plans.map((plan) => ({
    id: plan.id,
    bars: toOptionalBox(plan.bars),
    wideBars: toOptionalBox(plan.wideBars),
    name: toOptionalBox(plan.name),
    small: plan.small,
  }));
  const decisions = resolveTokenLabelDecisions(entries, hover ?? "");
  const bars = new Map(
    plans.map((plan, index) => [plan.id, decisions[index]!.useWide ? plan.wideBars : plan.bars]),
  );
  const showBars = new Set<string>();
  const showName = new Set<string>();
  for (const d of decisions) {
    if (d.showBar) showBars.add(d.id);
    if (d.showName) showName.add(d.id);
  }
  if (hover) {
    showBars.add(hover);
    showName.add(hover);
  }
  return { bars, showBars, showName };
}
