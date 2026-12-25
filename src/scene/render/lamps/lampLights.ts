import {
  Group,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  PlaneGeometry,
  Scene,
  Vector2,
  WebGLRenderTarget,
} from "three";
import type { OrthographicCamera, WebGLRenderer } from "three";
import { CUT, FLAT } from "./blending";
import Crowd from "./crowd";
import type { Lit } from "./figures";
import HeightMap from "./heightMap";
import Lamp from "./lamp";

/*
 * Lamps, in three dimensions. Each token is a figure standing on the map (or
 * over it, at its elevation), and each lamp hangs over the floor. Six views
 * from the lamp, one for each side of a cube, record how far off the nearest
 * figure is every way it shines; then every pixel in its reach asks how much
 * of the lamp the figures leave in view from there, at the height of what's
 * drawn there. So shadows lengthen away from a lamp, soften with distance,
 * come loose from a token that's off the ground, and fall on the floor but
 * not on the tops of the figures they pass. Walls reach over every lamp, and
 * are worked out exactly instead (wallShade.ts).
 *
 * What a lamp lights is cut out of the darkness, and washed with its colour.
 */

/** The lamps' places in the stack, null for what doesn't show. */
export type LampOrders = Record<"dark" | "wash", number | null>;

/** The scene's lamps, and the darkness they're cut out of. */
export default class LampLights {
  /** The lamps' colours, washed over what they light. */
  readonly wash = new Group();
  /** The darkness, with the light cut out of it. */
  readonly dark: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly quad = new PlaneGeometry(1, 1);
  private readonly lamps = new Map<string, Lamp>();
  private readonly crowd = new Crowd();
  private readonly heights = new HeightMap(this.quad);
  /** The darkness as it's put together, apart from the rest so that cutting only cuts it. */
  private readonly darkness = new WebGLRenderTarget(1, 1, { depthBuffer: false });
  private readonly cuts = new Scene();
  private readonly lit: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly pixels = new Vector2();

  constructor() {
    const { quad } = this;
    this.dark = new Mesh(
      quad,
      new MeshBasicMaterial({
        ...FLAT,
        map: this.darkness.texture,
        blending: NormalBlending,
        toneMapped: false,
      }),
    );
    this.lit = new Mesh(quad, new MeshBasicMaterial({ ...FLAT, ...CUT, toneMapped: false }));
    this.cuts.add(this.lit);
  }

  /** Light the scene. */
  draw(renderer: WebGLRenderer, camera: OrthographicCamera, scene: Lit & { orders: LampOrders }) {
    const { orders } = scene;
    this.wash.visible = orders.wash !== null;
    this.dark.visible = orders.dark !== null;
    const lamps = orders.wash === null && orders.dark === null ? [] : scene.lamps;
    const shining = new Set(lamps.map((lamp) => lamp.id));
    for (const [id, lamp] of this.lamps) {
      if (shining.has(id)) continue;
      lamp.dispose();
      this.lamps.delete(id);
    }
    if (orders.wash === null && orders.dark === null) return;

    renderer.getDrawingBufferSize(this.pixels);
    this.heights.target.setSize(this.pixels.x, this.pixels.y);
    if (lamps.length > 0) this.heights.draw(renderer, camera, scene);
    for (const lamp of lamps) {
      let drawn = this.lamps.get(lamp.id);
      if (!drawn) {
        drawn = new Lamp(this.quad);
        this.lamps.set(lamp.id, drawn);
        this.cuts.add(drawn.cut);
        this.wash.add(drawn.wash);
      }
      drawn.update(lamp, scene, {
        heights: this.heights.target.texture,
        pixels: this.pixels,
        look: (view) => {
          this.crowd.look(renderer, view, scene.cell);
        },
      });
      drawn.wash.renderOrder = orders.wash ?? 0;
    }
    if (orders.dark !== null) {
      const { right: width, bottom } = camera;
      for (const mesh of [this.dark, this.lit]) {
        mesh.position.set(width / 2, bottom / 2, 0);
        mesh.scale.set(width, -bottom, 1);
      }
      this.dark.renderOrder = orders.dark;
      this.lit.visible = scene.lit !== null;
      if (this.lit.material.map !== scene.lit) {
        this.lit.material.map = scene.lit;
        this.lit.material.needsUpdate = true;
      }
      this.darkness.setSize(this.pixels.x, this.pixels.y);
      renderer.setClearColor(0x00_00_00, scene.dark);
      renderer.setRenderTarget(this.darkness);
      renderer.render(this.cuts, camera);
    }
    renderer.setRenderTarget(null);
    renderer.setClearColor(0x00_00_00, 0);
  }

  dispose() {
    for (const lamp of this.lamps.values()) lamp.dispose();
    this.crowd.dispose();
    this.heights.dispose();
    this.darkness.dispose();
    this.quad.dispose();
    this.dark.material.dispose();
    this.lit.material.dispose();
  }
}
