//@ backend dafny
/* eslint-disable @typescript-eslint/no-magic-numbers */

export interface ConditionBox {
  x: number; //@ type real
  y: number; //@ type real
  w: number; //@ type real
  h: number; //@ type real
}

export interface LabelSize {
  w: number; //@ type real
  h: number; //@ type real
}

export interface ConditionLayoutInput {
  x: number; //@ type real
  y: number; //@ type real
  tokenWidth: number; //@ type real
  radius: number; //@ type real
  labels: LabelSize[];
  viewport: ConditionBox;
  obstacles: ConditionBox[];
}

export interface ConditionLayoutResult {
  collapsed: ConditionBox[];
  horizontal: ConditionBox[];
  vertical: ConditionBox[];
  inline: boolean;
}

export function conditionContains(box: ConditionBox, x: number, y: number): boolean {
  //@ verify
  //@ type x real
  //@ type y real
  //@ ensures \result <==> box.x - 4 <= x && x <= box.x + box.w + 4 && box.y - 4 <= y && y <= box.y + box.h + 4
  return x >= box.x - 4 && x <= box.x + box.w + 4 && y >= box.y - 4 && y <= box.y + box.h + 4;
}

function overlaps(first: ConditionBox, second: ConditionBox): boolean {
  //@ verify
  //@ ensures \result === overlaps(second, first)
  return (
    first.x < second.x + second.w + 6 &&
    first.x + first.w + 6 > second.x &&
    first.y < second.y + second.h + 6 &&
    first.y + first.h + 6 > second.y
  );
}

function hasObstacleOverlap(row: ConditionBox, obstacles: ConditionBox[]): boolean {
  //@ verify
  //@ ensures \result <==> exists(i, 0 <= i && i < obstacles.length && overlaps(row, obstacles[i]))
  let i = 0;
  while (i < obstacles.length) {
    //@ invariant 0 <= i && i <= obstacles.length
    //@ invariant forall(k, 0 <= k && k < i ==> !overlaps(row, obstacles[k]))
    //@ decreases obstacles.length - i
    if (overlaps(row, obstacles[i]!)) return true;
    i++;
  }
  return false;
}

export function conditionLayout(input: ConditionLayoutInput): ConditionLayoutResult {
  //@ verify
  //@ type sumW real
  //@ type sumH real
  //@ type maxH real
  //@ type maxW real
  //@ requires input.viewport.w >= 0 && input.viewport.h >= 0
  //@ requires forall(i, 0 <= i && i < input.labels.length ==> input.labels[i].w >= 0 && input.labels[i].h >= 0)
  //@ ensures \result.collapsed.length === input.labels.length
  //@ ensures \result.horizontal.length === input.labels.length
  //@ ensures \result.vertical.length === input.labels.length
  //@ ensures forall(i, 0 <= i && i + 1 < \result.horizontal.length ==> \result.horizontal[i + 1].x === \result.horizontal[i].x + \result.horizontal[i].w + 4)
  //@ ensures forall(i, 0 <= i && i + 1 < \result.vertical.length ==> \result.vertical[i + 1].y === \result.vertical[i].y + \result.vertical[i].h + 4)
  //@ ensures forall(i, 0 <= i && i < \result.vertical.length ==> \result.vertical[i].x >= input.viewport.x && \result.vertical[i].x + \result.vertical[i].w <= input.viewport.x + input.viewport.w)
  //@ ensures forall(i, 0 <= i && i < \result.vertical.length ==> \result.vertical[i].w === \result.vertical[0].w)
  //@ ensures \result.inline && \result.horizontal.length > 0 ==> \result.horizontal[0].x >= input.viewport.x && \result.horizontal[\result.horizontal.length - 1].x + \result.horizontal[\result.horizontal.length - 1].w <= input.viewport.x + input.viewport.w
  //@ ensures \result.inline && \result.horizontal.length > 0 ==> \result.horizontal[0].y >= input.viewport.y && \result.horizontal[0].y + \result.horizontal[0].h <= input.viewport.y + input.viewport.h
  //@ ensures \result.inline && \result.horizontal.length > 0 ==> \result.horizontal[\result.horizontal.length - 1].x + \result.horizontal[\result.horizontal.length - 1].w - \result.horizontal[0].x + 16 <= input.tokenWidth
  const { x, y, tokenWidth, radius, labels, viewport, obstacles } = input;
  const gap = 4;
  const diameter = radius * 2;
  const span = labels.length * (diameter + 2) - 2;
  let collapsed: ConditionBox[] = [];
  let ci = 0;
  while (ci < labels.length) {
    //@ invariant 0 <= ci && ci <= labels.length && collapsed.length === ci
    //@ decreases labels.length - ci
    collapsed = [
      ...collapsed,
      {
        x: x - span / 2 + ci * (diameter + 2),
        y: y - radius,
        w: diameter,
        h: diameter,
      },
    ];
    ci++;
  }
  let sumW = 0;
  let maxH = 0;
  let maxW = 0;
  let sumH = 0;
  let mi = 0;
  while (mi < labels.length) {
    //@ invariant 0 <= mi && mi <= labels.length
    //@ invariant sumW >= 0 && maxH >= 0 && maxW >= 0 && sumH >= 0
    //@ decreases labels.length - mi
    const label = labels[mi]!;
    sumW += label.w;
    sumH += label.h;
    if (label.h > maxH) maxH = label.h;
    if (label.w > maxW) maxW = label.w;
    mi++;
  }
  const gaps = labels.length > 0 ? gap * (labels.length - 1) : 0;
  const rowWidth = sumW + gaps;
  const row: ConditionBox = {
    x: x - rowWidth / 2,
    y: y - maxH / 2,
    w: rowWidth,
    h: maxH,
  };
  const inline =
    rowWidth + 16 <= tokenWidth &&
    row.x >= viewport.x &&
    row.x + row.w <= viewport.x + viewport.w &&
    row.y >= viewport.y &&
    row.y + row.h <= viewport.y + viewport.h &&
    !hasObstacleOverlap(row, obstacles);
  let left = row.x;
  let horizontal: ConditionBox[] = [];
  let hi = 0;
  while (hi < labels.length) {
    //@ invariant 0 <= hi && hi <= labels.length && horizontal.length === hi
    //@ invariant hi === 0 ==> left === row.x
    //@ invariant hi > 0 ==> horizontal[0].x === row.x && horizontal[0].y === row.y && horizontal[0].h === maxH && left === horizontal[hi - 1].x + horizontal[hi - 1].w + gap
    //@ invariant forall(k, 0 <= k && k + 1 < hi ==> horizontal[k + 1].x === horizontal[k].x + horizontal[k].w + gap)
    //@ decreases labels.length - hi
    const label = labels[hi]!;
    horizontal = [...horizontal, { x: left, y: row.y, w: label.w, h: maxH }];
    left += label.w + gap;
    hi++;
  }
  const width = Math.min(viewport.w, maxW);
  const listHeight = sumH + gaps;
  const upward = y + radius - listHeight;
  const lowest = viewport.y + viewport.h - listHeight;
  let top =
    upward >= viewport.y
      ? Math.max(viewport.y, Math.min(upward, lowest))
      : Math.max(viewport.y, Math.min(y - radius, lowest));
  const listLeft = Math.max(viewport.x, Math.min(x - width / 2, viewport.x + viewport.w - width));
  let vertical: ConditionBox[] = [];
  let vi = 0;
  while (vi < labels.length) {
    //@ invariant 0 <= vi && vi <= labels.length && vertical.length === vi
    //@ invariant vi > 0 ==> top === vertical[vi - 1].y + vertical[vi - 1].h + gap
    //@ invariant forall(k, 0 <= k && k < vi ==> vertical[k].x === listLeft && vertical[k].w === width)
    //@ invariant forall(k, 0 <= k && k + 1 < vi ==> vertical[k + 1].y === vertical[k].y + vertical[k].h + gap)
    //@ decreases labels.length - vi
    const label = labels[vi]!;
    vertical = [...vertical, { x: listLeft, y: top, w: width, h: label.h }];
    top += label.h + gap;
    vi++;
  }
  return { collapsed, horizontal, vertical, inline };
}

export function hoverSpring(progress: number): number {
  if (progress <= 0) return 0;
  if (progress >= 1) return 1;
  return 1 - Math.exp(-7 * progress) * (Math.cos(10 * progress) + 0.7 * Math.sin(10 * progress));
}
