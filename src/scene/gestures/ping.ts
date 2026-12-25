import { coalesced, dragged } from "./types";
import type { ToolPress } from "./types";

/** The Ping: a click pings the map for everyone; a drag leaves a fading trail. */
const ping: ToolPress = (c, _e, start) => {
  c.presence?.ping(c.pointed(start));
  let active = false;
  return {
    kind: "trail",
    move(e, world) {
      if (!active) {
        if (!dragged(c, start, world)) return;
        active = true;
        c.presence?.trailTo(c.pointed(start));
      }
      c.presence?.trailTo(...coalesced(c, e).map(([, p]) => c.pointed(p)));
    },
    end: () => c.presence?.endTrail(),
    cancel: () => c.presence?.endTrail(),
  };
};

export default ping;
