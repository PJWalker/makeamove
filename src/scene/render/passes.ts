import type { Application, Container } from "pixi.js";
import type { LightingLayer } from "./lighting";
import type { View } from "./view";

/** Something drawn in the stack: a token, the lamps (their colours, or the darkness they light), or flat drawings. */
type Pass = { id: string; view: View } | { lamps: "dark" | "wash" } | { roots: Container[] };

/** Neighbouring tokens put in order of `over`, keeping how they're stacked where that's the same. */
function sorted(passes: Pass[], over: (id: string) => number): Pass[] {
  const out: Pass[] = [];
  let tokens: { pass: Pass; over: number }[] = [];
  const flush = () => {
    out.push(...tokens.toSorted((a, b) => a.over - b.over).map((t) => t.pass));
    tokens = [];
  };
  for (const pass of passes) {
    if ("id" in pass) tokens.push({ pass, over: over(pass.id) });
    else {
      flush();
      out.push(pass);
    }
  }
  flush();
  return out;
}

/** Contiguous flat drawings stay together; a token, or the lamps, splits the stack. Tokens go over those lower by `over`. */
export default function drawPasses(
  app: Application,
  world: Container,
  {
    views,
    lighting,
    over,
  }: { views: ReadonlyMap<string, View>; lighting: LightingLayer; over: (id: string) => number },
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
  return sorted(passes, over);
}
