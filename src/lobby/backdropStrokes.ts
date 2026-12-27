/* eslint-disable max-lines */
import type { EffectFragment } from "@pixi/3d";

/*
 * The brushstrokes themselves (see backdropPainterly.ts for the passes round
 * them), laid in three layers as a painter works: a broad underpainting, the
 * middle strokes that model the forms, and fine accents where the picture has
 * detail or the party stands.
 *
 * Each layer is a grid of cells with one stroke seeded in each. STROKE_PLAN
 * works every stroke out once, into three texels of a small texture: it walks
 * both ways from the seed along the guide's flow for as long as the picture
 * keeps the seed's colour and depth, takes the mean colour it passed over,
 * and narrows the stroke until its sides fit within the form too. STROKE_DRAW
 * then has only to look up the strokes near each pixel and draw them.
 *
 *   texel 0: middle (x, y, in cells from the cell's corner), angle, half length (0 for no stroke)
 *   texel 1: colour, strength
 *   texel 2: half width, bend, depth, a number of its own
 *
 * No stroke reaches more than two cells from its own, so a pixel need only
 * look that far. The plan is as large as the picture, and mostly empty: the
 * layers' cells lie from its corner, one layer above another.
 *
 * `uCells`  is (broad, middle and fine cell size in CSS pixels, relief).
 * `uWidths` is (broad, middle and fine stroke width in CSS pixels, line work).
 * `uSheet`  is (view width, view height, unused, unused), in CSS pixels.
 */

/** Cells kept beyond the view's edges on each side, for strokes that reach in from there. */
export const MARGIN = 3;

/** Texels to a stroke in the plan. */
export const TEXELS = 3;

const SHARED_GPU = /* wgsl */ `
fn hash21(p: vec2<f32>) -> f32 {
  var p3 = fract(vec3<f32>(p.x, p.y, p.x) * vec3<f32>(0.1031, 0.1030, 0.0973));
  p3 += vec3<f32>(dot(p3, p3.yxz + vec3<f32>(33.33)));
  return fract((p3.x + p3.y) * p3.z);
}

fn hash22(p: vec2<f32>) -> vec2<f32> {
  return vec2<f32>(hash21(p), hash21(p + vec2<f32>(127.1, 311.7)));
}

fn vnoise(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = mix(hash21(i), hash21(i + vec2<f32>(1.0, 0.0)), u.x);
  let b = mix(hash21(i + vec2<f32>(0.0, 1.0)), hash21(i + vec2<f32>(1.0, 1.0)), u.x);
  return mix(a, b, u.y);
}

fn perceptualRgb(raw: vec3<f32>) -> vec3<f32> {
  let pos = max(raw, vec3<f32>(0.0));
  return sqrt(pos / (vec3<f32>(1.0) + pos * 0.45));
}

fn colourDist(a: vec3<f32>, b: vec3<f32>) -> f32 {
  return length((a - b) * vec3<f32>(0.62, 0.82, 0.46));
}

/** A number of each frame's own, so that each frame's strokes fall in new places. */
fn frameSalt(grid: i32) -> vec2<f32> {
  let frame = fx.uStyle.y;
  let own = vec2<f32>(11.3, 27.9) + f32(grid) * vec2<f32>(31.4, 6.9);
  return own + vec2<f32>(fract(frame * 0.1731) * 97.3, fract(frame * 0.3197) * 83.1);
}

fn gridShift(grid: i32, cell: f32) -> vec2<f32> {
  return (hash22(frameSalt(grid) * 0.37) - vec2<f32>(0.5)) * cell;
}

/** The plan's first row for a layer's cells: the layers lie one above another. */
fn gridRow(grid: i32) -> f32 {
  var row = 0.0;
  for (var above = 0; above < grid; above++) {
    row += ceil(fx.uSheet.y / fx.uCells[above]) + 6.0;
  }
  return row;
}
`;

const SHARED_GL = /* glsl */ `
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.x, p.y, p.x) * vec3(0.1031, 0.1030, 0.0973));
  p3 += vec3(dot(p3, p3.yxz + vec3(33.33)));
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
  return vec2(hash21(p), hash21(p + vec2(127.1, 311.7)));
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x);
  float b = mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x);
  return mix(a, b, u.y);
}

vec3 perceptualRgb(vec3 raw) {
  vec3 pos = max(raw, vec3(0.0));
  return sqrt(pos / (vec3(1.0) + pos * 0.45));
}

float colourDist(vec3 a, vec3 b) {
  return length((a - b) * vec3(0.62, 0.82, 0.46));
}

/** A number of each frame's own, so that each frame's strokes fall in new places. */
vec2 frameSalt(int grid) {
  float frame = uStyle.y;
  vec2 own = vec2(11.3, 27.9) + float(grid) * vec2(31.4, 6.9);
  return own + vec2(fract(frame * 0.1731) * 97.3, fract(frame * 0.3197) * 83.1);
}

vec2 gridShift(int grid, float cell) {
  return (hash22(frameSalt(grid) * 0.37) - vec2(0.5)) * cell;
}

/** The plan's first row for a layer's cells: the layers lie one above another. */
float gridRow(int grid) {
  float row = 0.0;
  for (int above = 0; above < grid; above++) {
    row += ceil(uSheet.y / uCells[above]) + 6.0;
  }
  return row;
}
`;

/** Works out every stroke this frame. Reads the picture (colour), the guide (colour 2) and the scene's depth. */
export const STROKE_PLAN: EffectFragment = {
  gpu: /* wgsl */ `
${SHARED_GPU}
struct Walk {
  tip: vec2<f32>,
  sum: vec3<f32>,
  seen: f32,
}

fn depthGap(at: vec2<f32>, depth: f32) -> f32 {
  let there = linearDepth(sampleDepth(at));
  return max(0.0, abs(depth - there) - (0.35 + min(depth, there) * 0.07));
}

fn misfit(at: vec2<f32>, home: vec3<f32>, depth: f32) -> f32 {
  return colourDist(perceptualRgb(sampleColor(at).rgb), home) + depthGap(at, depth) * 0.35;
}

/** Walks from a stroke's seed one way along the flow, while the picture stays the seed's colour. */
fn walk(seed: vec2<f32>, heading: vec2<f32>, long: f32, home: vec3<f32>, depth: f32) -> Walk {
  let view = fx.uSheet.xy;
  let steps = max(2, i32(round(fx.uBlend.w * 0.5)));
  let stride = long / f32(steps);
  let bendy = fx.uStroke.y;
  let steer = clamp(0.28 + bendy * 0.042, 0.28, 0.78);
  let turnCos = cos(steer);
  let turnSin = sin(steer);
  var out: Walk;
  out.tip = seed;
  out.sum = vec3<f32>(0.0);
  out.seen = 0.0;
  var way = heading;
  for (var k = 0; k < steps; k++) {
    let twice = sampleColor2(out.tip / view).rg;
    let angle = 0.5 * atan2(twice.y, twice.x);
    var flow = vec2<f32>(cos(angle), sin(angle));
    if (dot(flow, way) < 0.0) {
      flow = -flow;
    }
    way = normalize(mix(way, flow, 0.55));
    let near = fx.uStroke.w * (1.0 + fx.uStroke.z * 2.0 * f32(k + 1) / f32(steps));
    let far = near * 2.15;
    var error = misfit((out.tip + way * stride) / view, home, depth);
    if (bendy > 0.01 && error > near) {
      let left = vec2<f32>(way.x * turnCos - way.y * turnSin, way.x * turnSin + way.y * turnCos);
      let right = vec2<f32>(way.x * turnCos + way.y * turnSin, way.y * turnCos - way.x * turnSin);
      let leftError = misfit((out.tip + left * stride) / view, home, depth);
      let rightError = misfit((out.tip + right * stride) / view, home, depth);
      if (leftError < min(error, rightError)) {
        way = left;
        error = leftError;
      } else if (rightError < error) {
        way = right;
        error = rightError;
      }
    }
    if (error > far) {
      if (error < far * 1.45) {
        out.tip += way * stride * 0.4;
      }
      break;
    }
    out.tip += way * stride;
    out.sum += sampleColor(out.tip / view).rgb;
    out.seen += 1.0;
  }
  return out;
}

/** How likely a cell is to paint this frame, and how thickly, from how far the canvas is from the picture there. */
fn demand(at: vec2<f32>, off: f32, grid: i32) -> vec2<f32> {
  let least = fx.uRefresh.y;
  let paintIn = fx.uStyle.w;
  if (fx.uStyle.y < 0.5) {
    return vec2<f32>(1.0, 1.0);
  }
  if (paintIn < 0.999) {
    // The finer brushes come out once the broad ones have blocked the picture in.
    let begun = smoothstep(f32(grid) * 0.24, f32(grid) * 0.24 + 0.2, paintIn);
    let sweep = vnoise(at * vec2<f32>(3.0, 2.0) + vec2<f32>(1.7, 4.3)) * 0.55;
    let wave = smoothstep(sweep - 0.12, sweep + 0.3, paintIn);
    let last = smoothstep(0.7, 0.96, paintIn) * 0.4;
    let wanted = smoothstep(least * 0.55, least * 1.65, off);
    return vec2<f32>((wave * (0.1 + paintIn * 0.2) + last) * begun * wanted, 0.95);
  }
  let some = smoothstep(least, least * 2.6, off);
  let much = smoothstep(least * 2.0, least * 4.2, off);
  // Fine strokes cover little, so they come thicker.
  let eager = 1.0 + f32(grid) * 0.5;
  return vec2<f32>(min(1.0, (some * 0.3 + much * 0.6) * eager), mix(0.6, 0.96, max(some, much)));
}

fn effect(uv: vec2<f32>) -> vec4<f32> {
  let texelAt = floor(uv / texel());
  let part = i32(texelAt.x) % 3;
  var grid = 2;
  if (texelAt.y < gridRow(1)) {
    grid = 0;
  } else if (texelAt.y < gridRow(2)) {
    grid = 1;
  }
  let view = fx.uSheet.xy;
  let cell = fx.uCells[grid];
  let id = vec2<f32>(floor(texelAt.x / 3.0), texelAt.y - gridRow(grid)) - vec2<f32>(3.0);
  let none = vec4<f32>(0.0);
  if (id.x > ceil(view.x / cell) + 2.0) {
    return none;
  }
  let salt = frameSalt(grid);
  let chance = hash21(id + salt * 1.73 + vec2<f32>(13.7, 29.3));
  let own = hash21(id + salt * 2.19 + vec2<f32>(47.1, 7.9));
  let rnd = hash22(id + salt);
  let corner = id * cell - gridShift(grid, cell);
  let seed = corner + (vec2<f32>(0.05) + rnd * 0.9) * cell;
  let at = clamp(seed / view, vec2<f32>(0.0), vec2<f32>(1.0));

  let guide = sampleColor2(at);
  let wish = demand(at, guide.a, grid);
  if (chance > wish.x) {
    return none;
  }
  let depth = linearDepth(sampleDepth(at));
  let detail = guide.b;
  let close = 1.0 - smoothstep(2.0, 9.0, abs(depth - fx.uTone.y));
  var place = 1.0;
  if (grid == 0) {
    // Once there is a painting, the broad brush keeps off its details.
    place = select(1.0 - 0.95 * max(smoothstep(0.12, 0.45, detail), close * 0.85), 1.0, fx.uStyle.y < 0.5 || fx.uStyle.w < 0.6);
  } else if (grid == 1) {
    place = mix(0.4, 1.0, max(smoothstep(0.03, 0.3, detail), close));
  } else {
    // The party are painted too: fine strokes only pick out what the middle brush can't say.
    place = fx.uRefresh.z * max(smoothstep(0.1, 0.42, detail) * mix(0.6, 0.32, close), close * 0.1);
  }
  if (hash21(id + salt * 3.1 + vec2<f32>(5.3, 71.9)) > place) {
    return none;
  }

  let width = fx.uWidths[grid] * (0.72 + rnd.y * 0.28);
  let long = 1.6 * cell * (0.7 + rnd.x * 0.3);
  let twice = guide.rg;
  let angle = 0.5 * atan2(twice.y, twice.x) + (own - 0.5) * 0.24;
  let along = vec2<f32>(cos(angle), sin(angle));
  let first = sampleColor(at).rgb;
  let home = perceptualRgb(first);
  let ahead = walk(seed, along, long, home, depth);
  let back = walk(seed, -along, long, home, depth);

  let chord = ahead.tip - back.tip;
  let span = length(chord);
  var axis = along;
  var middle = seed;
  var bend = 0.0;
  let halfLong = max(span * 0.5, width * 0.35);
  if (span > width * 0.7) {
    axis = chord / span;
    middle = (ahead.tip + back.tip) * 0.5;
    let on = dot(seed - middle, axis) / halfLong;
    let aside = dot(seed - middle, vec2<f32>(-axis.y, axis.x));
    bend = clamp(aside / max(1.0 - on * on, 0.35), -0.4 * halfLong, 0.4 * halfLong);
  }
  // Strokes run downwards, or left to right, from where the brush set down.
  let turned = axis.y < -0.2 * axis.x;
  let brush = select(axis, -axis, turned);

  if (part == 0) {
    return vec4<f32>((middle - corner) / cell, atan2(brush.y, brush.x), halfLong + width * 0.22);
  }
  if (part == 1) {
    let mean = (first + ahead.sum + back.sum) / (1.0 + ahead.seen + back.seen);
    return vec4<f32>(mean, wish.y);
  }

  // Narrowed until its sides lie within the form it's on.
  let across = vec2<f32>(-axis.y, axis.x);
  var halfWide = width * 0.5;
  for (var tries = 0; tries < 3; tries++) {
    var worst = 0.0;
    for (var spot = -1; spot <= 1; spot++) {
      let x = f32(spot) * 0.55;
      let spine = middle + axis * x * halfLong + across * bend * (1.0 - x * x);
      worst = max(worst, misfit((spine + across * halfWide) / view, home, depth));
      worst = max(worst, misfit((spine - across * halfWide) / view, home, depth));
    }
    if (worst < fx.uStroke.w * 2.4) {
      break;
    }
    halfWide *= 0.66;
  }
  return vec4<f32>(max(halfWide, fx.uWidths.z * 0.4), select(bend, -bend, turned), depth, own);
}
`,
  gl: /* glsl */ `
${SHARED_GL}
struct Walk {
  vec2 tip;
  vec3 sum;
  float seen;
};

float depthGap(vec2 at, float depth) {
  float there = linearDepth(sampleDepth(at));
  return max(0.0, abs(depth - there) - (0.35 + min(depth, there) * 0.07));
}

float misfit(vec2 at, vec3 home, float depth) {
  return colourDist(perceptualRgb(sampleColor(at).rgb), home) + depthGap(at, depth) * 0.35;
}

/** Walks from a stroke's seed one way along the flow, while the picture stays the seed's colour. */
Walk walk(vec2 seed, vec2 heading, float reach, vec3 home, float depth) {
  vec2 view = uSheet.xy;
  int steps = max(2, int(floor(uBlend.w * 0.5 + 0.5)));
  float stride = reach / float(steps);
  float bendy = uStroke.y;
  float steer = clamp(0.28 + bendy * 0.042, 0.28, 0.78);
  float turnCos = cos(steer);
  float turnSin = sin(steer);
  Walk res;
  res.tip = seed;
  res.sum = vec3(0.0);
  res.seen = 0.0;
  vec2 way = heading;
  for (int k = 0; k < 32; k++) {
    if (k >= steps) {
      break;
    }
    vec2 twice = sampleColor2(res.tip / view).rg;
    float angle = 0.5 * atan(twice.y, twice.x);
    vec2 flow = vec2(cos(angle), sin(angle));
    if (dot(flow, way) < 0.0) {
      flow = -flow;
    }
    way = normalize(mix(way, flow, 0.55));
    float near = uStroke.w * (1.0 + uStroke.z * 2.0 * float(k + 1) / float(steps));
    float far = near * 2.15;
    float error = misfit((res.tip + way * stride) / view, home, depth);
    if (bendy > 0.01 && error > near) {
      vec2 left = vec2(way.x * turnCos - way.y * turnSin, way.x * turnSin + way.y * turnCos);
      vec2 right = vec2(way.x * turnCos + way.y * turnSin, way.y * turnCos - way.x * turnSin);
      float leftError = misfit((res.tip + left * stride) / view, home, depth);
      float rightError = misfit((res.tip + right * stride) / view, home, depth);
      if (leftError < min(error, rightError)) {
        way = left;
        error = leftError;
      } else if (rightError < error) {
        way = right;
        error = rightError;
      }
    }
    if (error > far) {
      if (error < far * 1.45) {
        res.tip += way * stride * 0.4;
      }
      break;
    }
    res.tip += way * stride;
    res.sum += sampleColor(res.tip / view).rgb;
    res.seen += 1.0;
  }
  return res;
}

/** How likely a cell is to paint this frame, and how thickly, from how far the canvas is from the picture there. */
vec2 demand(vec2 at, float off, int grid) {
  float least = uRefresh.y;
  float paintIn = uStyle.w;
  if (uStyle.y < 0.5) {
    return vec2(1.0, 1.0);
  }
  if (paintIn < 0.999) {
    // The finer brushes come out once the broad ones have blocked the picture in.
    float begun = smoothstep(float(grid) * 0.24, float(grid) * 0.24 + 0.2, paintIn);
    float sweep = vnoise(at * vec2(3.0, 2.0) + vec2(1.7, 4.3)) * 0.55;
    float wave = smoothstep(sweep - 0.12, sweep + 0.3, paintIn);
    float last = smoothstep(0.7, 0.96, paintIn) * 0.4;
    float wanted = smoothstep(least * 0.55, least * 1.65, off);
    return vec2((wave * (0.1 + paintIn * 0.2) + last) * begun * wanted, 0.95);
  }
  float some = smoothstep(least, least * 2.6, off);
  float much = smoothstep(least * 2.0, least * 4.2, off);
  // Fine strokes cover little, so they come thicker.
  float eager = 1.0 + float(grid) * 0.5;
  return vec2(min(1.0, (some * 0.3 + much * 0.6) * eager), mix(0.6, 0.96, max(some, much)));
}

vec4 effect(vec2 uv) {
  vec2 texelAt = floor(uv / texel());
  int part = int(texelAt.x) % 3;
  int grid = 2;
  if (texelAt.y < gridRow(1)) {
    grid = 0;
  } else if (texelAt.y < gridRow(2)) {
    grid = 1;
  }
  vec2 view = uSheet.xy;
  float cell = uCells[grid];
  vec2 id = vec2(floor(texelAt.x / 3.0), texelAt.y - gridRow(grid)) - vec2(3.0);
  vec4 none = vec4(0.0);
  if (id.x > ceil(view.x / cell) + 2.0) {
    return none;
  }
  vec2 salt = frameSalt(grid);
  float chance = hash21(id + salt * 1.73 + vec2(13.7, 29.3));
  float own = hash21(id + salt * 2.19 + vec2(47.1, 7.9));
  vec2 rnd = hash22(id + salt);
  vec2 corner = id * cell - gridShift(grid, cell);
  vec2 seed = corner + (vec2(0.05) + rnd * 0.9) * cell;
  vec2 at = clamp(seed / view, vec2(0.0), vec2(1.0));

  vec4 guide = sampleColor2(at);
  vec2 wish = demand(at, guide.a, grid);
  if (chance > wish.x) {
    return none;
  }
  float depth = linearDepth(sampleDepth(at));
  float detail = guide.b;
  float close = 1.0 - smoothstep(2.0, 9.0, abs(depth - uTone.y));
  float place = 1.0;
  if (grid == 0) {
    // Once there is a painting, the broad brush keeps off its details.
    place = uStyle.y < 0.5 || uStyle.w < 0.6 ? 1.0 : 1.0 - 0.95 * max(smoothstep(0.12, 0.45, detail), close * 0.85);
  } else if (grid == 1) {
    place = mix(0.4, 1.0, max(smoothstep(0.03, 0.3, detail), close));
  } else {
    // The party are painted too: fine strokes only pick out what the middle brush can't say.
    place = uRefresh.z * max(smoothstep(0.1, 0.42, detail) * mix(0.6, 0.32, close), close * 0.1);
  }
  if (hash21(id + salt * 3.1 + vec2(5.3, 71.9)) > place) {
    return none;
  }

  float width = uWidths[grid] * (0.72 + rnd.y * 0.28);
  float reach = 1.6 * cell * (0.7 + rnd.x * 0.3);
  vec2 twice = guide.rg;
  float angle = 0.5 * atan(twice.y, twice.x) + (own - 0.5) * 0.24;
  vec2 along = vec2(cos(angle), sin(angle));
  vec3 first = sampleColor(at).rgb;
  vec3 home = perceptualRgb(first);
  Walk ahead = walk(seed, along, reach, home, depth);
  Walk back = walk(seed, -along, reach, home, depth);

  vec2 chord = ahead.tip - back.tip;
  float span = length(chord);
  vec2 axis = along;
  vec2 middle = seed;
  float bend = 0.0;
  float halfLong = max(span * 0.5, width * 0.35);
  if (span > width * 0.7) {
    axis = chord / span;
    middle = (ahead.tip + back.tip) * 0.5;
    float on = dot(seed - middle, axis) / halfLong;
    float aside = dot(seed - middle, vec2(-axis.y, axis.x));
    bend = clamp(aside / max(1.0 - on * on, 0.35), -0.4 * halfLong, 0.4 * halfLong);
  }
  // Strokes run downwards (the picture is bottom to top here), or left to right, from where the brush set down.
  bool turned = axis.y > 0.2 * axis.x;
  vec2 brush = turned ? -axis : axis;

  if (part == 0) {
    return vec4((middle - corner) / cell, atan(brush.y, brush.x), halfLong + width * 0.22);
  }
  if (part == 1) {
    vec3 mean = (first + ahead.sum + back.sum) / (1.0 + ahead.seen + back.seen);
    return vec4(mean, wish.y);
  }

  // Narrowed until its sides lie within the form it's on.
  vec2 across = vec2(-axis.y, axis.x);
  float halfWide = width * 0.5;
  for (int tries = 0; tries < 3; tries++) {
    float worst = 0.0;
    for (int spot = -1; spot <= 1; spot++) {
      float x = float(spot) * 0.55;
      vec2 spine = middle + axis * x * halfLong + across * bend * (1.0 - x * x);
      worst = max(worst, misfit((spine + across * halfWide) / view, home, depth));
      worst = max(worst, misfit((spine - across * halfWide) / view, home, depth));
    }
    if (worst < uStroke.w * 2.4) {
      break;
    }
    halfWide *= 0.66;
  }
  return vec4(max(halfWide, uWidths.z * 0.4), turned ? -bend : bend, depth, own);
}
`,
};

/** Draws the planned strokes, their colour held multiplied by alpha. Reads the plan (colour), the picture (colour 2) and the scene's depth. */
export const STROKE_DRAW: EffectFragment = {
  gpu: /* wgsl */ `
${SHARED_GPU}
struct Pixel {
  at: vec2<f32>,
  colour: vec3<f32>,
  depth: f32,
}

fn planned(column: f32, row: f32, part: f32) -> vec4<f32> {
  return sampleColor((vec2<f32>(column * 3.0 + part, row) + vec2<f32>(0.5)) * inputTexel());
}

/** Shifts a stroke's paint a little warmer or cooler, lighter or darker, as pigments laid side by side differ. */
fn brokenColour(colour: vec3<f32>, own: f32) -> vec3<f32> {
  let level = dot(colour, vec3<f32>(0.2126, 0.7152, 0.0722));
  let amount = fx.uStyle.x * (1.0 - smoothstep(1.5, 5.0, level));
  let warm = (own - 0.5) * 0.24 * amount;
  let light = (fract(own * 13.7) - 0.5) * 0.18 * amount;
  return max(colour * vec3<f32>(1.0 + warm + light, 1.0 + warm * 0.15 + light, 1.0 - warm + light), vec3<f32>(0.0));
}

/** One layer's paint on a pixel: the uppermost stroke there, over the next below it. */
fn layerOf(pixel: Pixel, grid: i32) -> vec4<f32> {
  let cell = fx.uCells[grid];
  let soft = fx.uRefresh.w;
  let shift = gridShift(grid, cell);
  let base = floor((pixel.at + shift) / cell);
  let row0 = gridRow(grid) + 3.0;
  let widest = fx.uWidths[grid] * 0.5;
  let fit = fx.uStroke.w * (3.2 - f32(grid) * 0.9);

  var upper = vec4<f32>(0.0);
  var lower = vec4<f32>(0.0);
  var upperOrder = -1.0;
  var lowerOrder = -1.0;
  for (var oy = -2; oy <= 2; oy++) {
    for (var ox = -2; ox <= 2; ox++) {
      let id = base + vec2<f32>(f32(ox), f32(oy));
      let lie = planned(id.x + 3.0, row0 + id.y, 0.0);
      if (lie.w <= 0.0) {
        continue;
      }
      let away = pixel.at - (id + lie.xy) * cell + shift;
      let axis = vec2<f32>(cos(lie.z), sin(lie.z));
      let across = vec2<f32>(-axis.y, axis.x);
      let x = dot(away, axis) / lie.w;
      let y = dot(away, across);
      if (abs(x) >= 1.0 || abs(y) > widest + 0.45 * lie.w) {
        continue;
      }
      let shape = planned(id.x + 3.0, row0 + id.y, 2.0);
      let halfWide = shape.x;
      let own = shape.w;
      // Round where the brush set down, thinning towards where it lifted off.
      let full = sqrt(max(0.0, 1.0 - pow(abs(x), 3.6))) * mix(1.0, 0.5, smoothstep(-0.1, 1.0, x));
      let side = (y - shape.y * (1.0 - x * x)) / max(halfWide * full, 0.2);
      let ragged = (vnoise(vec2<f32>(x * 7.0 + own * 57.0, sign(side) * 3.0 + own * 31.0)) - 0.5) * 0.3;
      let rim = abs(side) + ragged;
      if (rim > 1.2) {
        continue;
      }
      // The hairs' tracks, running the stroke's length.
      let hairs = clamp(halfWide * 1.5, 0.8, 8.0);
      let track = vec2<f32>(side * hairs + own * 191.0, x * lie.w * 0.035 + own * 37.0);
      let hair = vnoise(track);
      let blur = max(0.1 + 0.3 * soft, 0.8 / max(halfWide * full, 0.5));
      let body = 1.0 - smoothstep(1.0 - blur, 1.0 + blur * 0.35, rim);
      // The paint runs out along the way, and the dry hairs leave gaps.
      let dry = smoothstep(0.1, 1.0, x) * 0.72;
      let paint = body * smoothstep(dry - 0.2, dry + 0.16, hair + 0.16);
      if (paint < 0.03) {
        continue;
      }
      // Nothing behind paints over what's in front of it.
      let behind = 1.0 - smoothstep(0.25 + pixel.depth * 0.05, 0.9 + pixel.depth * 0.12, shape.z - pixel.depth);
      let load = planned(id.x + 3.0, row0 + id.y, 1.0);
      let error = colourDist(pixel.colour, perceptualRgb(load.rgb)) + (hair - 0.5) * 0.05;
      let kept = 1.0 - smoothstep(fit, fit * 1.8, error);
      let alpha = paint * behind * kept * load.a;
      if (alpha < 0.03) {
        continue;
      }
      let order = own + kept * 0.6;
      if (order <= lowerOrder) {
        continue;
      }
      // Light from the upper left rakes over the ridges the hairs leave and the bead at the stroke's edge.
      let next = vnoise(track + vec2<f32>(0.45, 0.0));
      let bead = sign(side) * smoothstep(0.4, 0.85, abs(side));
      let slope = (hair - next) * 1.7 + bead * 0.55;
      let raked = dot(across, vec2<f32>(-0.55, -0.83)) * slope + max(0.0, -x - 0.6) * dot(-axis, vec2<f32>(-0.55, -0.83)) * 0.8;
      let relief = 1.0 + clamp(raked * fx.uCells.w * 0.24, -0.22, 0.3) + (hair - 0.5) * 0.1;
      let laid = vec4<f32>(brokenColour(load.rgb, fract(own * 7.31)) * relief, alpha);
      if (order > upperOrder) {
        lower = upper;
        lowerOrder = upperOrder;
        upper = laid;
        upperOrder = order;
      } else {
        lower = laid;
        lowerOrder = order;
      }
    }
  }
  let under = lower.a * (1.0 - upper.a);
  return vec4<f32>(upper.rgb * upper.a + lower.rgb * under, upper.a + under);
}

fn effect(uv: vec2<f32>) -> vec4<f32> {
  var pixel: Pixel;
  pixel.at = uv * fx.uSheet.xy;
  let seen = sampleColor2(uv).rgb;
  pixel.colour = perceptualRgb(seen);
  pixel.depth = linearDepth(sampleDepth(uv));
  var paint = vec4<f32>(0.0);
  if (fx.uStyle.y < 0.5) {
    // A first canvas has nothing beneath, so it starts from a thin wash of the picture.
    paint = vec4<f32>(seen * 0.92, 1.0);
  }
  for (var grid = 0; grid < 3; grid++) {
    let laid = layerOf(pixel, grid);
    paint = laid + paint * (1.0 - laid.a);
  }
  return paint;
}
`,
  gl: /* glsl */ `
${SHARED_GL}
struct Pixel {
  vec2 at;
  vec3 colour;
  float depth;
};

vec4 planned(float column, float row, float part) {
  return sampleColor((vec2(column * 3.0 + part, row) + vec2(0.5)) * inputTexel());
}

/** Shifts a stroke's paint a little warmer or cooler, lighter or darker, as pigments laid side by side differ. */
vec3 brokenColour(vec3 colour, float own) {
  float level = dot(colour, vec3(0.2126, 0.7152, 0.0722));
  float amount = uStyle.x * (1.0 - smoothstep(1.5, 5.0, level));
  float warm = (own - 0.5) * 0.24 * amount;
  float light = (fract(own * 13.7) - 0.5) * 0.18 * amount;
  return max(colour * vec3(1.0 + warm + light, 1.0 + warm * 0.15 + light, 1.0 - warm + light), vec3(0.0));
}

/** One layer's paint on a pixel: the uppermost stroke there, over the next below it. */
vec4 layerOf(Pixel pixel, int grid) {
  float cell = uCells[grid];
  float soft = uRefresh.w;
  vec2 shift = gridShift(grid, cell);
  vec2 base = floor((pixel.at + shift) / cell);
  float row0 = gridRow(grid) + 3.0;
  float widest = uWidths[grid] * 0.5;
  float fit = uStroke.w * (3.2 - float(grid) * 0.9);
  // The picture runs bottom to top here, so the upper left is the other way up.
  vec2 lamp = vec2(-0.55, 0.83);

  vec4 upper = vec4(0.0);
  vec4 lower = vec4(0.0);
  float upperOrder = -1.0;
  float lowerOrder = -1.0;
  for (int oy = -2; oy <= 2; oy++) {
    for (int ox = -2; ox <= 2; ox++) {
      vec2 id = base + vec2(float(ox), float(oy));
      vec4 lie = planned(id.x + 3.0, row0 + id.y, 0.0);
      if (lie.w <= 0.0) {
        continue;
      }
      vec2 away = pixel.at - (id + lie.xy) * cell + shift;
      vec2 axis = vec2(cos(lie.z), sin(lie.z));
      vec2 across = vec2(-axis.y, axis.x);
      float x = dot(away, axis) / lie.w;
      float y = dot(away, across);
      if (abs(x) >= 1.0 || abs(y) > widest + 0.45 * lie.w) {
        continue;
      }
      vec4 shape = planned(id.x + 3.0, row0 + id.y, 2.0);
      float halfWide = shape.x;
      float own = shape.w;
      // Round where the brush set down, thinning towards where it lifted off.
      float full = sqrt(max(0.0, 1.0 - pow(abs(x), 3.6))) * mix(1.0, 0.5, smoothstep(-0.1, 1.0, x));
      float side = (y - shape.y * (1.0 - x * x)) / max(halfWide * full, 0.2);
      float ragged = (vnoise(vec2(x * 7.0 + own * 57.0, sign(side) * 3.0 + own * 31.0)) - 0.5) * 0.3;
      float rim = abs(side) + ragged;
      if (rim > 1.2) {
        continue;
      }
      // The hairs' tracks, running the stroke's length.
      float hairs = clamp(halfWide * 1.5, 0.8, 8.0);
      vec2 track = vec2(side * hairs + own * 191.0, x * lie.w * 0.035 + own * 37.0);
      float hair = vnoise(track);
      float blur = max(0.1 + 0.3 * soft, 0.8 / max(halfWide * full, 0.5));
      float body = 1.0 - smoothstep(1.0 - blur, 1.0 + blur * 0.35, rim);
      // The paint runs out along the way, and the dry hairs leave gaps.
      float dry = smoothstep(0.1, 1.0, x) * 0.72;
      float paint = body * smoothstep(dry - 0.2, dry + 0.16, hair + 0.16);
      if (paint < 0.03) {
        continue;
      }
      // Nothing behind paints over what's in front of it.
      float behind = 1.0 - smoothstep(0.25 + pixel.depth * 0.05, 0.9 + pixel.depth * 0.12, shape.z - pixel.depth);
      vec4 load = planned(id.x + 3.0, row0 + id.y, 1.0);
      float error = colourDist(pixel.colour, perceptualRgb(load.rgb)) + (hair - 0.5) * 0.05;
      float kept = 1.0 - smoothstep(fit, fit * 1.8, error);
      float alpha = paint * behind * kept * load.a;
      if (alpha < 0.03) {
        continue;
      }
      float order = own + kept * 0.6;
      if (order <= lowerOrder) {
        continue;
      }
      // Light from the upper left rakes over the ridges the hairs leave and the bead at the stroke's edge.
      float next = vnoise(track + vec2(0.45, 0.0));
      float bead = sign(side) * smoothstep(0.4, 0.85, abs(side));
      float slope = (hair - next) * 1.7 + bead * 0.55;
      float raked = dot(across, lamp) * slope + max(0.0, -x - 0.6) * dot(-axis, lamp) * 0.8;
      float relief = 1.0 + clamp(raked * uCells.w * 0.24, -0.22, 0.3) + (hair - 0.5) * 0.1;
      vec4 laid = vec4(brokenColour(load.rgb, fract(own * 7.31)) * relief, alpha);
      if (order > upperOrder) {
        lower = upper;
        lowerOrder = upperOrder;
        upper = laid;
        upperOrder = order;
      } else {
        lower = laid;
        lowerOrder = order;
      }
    }
  }
  float under = lower.a * (1.0 - upper.a);
  return vec4(upper.rgb * upper.a + lower.rgb * under, upper.a + under);
}

vec4 effect(vec2 uv) {
  Pixel pixel;
  pixel.at = uv * uSheet.xy;
  vec3 seen = sampleColor2(uv).rgb;
  pixel.colour = perceptualRgb(seen);
  pixel.depth = linearDepth(sampleDepth(uv));
  vec4 paint = vec4(0.0);
  if (uStyle.y < 0.5) {
    // A first canvas has nothing beneath, so it starts from a thin wash of the picture.
    paint = vec4(seen * 0.92, 1.0);
  }
  for (int grid = 0; grid < 3; grid++) {
    vec4 laid = layerOf(pixel, grid);
    paint = laid + paint * (1.0 - laid.a);
  }
  return paint;
}
`,
};
