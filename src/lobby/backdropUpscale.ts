/* eslint-disable @typescript-eslint/no-magic-numbers, new-cap */
import {
  and,
  clamp,
  dot,
  exp,
  float,
  floor,
  Fn,
  ivec2,
  max,
  min,
  round,
  select,
  texture,
  uniform,
  uv,
  vec2,
  vec4,
} from "three/tsl";
import {
  HalfFloatType,
  Matrix4,
  NodeMaterial,
  QuadMesh,
  RenderTarget,
  Vector2,
  Vector3,
} from "three/webgpu";
import type { WebGPURenderer } from "three/webgpu";

/*
 * Temporal upscaling for the backdrop. Its strokes are drawn into a picture
 * with a quarter of the screen's pixels (half as many each way), shifted by a
 * different fraction of a pixel each frame, and every frame is folded into a
 * full-size picture that builds the detail back up, as a camera's sensor
 * shift does. Each of its pixels takes the drawn pixel that landed nearest
 * it, counting it for more the nearer it landed, and keeps a running,
 * weighted average (the weight in its alpha). Where something moves (a
 * flame, the smoke, strokes painting in) the average no longer matches, so
 * it's kept within the range of colours the new frame has around that point,
 * and nothing trails.
 *
 * As the camera moves, what's been built up is carried along with it: each
 * pixel looks back to where it was in the last frame, as though everything
 * lay at the depth the camera looks at. That's exact for what it looks at,
 * and near enough elsewhere for the range kept to tidy up.
 */

/** How much of the screen's width and height the strokes are drawn at. */
export const SHARE = 0.5;
/** The most weight the average builds up while the picture moves, against a new frame's weight of at most 1. */
const MOVING_WEIGHT = 8;
/** How many frames a still picture is built up from. */
export const STILL_FRAMES = 16;
/** The shifts, in drawn pixels, that each frame takes in turn: a Halton (2, 3) sequence. */
const SHIFTS = Array.from({ length: STILL_FRAMES }, (_, index) => [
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

/** An upscaler for the backdrop: draw into its `target`, then `resolve`, and show its `picture`. */
function backdropUpscale() {
  const drawn = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  const built: [RenderTarget, RenderTarget] = [
    new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }),
    new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }),
  ];
  const current = texture(drawn.texture);
  const history = texture(built[0].texture);
  const picture = texture(built[0].texture);
  const shift = uniform(new Vector2());
  const drawnSize = uniform(new Vector2(1, 1));
  const pictureSize = uniform(new Vector2(1, 1));
  /** The most weight the average may build up; 0 throws away what's been built up. */
  const most = uniform(0);
  /** From where a point is on screen now to where it was last frame, at the depth `focus` (on screen, from -1 to 1) looked at. */
  const reproject = uniform(new Matrix4());
  const focus = uniform(0);

  /**
   * What's been built up, at a point between its pixels: a Catmull-Rom
   * spline through the sixteen around it (from five samples, leaving the
   * corners out), which stays sharp where a blend of the nearest four would
   * blur a little more every frame the camera moves.
   */
  const sharpHistory = (point: ReturnType<typeof vec2>) => {
    const at = point.mul(pictureSize);
    const middle = floor(at.sub(0.5)).add(0.5);
    const f = at.sub(middle);
    const w0 = f.mul(f.mul(f.mul(-0.5).add(1)).sub(0.5));
    const w1 = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1);
    const w2 = f.mul(f.mul(f.mul(-1.5).add(2)).add(0.5));
    const w3 = f.mul(f).mul(f.mul(0.5).sub(0.5));
    const w12 = w1.add(w2);
    const near = middle.add(w2.div(w12)).div(pictureSize);
    const before = middle.sub(1).div(pictureSize);
    const after = middle.add(2).div(pictureSize);
    const up = w12.x.mul(w0.y);
    const left = w0.x.mul(w12.y);
    const centre = w12.x.mul(w12.y);
    const right = w3.x.mul(w12.y);
    const down = w12.x.mul(w3.y);
    const sum = history
      .sample(vec2(near.x, before.y))
      .mul(up)
      .add(history.sample(vec2(before.x, near.y)).mul(left))
      .add(history.sample(near).mul(centre))
      .add(history.sample(vec2(after.x, near.y)).mul(right))
      .add(history.sample(vec2(near.x, after.y)).mul(down));
    const weights = up.add(left).add(centre).add(right).add(down);
    return sum.div(weights).max(0);
  };

  const resolve = Fn(() => {
    const at = uv();
    // This pixel's centre, in drawn pixels, and the drawn pixel whose shifted centre landed nearest it.
    const point = at.mul(drawnSize);
    const nearest = round(point.sub(shift.add(0.5)));
    const apart = point.sub(nearest.add(shift).add(0.5));
    const load = (x: number, y: number) =>
      current.load(ivec2(clamp(nearest.add(vec2(x, y)), vec2(0), drawnSize.sub(1)))).max(0);
    const now = load(0, 0);
    const [left, right, below, above] = [load(-1, 0), load(1, 0), load(0, -1), load(0, 1)];
    const low = min(min(min(left, right), min(below, above)), now);
    const high = max(max(max(left, right), max(below, above)), now);
    // A Gaussian, near enough a Blackman-Harris window, on how far it landed in this picture's pixels.
    const away = apart.div(SHARE);
    const weight = exp(dot(away, away).mul(-2.29));
    // Where this pixel was last frame: screen y runs up, the picture's down.
    const was = reproject.mul(vec4(at.x.mul(2).sub(1), float(1).sub(at.y.mul(2)), focus, 1));
    const back = vec2(was.x.div(was.w).add(1).mul(0.5), float(1).sub(was.y.div(was.w)).mul(0.5));
    const inside = and(
      and(back.x.greaterThanEqual(0), back.x.lessThanEqual(1)),
      and(back.y.greaterThanEqual(0), back.y.lessThanEqual(1)),
    );
    const before = sharpHistory(back);
    const kept = clamp(before.rgb, low.rgb, high.rgb);
    const gathered = select(inside, min(before.a, most), 0);
    const total = gathered.add(weight);
    return vec4(kept.mul(gathered).add(now.rgb.mul(weight)).div(total), total);
  });
  const material = new NodeMaterial();
  material.fragmentNode = resolve();
  const quad = new QuadMesh(material);
  let frame = 0;
  /** Whether to throw away what's been built up, at the next frame. */
  let fresh = true;
  /** The built-up picture written last, and the one before, to be written next. */
  let [newer, older] = built;
  /** The camera's view and projection last frame, before its shift. */
  const lastView = new Matrix4();
  let viewed = false;
  const unview = new Matrix4();
  const looked = new Vector3();

  return {
    /** The target to draw the picture into. */
    target: drawn,
    /** The built-up picture, at full size; its alpha is how much it's built up from. */
    picture,
    /** Sizes the pictures for a screen `width` by `height` device pixels, and starts building afresh. */
    setSize(width: number, height: number) {
      drawn.setSize(
        Math.max(1, Math.round(width * SHARE)),
        Math.max(1, Math.round(height * SHARE)),
      );
      for (const target of built) target.setSize(width, height);
      pictureSize.value.set(width, height);
      drawnSize.value.set(drawn.width, drawn.height);
      fresh = true;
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
     * Takes in the camera's view and projection for this frame, before its
     * shift, and the point it looks at, so what's been built up moves with it.
     */
    view(viewProjection: Matrix4, lookingAt: Vector3) {
      unview.copy(viewProjection).invert();
      reproject.value.multiplyMatrices(viewed ? lastView : viewProjection, unview);
      focus.value = looked.copy(lookingAt).applyMatrix4(viewProjection).z;
      lastView.copy(viewProjection);
      viewed = true;
    },
    /**
     * Folds the picture just drawn into what's been built up, which counts
     * for no more than `weight` frames.
     */
    resolve(renderer: WebGPURenderer, weight = MOVING_WEIGHT) {
      most.value = fresh ? 0 : weight;
      fresh = false;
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
      fresh = true;
    },
    dispose() {
      drawn.dispose();
      for (const target of built) target.dispose();
      material.dispose();
    },
  };
}

export default backdropUpscale;
