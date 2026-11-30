/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { Vec3 } from "./splat";

/*
 * How the lobby backdrop's eye (backdropStage.ts) leans towards the mouse, a
 * little, so the scene shifts in depth: it catches up with where the mouse
 * puts it gradually, and goes back to the middle when the mouse leaves.
 */

/** How far the eye moves with the mouse, in metres. */
const SWAY = { x: 0.4, y: 0.2 };
/** How quickly the eye catches up with the mouse: the share of the way it closes in a second is 1 - e^-rate. */
const SWAY_RATE = 1.54;

/** An eye that follows the mouse, unless `still` says it shouldn't now; `dispose` stops it listening. */
function eyeSway(still: () => boolean) {
  const pointer = { x: 0, y: 0 };
  const sway = { x: 0, y: 0 };
  const move = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || still()) return;
    pointer.x = Math.max(-1, Math.min(1, (event.clientX / innerWidth) * 2 - 1));
    pointer.y = Math.max(-1, Math.min(1, 1 - (event.clientY / innerHeight) * 2));
  };
  const reset = () => {
    pointer.x = 0;
    pointer.y = 0;
  };
  const leave = (event: MouseEvent) => {
    if (!event.relatedTarget) reset();
  };
  globalThis.addEventListener("pointermove", move, { passive: true });
  document.addEventListener("mouseout", leave);
  globalThis.addEventListener("blur", reset);
  return {
    /** Moves the eye `seconds` further towards where the mouse puts it. */
    follow(seconds: number) {
      const closing = 1 - Math.exp(-Math.min(0.1, Math.max(0, seconds)) * SWAY_RATE);
      sway.x += (pointer.x - sway.x) * closing;
      sway.y += (pointer.y - sway.y) * closing;
    },
    /** Where an eye at `at` is, leaning as it does now. */
    lean(at: Vec3): Vec3 {
      return [at[0] + sway.x * SWAY.x, at[1] + sway.y * SWAY.y, at[2]];
    },
    /** Puts the eye back in the middle at once. */
    centre() {
      reset();
      sway.x = 0;
      sway.y = 0;
    },
    dispose() {
      globalThis.removeEventListener("pointermove", move);
      document.removeEventListener("mouseout", leave);
      globalThis.removeEventListener("blur", reset);
    },
  };
}

export default eyeSway;
