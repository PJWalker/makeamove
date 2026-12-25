import { doorLearned } from "./doorRules";
import { fogShade } from "./fog";
import type { FogMode } from "./fog";
import { shapeCovers } from "./geometry";
import type { Point } from "./grid";
import type { SceneElement } from "./types";
import { blocked, sightSegments } from "./vision";

/** How the players see the scene. */
interface Seeing {
  /** The player characters. */
  pcs: ReadonlySet<string>;
  fog: FogMode;
  /** They see only what their tokens see. */
  vision: boolean;
}

/** The doors players come to know of, now: those open where they can see them (doorRules.ts). */
export default function doorsLearned(
  elements: readonly SceneElement[],
  { pcs, fog, vision }: Seeing,
): string[] {
  const doors = elements.flatMap((element) =>
    element.type === "wall" && element.door && element.open && !element.known ? [element] : [],
  );
  if (doors.length === 0) return [];
  const walls = sightSegments(elements);
  const eyes = elements.filter(
    (element) => element.type === "token" && pcs.has(element.characterId ?? ""),
  );
  const covered = (force: "hide" | "reveal", p: Point) =>
    elements.some(
      (element) => element.type === "fog" && element.force === force && shapeCovers(element, p),
    );
  return doors.flatMap((door) => {
    const inSight = eyes.some((token) => !blocked(token, door, walls));
    const shade = fogShade(fog, vision, {
      hidden: covered("hide", door),
      revealed: covered("reveal", door),
      explored: false,
      inSight,
    });
    return doorLearned("unfound", true, shade === "clear") === "known" ? [door.id] : [];
  });
}
