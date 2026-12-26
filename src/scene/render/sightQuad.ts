import { Mesh } from "pixi.js";
import type { Geometry, Shader } from "pixi.js";

/** The quad a viewer's sight is drawn on (sightMesh.ts). */
export default class SightQuad extends Mesh<Geometry, Shader> {
  /** Goes up whenever what it draws changes, which Pixi doesn't count for a mesh. */
  version = 0;
}
