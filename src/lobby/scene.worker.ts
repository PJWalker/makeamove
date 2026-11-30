import { serveWorker } from "../lib/workerRpc";
import { buildScene } from "./backdropScene";
import { brushAtlas } from "./brushAtlas";
import type { SceneResult, SceneTask } from "./sceneWorker";
import { pack, thin } from "./splat";

serveWorker<SceneTask, SceneResult>(
  ({ kind, seed }) => {
    const { splats, lights, ambient, fog, sky, wind } = buildScene(kind, seed);
    return Promise.resolve({
      type: "build",
      splats: pack(thin(splats)),
      lights,
      ambient,
      fog,
      sky,
      wind,
      brushes: brushAtlas(),
    });
  },
  ({ splats, brushes }) => [splats.buffer, brushes.buffer],
);
