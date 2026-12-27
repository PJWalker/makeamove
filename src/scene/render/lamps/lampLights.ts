import { PlaneGeometry, Vector2 } from "three";
import type { OrthographicCamera, WebGLRenderer } from "three";
import Crowd from "./crowd";
import type { Lit } from "./figures";
import HeightMap from "./heightMap";
import Lamp from "./lamp";
import LitCut from "./litCut";
import Shone from "./shone";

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
  private readonly quad = new PlaneGeometry(1, 1);
  private readonly shone = new Shone(this.quad);
  /** The lamps' colours, and the darkness, to lay over the view. */
  readonly over = [this.shone.wash, this.shone.dark];
  private readonly lamps = new Map<string, Lamp>();
  private readonly crowd = new Crowd();
  private readonly heights = new HeightMap(this.quad);
  private readonly lit = new LitCut(this.quad);
  private readonly pixels = new Vector2();

  constructor() {
    this.shone.from.add(this.lit.mesh);
  }

  /** Light the scene. */
  draw(renderer: WebGLRenderer, camera: OrthographicCamera, scene: Lit & { orders: LampOrders }) {
    const { orders } = scene;
    const { wash, dark } = this.shone;
    wash.visible = orders.wash !== null;
    dark.visible = orders.dark !== null;
    const lamps = orders.wash === null && orders.dark === null ? [] : scene.lamps;
    const shining = new Set(lamps.map((lamp) => lamp.id));
    for (const [id, lamp] of this.lamps) {
      if (shining.has(id)) continue;
      lamp.dispose();
      this.lamps.delete(id);
    }
    if (orders.wash === null && orders.dark === null) return;

    renderer.getDrawingBufferSize(this.pixels);
    if (lamps.length > 0 || scene.lit)
      this.heights.draw(renderer, camera, { lit: scene, pixels: this.pixels });
    for (const lamp of lamps) {
      let drawn = this.lamps.get(lamp.id);
      if (!drawn) {
        drawn = new Lamp(this.quad);
        this.lamps.set(lamp.id, drawn);
        this.shone.from.add(drawn.mesh);
      }
      drawn.update(lamp, scene, {
        heights: this.heights.target.texture,
        pixels: this.pixels,
        look: (view) => {
          this.crowd.look(renderer, view, scene.cell);
        },
      });
    }
    wash.renderOrder = orders.wash ?? 0;
    dark.renderOrder = orders.dark ?? 0;
    const { right: width, bottom } = camera;
    this.lit.mesh.position.set(width / 2, bottom / 2, 0);
    this.lit.mesh.scale.set(width, -bottom, 1);
    this.lit.follow(scene, { texture: this.heights.target.texture, pixels: this.pixels });
    this.shone.gather(renderer, camera, { pixels: this.pixels, dark: scene.dark });
    renderer.setRenderTarget(null);
    renderer.setClearColor(0x00_00_00, 0);
  }

  dispose() {
    for (const lamp of this.lamps.values()) lamp.dispose();
    this.crowd.dispose();
    this.heights.dispose();
    this.shone.dispose();
    this.quad.dispose();
    this.lit.dispose();
  }
}
