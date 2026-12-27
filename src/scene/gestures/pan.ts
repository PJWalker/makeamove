import { pastSlack } from "../boardTurn";
import { zoomAt } from "../camera";
import { angleOf, wrapAngle } from "../floor";
import type { Gesture, ToolContext, ToolPress } from "./types";

/** The Pan tool, the middle button, or Space held: dragging moves the view. */
export const pan: ToolPress = (c, _e, _world, start) => {
  const cam = c.renderer.camera;
  return {
    kind: "pan",
    cursor: "grabbing",
    move(_e, _world, screen) {
      c.renderer.setCamera({
        ...cam,
        x: cam.x + screen.x - start.x,
        y: cam.y + screen.y - start.y,
      });
    },
  };
};

/** How far two fingers twist before the board turns with them, in radians, so a pinch that wobbles only zooms. */
const TWIST_SLACK = 0.17;

/** Two fingers down: they pan, zoom and turn the board together, whatever the tool. */
export function pinch(c: ToolContext): Gesture {
  const [first, second] = [...c.pointers.keys()] as [number, number];
  /** How the fingers are now; nothing once either has lifted. */
  const grip = () => {
    const a = c.pointers.get(first);
    const b = c.pointers.get(second);
    return (
      a &&
      b && {
        apart: Math.hypot(a.x - b.x, a.y - b.y),
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        angle: Math.atan2(b.y - a.y, b.x - a.x),
      }
    );
  };
  const start = grip()!;
  const cam = c.renderer.camera;
  const startAngle = angleOf(cam.turn);
  let last = start;
  let twist = 0;
  const release = () => {
    if (pastSlack(twist, TWIST_SLACK) !== 0) c.releaseBoard(last.mid);
  };
  return {
    kind: "pinch",
    cursor: "grabbing",
    move() {
      const now = grip();
      if (!now) return;
      // Added up as they go, so they can twist it further than half a turn.
      twist += wrapAngle(now.angle - last.angle);
      last = now;
      const panned = {
        ...cam,
        x: cam.x + now.mid.x - start.mid.x,
        y: cam.y + now.mid.y - start.mid.y,
      };
      c.renderer.setCamera(zoomAt(panned, now.mid, now.apart / start.apart));
      c.turnBoardTo(startAngle + pastSlack(twist, TWIST_SLACK), now.mid);
    },
    end: release,
    cancel: release,
  };
}
