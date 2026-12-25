import type { ToolPress } from "./types";

/** The Ruler: measures from the press to the pointer, shown to everyone while it's held. */
const ruler: ToolPress = (c, _press, pressed) => {
  const start = c.pointed(pressed);
  c.presence?.setRuler({ a: start, b: start });
  const clear = () => c.presence?.setRuler(null);
  return {
    kind: "ruler",
    move: (_e, world) => c.presence?.setRuler({ a: start, b: c.pointed(world) }),
    end: clear,
    cancel: clear,
  };
};

export default ruler;
