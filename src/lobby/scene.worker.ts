import { serveWorker } from "../lib/workerRpc";
import { buildScene } from "./backdropScene";
import { brushAtlas } from "./brushAtlas";
import { VIEWER } from "./sceneRecipe";
import type { SceneResult, SceneTask } from "./sceneWorker";
import { dot, normalize, pack, sub } from "./splat";
import type { Splat } from "./splat";

const EYE = VIEWER.eye;
const FORWARD = normalize(sub(VIEWER.target, EYE));
const viewDepth = (splat: Splat) => dot(sub(splat.at, EYE), FORWARD);

serveWorker<SceneTask, SceneResult>(
  ({ kind, seed }) => {
    const { splats, lights, partyAt, ambient, fog, sky, wind } = buildScene(kind, seed);
    // Pre-sort back-to-front so depth-sorted draws read the splat texture sequentially in GPU cache.
    splats.sort((a, b) => viewDepth(b) - viewDepth(a));
    return Promise.resolve({
      type: "build",
      splats: pack(splats),
      lights,
      partyAt,
      ambient,
      fog,
      sky,
      wind,
      brushes: brushAtlas(),
    });
  },
  ({ splats, brushes }) => [splats.buffer, brushes.buffer],
);
