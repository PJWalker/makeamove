/* eslint-disable @typescript-eslint/no-magic-numbers, new-cap */
import {
  clamp,
  dot,
  exp,
  float,
  Fn,
  ivec2,
  max,
  mix,
  round,
  sqrt,
  texture,
  uniform,
  uv,
  vec2,
  vec4,
} from "three/tsl";
import { HalfFloatType, NodeMaterial, QuadMesh, RenderTarget, Vector2 } from "three/webgpu";
import type { Matrix4, Node, WebGPURenderer } from "three/webgpu";

/*
 * Temporal upscaling for the backdrop. Its strokes are drawn into a picture
 * with a quarter of the screen's pixels (half as many each way), shifted by a
 * different fraction of a pixel each frame, and every frame's picture is
 * folded into a full-size one that builds up the detail over a few frames,
 * as a camera's sensor shift does. Most of the picture holds still from one
 * frame to the next, and that is all sharpened. Where something moves (a
 * flame, the smoke, strokes painting in) the history no longer matches, so
 * it's kept within the range of colours the new frame has around that point,
 * and the new frame takes over rather than leaving a trail.
 *
 * Nothing is reprojected: the eye moves slowly enough with the mouse that
 * keeping the history in range is all it needs.
 */

/** How much of the screen's width and height the strokes are drawn at. */
export const SHARE = 0.5;
/** How much each new frame counts against what's been built up, while the picture moves. */
const BLEND = 0.12;
/** How many frames a still picture is built up from. */
export const STILL_FRAMES = 16;
/** The shifts, in drawn pixels, that each frame takes in turn: a Halton (2, 3) sequence. */
const SHIFTS = Array.from({ length: 8 }, (_, index) => [
  halton(index + 1, 2) - 0.5,
  halton(index + 1, 3) - 0.5,
]);

function halton(index: number, base: number) {
  let result = 0;
  let fraction = 1 / base;
  let rest = index;
  while (rest > 0) {
    result += fraction * (rest % base);
    rest = Math.floor(rest / base);
    fraction /= base;
  }
  return result;
}

const NEIGHBOURS = [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => [x, y] as const));

/** Pulls `history` towards `centre` until it's inside the box from `low` to `high`. */
const clipToBox = (history: Node<"vec4">, low: Node<"vec4">, high: Node<"vec4">) => {
  const centre = high.add(low).mul(0.5);
  const extent = high.sub(low).mul(0.5).add(1e-4);
  const away = history.sub(centre);
  const reach = away.div(extent).abs();
  const furthest = max(max(reach.x, reach.y), reach.z);
  return centre.add(away.div(max(furthest, 1)));
};

/** An upscaler for pictures drawn by `draw` into the target it's given. */
function backdropUpscale() {
  const drawn = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  const built: [RenderTarget, RenderTarget] = [
    new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }),
    new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }),
  ];
  const current = texture(drawn.texture);
  const history = texture(built[0].texture);
  const shift = uniform(new Vector2());
  const drawnSize = uniform(new Vector2(1, 1));
  /** How much the new frame counts: all of it with nothing built up, less as frames are gathered. */
  const blend = uniform(1);

  const resolve = Fn(() => {
    const at = uv();
    // This pixel's centre, in drawn pixels, and the drawn pixel whose shifted centre is nearest.
    const point = at.mul(drawnSize);
    const nearest = round(point.sub(shift.add(0.5)));
    const sum = vec4(0).toVar();
    const weight = float(0).toVar();
    const mean = vec4(0).toVar();
    const square = vec4(0).toVar();
    for (const [x, y] of NEIGHBOURS) {
      const tap = nearest.add(vec2(x, y));
      const apart = point.sub(tap.add(shift.add(0.5)));
      // A Gaussian, near enough a Blackman-Harris window, over the drawn pixels around this one.
      const share = exp(dot(apart, apart).mul(-2.29));
      const colour = current.load(ivec2(clamp(tap, vec2(0), drawnSize.sub(1)))).max(0);
      sum.addAssign(colour.mul(share));
      weight.addAssign(share);
      mean.addAssign(colour);
      square.addAssign(colour.mul(colour));
    }
    const now = sum.div(max(weight, 1e-5));
    const average = mean.div(NEIGHBOURS.length);
    const spread = sqrt(max(square.div(NEIGHBOURS.length).sub(average.mul(average)), 0));
    const kept = clipToBox(history.sample(at), average.sub(spread), average.add(spread));
    return mix(kept, now, blend);
  });
  const picture = texture(built[0].texture);
  const material = new NodeMaterial();
  material.fragmentNode = resolve();
  const quad = new QuadMesh(material);
  let frame = 0;
  /** Frames gathered into the built-up picture since it was started afresh. */
  let gathered = 0;
  /** The built-up picture written last, and the one before, to be written next. */
  let [newer, older] = built;

  return {
    /** The target to draw the picture into. */
    target: drawn,
    /** The built-up picture, at full size. */
    picture,
    /** Sizes the pictures for a screen `width` by `height` device pixels, and starts building afresh. */
    setSize(width: number, height: number) {
      drawn.setSize(
        Math.max(1, Math.round(width * SHARE)),
        Math.max(1, Math.round(height * SHARE)),
      );
      for (const target of built) target.setSize(width, height);
      drawnSize.value.set(drawn.width, drawn.height);
      gathered = 0;
    },
    /**
     * Shifts a projection by this frame's fraction of a pixel, as a camera's
     * view offset would, and remembers the shift for `resolve`.
     */
    shift(projection: Matrix4) {
      const [x = 0, y = 0] = SHIFTS[frame % SHIFTS.length] ?? [];
      shift.value.set(x, y);
      const { elements } = projection;
      elements[8] += (2 * x) / drawn.width;
      elements[9] -= (2 * y) / drawn.height;
    },
    /**
     * Folds the picture just drawn into what's been built up: an even average
     * of the frames gathered so far, until each new frame counts for `least`.
     */
    resolve(renderer: WebGPURenderer, least = BLEND) {
      blend.value = Math.max(1 / (gathered + 1), least);
      gathered++;
      history.value = newer.texture;
      renderer.setRenderTarget(older);
      quad.render(renderer);
      renderer.setRenderTarget(null);
      [older, newer] = [newer, older];
      picture.value = newer.texture;
      frame++;
    },
    /** Starts building afresh, as when the picture has changed all over. */
    restart() {
      gathered = 0;
    },
    dispose() {
      drawn.dispose();
      for (const target of built) target.dispose();
      material.dispose();
    },
  };
}

export default backdropUpscale;
