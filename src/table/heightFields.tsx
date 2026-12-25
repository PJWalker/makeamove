import type { ReactNode } from "react";
import type SceneController from "../scene/controller";
import { peakOf } from "../scene/heightField";
import type { SceneElement } from "../scene/types";
import DistanceField from "./DistanceField";
import ElevationField from "./ElevationField";

/** The selection bar's field for how high one element is: a token's elevation, or a map's highest ground. */
// eslint-disable-next-line import/prefer-default-export -- React Doctor takes a default export for a component.
export function heightFields(
  controller: SceneController,
  element: SceneElement | null,
): ReactNode[] {
  const { grid } = controller.renderer;
  if (element?.type === "token")
    return [
      <ElevationField
        key={element.id}
        value={element.elevation ?? 0}
        unit={grid.unitName}
        onCommit={(elevation) => {
          controller.setProps([element.id], { elevation });
        }}
      />,
    ];
  if (element?.type === "map" && element.relief && controller.gm)
    return [
      <DistanceField
        key={element.id}
        label="Height"
        value={peakOf(element, grid)}
        unit={grid.unitName}
        onCommit={(peak) => {
          controller.setProps([element.id], { peak });
        }}
      />,
    ];
  return [];
}
