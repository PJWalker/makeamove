import type { Application, Container } from "pixi.js";
import type { LightingLayer } from "./lighting";
import type { View } from "./view";

/** Something drawn in the stack: a token, the lamps (their colours, or the darkness they light), or flat drawings. */
type Pass = { id: string; view: View } | { lamps: "dark" | "wash" } | { roots: Container[] };

/** Contiguous flat drawings stay together; a token, or the lamps, splits the stack. */
export default function drawPasses(
  app: Application,
  world: Container,
  { views, lighting }: { views: ReadonlyMap<string, View>; lighting: LightingLayer },
): Pass[] {
  const own = new Map<Container, Pass>([
    ...[...views].map(([id, view]) => [view.root, { id, view }] as const),
    [lighting.lampTint, { lamps: "wash" }],
    [lighting.lit, { lamps: "dark" }],
  ]);
  const passes: Pass[] = [];
  let roots: Container[] = [];
  const add = (root: Container) => {
    if (!root.visible) return;
    const pass = own.get(root);
    if (pass) {
      if (roots.length > 0) passes.push({ roots });
      roots = [];
      passes.push(pass);
    } else roots.push(root);
  };
  const strata = app.stage.children.flatMap((root) => (root === world ? world.children : [root]));
  for (const stratum of strata) {
    if (!stratum.visible) continue;
    if (stratum.children.some((child) => own.has(child))) {
      for (const child of stratum.children) add(child);
    } else add(stratum);
  }
  if (roots.length > 0) passes.push({ roots });
  return passes;
}
