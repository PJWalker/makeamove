import type { ReactNode } from "react";
import type SceneController from "../scene/controller";
import { peakOf } from "../scene/heightField";
import { hasElevation } from "../scene/types";
import type { SceneElement } from "../scene/types";
import DistanceField from "./DistanceField";
import ElevationField from "./ElevationField";

/** The selection bar's fields for how high one element is, and how much higher a map's highest ground goes. */
// eslint-disable-next-line import/prefer-default-export -- React Doctor takes a default export for a component.
export function heightFields(
  controller: SceneController,
  element: SceneElement | null,
): ReactNode[] {
  const { grid } = controller.renderer;
  if (!element) return [];
  const fields: ReactNode[] = [];
  if (hasElevation(element) && (element.type !== "map" || controller.gm))
    fields.push(
      <ElevationField
        key={element.id}
        value={controller.renderer.elevations.reading(element)}
        unit={grid.unitName}
        onCommit={(height) => {
          controller.setHeight(element.id, height);
        }}
      />,
    );
  if (element.type === "map" && element.relief && controller.gm)
    fields.push(
      <DistanceField
        key={`peak:${element.id}`}
        label="Height"
        value={peakOf(element, grid)}
        unit={grid.unitName}
        onCommit={(peak) => {
          controller.setProps([element.id], { peak });
        }}
      />,
    );
  return fields;
}
