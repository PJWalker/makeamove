import { Diorama } from "./diorama/diorama";
import { compose } from "./framing";
import bridge from "./scenes/bridge";
import canyon from "./scenes/canyon";
import castle from "./scenes/castle";
import cave from "./scenes/cave";
import cavern from "./scenes/cavern";
import forest from "./scenes/forest";
import harbour from "./scenes/harbour";
import lair from "./scenes/lair";
import mountain from "./scenes/mountain";

/* eslint-disable @typescript-eslint/no-magic-numbers */
/*
 * The lobby's backdrop scenes, as cel-shaded dioramas (diorama/): the
 * adventuring party (diorama/party.ts) seen from behind, making their way
 * through one of several scenes (scenes/), each laid out afresh from a seed.
 */

const RECIPES = {
  cave,
  forest,
  castle,
  cavern,
  lair,
  mountain,
  bridge,
  harbour,
  canyon,
} satisfies Record<string, (d: Diorama, seed: string) => void>;

export type SceneKind = keyof typeof RECIPES;
/** Every kind of scene, in a fixed order, so a kind can be picked by its index. */
export const SCENE_KINDS = Object.keys(RECIPES) as SceneKind[];

/** A seed for a scene no one has seen before. */
export const freshSeed = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

/** In development, `?backdrop=<kind>` shows only that kind of scene. */
export function chosenKind(): number | undefined {
  if (!import.meta.env.DEV) return undefined;
  const asked = new URLSearchParams(location.search).get("backdrop");
  const kind = SCENE_KINDS.find((each) => each === asked);
  return kind === undefined ? undefined : SCENE_KINDS.indexOf(kind);
}

/** In development, `?seed=<seed>` lays every scene out from that seed, to see one again. */
export function chosenSeed() {
  if (!import.meta.env.DEV) return freshSeed();
  return new URLSearchParams(location.search).get("seed") ?? freshSeed();
}

/** Lays out a scene of `kind` from `seed`, ready to draw. */
export function buildScene(kind: SceneKind, seed = freshSeed()) {
  const diorama = new Diorama(seed);
  RECIPES[kind](diorama, seed);
  diorama.finish();
  const shot = compose(
    {
      party: diorama.party,
      feature: diorama.feature,
      above: diorama.above,
      aside: diorama.aside,
      third: diorama.third,
      pullback: diorama.pullback,
      lockTarget: diorama.lockTarget,
      style: diorama.cameraStyle,
    },
    () => diorama.random(),
  );
  return { kind, diorama, shot };
}
export type BackdropScene = ReturnType<typeof buildScene>;
