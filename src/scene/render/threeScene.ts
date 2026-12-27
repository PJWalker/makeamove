import {
  AmbientLight,
  CustomBlending,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  PCFShadowMap,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  WebGLRenderer,
} from "three";
import type { Application, Bounds, Container, Rectangle } from "pixi.js";
import { riseOf, squashOf, toScreen, toWorld, unturned } from "../camera";
import { floorTurn, turnAngle } from "../floor";
import { isPlainToken } from "../types";
import type { TokenElement, Transform } from "../types";
import { leanOf } from "../relief";
import { AT_REST } from "../tokenMotion";
import LampLights from "./lamps/lampLights";
import type { LampOrders } from "./lamps/lampLights";
import type { Figure } from "./lamps/figures";
import type { LightingLayer } from "./lighting";
import { looksOf, sameLooks } from "./looks";
import type { Looks } from "./looks";
import { cellOf } from "./motions";
import drawPasses from "./passes";
import type { RenderState } from "./state";
import { disposeSurface, paint, raster, surface } from "./surface";
import type { Surface } from "./surface";
import type { View } from "./view";

/** A picture of flat drawings, and how they looked, and the size of the view, when it was last up to date. */
interface FlatSurface extends Surface {
  looks: Looks | null;
  view: string;
}

interface TokenSurface extends Surface {
  side: Mesh<CylinderGeometry, MeshStandardMaterial>;
  key: string;
  source: Container | null;
  /** As lamps meet it, where it's drawn now. */
  figure: Figure | null;
  /** What its picture was drawn at, in px per map unit. */
  resolution: number;
}

const LOOK = {
  white: 0xff_ff_ff,
  shadowSize: 2048,
  ambient: 1.5,
  radius: 0.5,
  segments: 48,
  thickness: 0.05,
  cameraMargin: 1000,
  cameraDepth: 4,
  lightSlope: 0.3,
};

/**
 * The part of the map a token's picture covers. Pixi cuts a picture's size down
 * to whole units, which would shave its right and bottom edges, so this rounds
 * out instead, with a unit's room for the edges to fade in.
 */
function pictureFrame(bounds: Bounds): Rectangle {
  return bounds.rectangle.clone().ceil().pad(1);
}

const PICTURE = {
  /** The most px a token's picture is drawn at, per map unit. */
  maxResolution: 4,
  /** How long, in ms, the zoom holds still before pictures are redrawn to suit it. */
  settleMs: 150,
  /** How long, in ms, a frame may spend redrawing them, so many tokens don't stall it. */
  budgetMs: 8,
};

/** What a token's picture shows: it's redrawn only when this changes, so whatever animates in it belongs here. */
function tokenTextureKey(view: View, transform: Transform): string {
  return [
    view.key,
    view.revision,
    transform.w,
    transform.h,
    transform.rot,
    view.root.alpha,
    view.pose?.scale.x,
    view.pose?.scale.y,
    view.pose?.rotation,
    view.grey,
    view.dropHighlight?.visible,
    view.dropFlash?.visible,
    view.dropFlash?.alpha,
  ].join(":");
}

/**
 * Three.js owns the visible canvas, geometry, camera, lamps and shadows: soft
 * ones from an overhead light under what's on the ground, and longer ones from
 * each lamp (lamps/).
 * Retained Pixi drawings supply textures, keeping its exact fog/annotation
 * stack and existing hit coordinates. They're drawn as they show on screen, so
 * the orthographic camera never tilts: the tokens stand on a stage that does.
 */
export default class ThreeScene {
  readonly renderer = new WebGLRenderer({ alpha: true, antialias: true });
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera();
  /** What stands on the floor, and the light over it: x and y are across and up the floor, z is up from it, in zoomed px. */
  private readonly stage = new Group();
  private readonly light = new DirectionalLight(LOOK.white, 2);
  private readonly shadow = new Mesh(
    new PlaneGeometry(1, 1),
    new ShadowMaterial({ opacity: 0.3, depthTest: false, depthWrite: false }),
  );
  private readonly layers: FlatSurface[] = [];
  private readonly tokens = new Map<string, TokenSurface>();
  private readonly failed = new Set<string>();
  private shadowKey = "";
  private readonly lamps = new LampLights();
  /** What's lit whatever the lamps do. */
  private readonly lit = surface();
  private zoom: number | null = null;
  /** When this frame stops redrawing pictures to suit the zoom; null until it starts. */
  private redrawUntil: number | null = null;
  /** Running while the map zooms: until it's done, the GPU scales the pictures there are. */
  private settling: ReturnType<typeof setTimeout> | null = null;

  private readonly state: RenderState;

  constructor(state: RenderState) {
    this.state = state;
    this.renderer.setPixelRatio(devicePixelRatio);
    this.renderer.setClearColor(0x00_00_00, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(LOOK.shadowSize, LOOK.shadowSize);
    this.light.shadow.normalBias = 0.2;
    this.shadow.receiveShadow = true;
    this.stage.matrixAutoUpdate = false;
    this.stage.add(this.light, this.light.target);
    this.scene.add(
      this.stage,
      new AmbientLight(LOOK.white, LOOK.ambient),
      this.shadow,
      ...this.lamps.over,
    );
    this.renderer.domElement.dataset["sceneRenderer"] = "3d";
    this.renderer.domElement.setAttribute("aria-label", "3D game canvas");
  }

  resize(width: number, height: number) {
    this.renderer.setSize(width, height);
    this.camera.left = 0;
    this.camera.right = width;
    this.camera.top = 0;
    this.camera.bottom = -height;
    this.camera.updateProjectionMatrix();
  }

  /** Lay the stage as the view has it: tilted, the floor turns and squashes down the screen, and height goes up it. */
  private setStage() {
    const { x, y, tilt } = this.state.camera;
    const { cos, sin } = floorTurn(this.state.camera);
    const squash = squashOf(tilt);
    // prettier-ignore
    this.stage.matrix.set(
      cos, sin, 0, x,
      -squash * sin, squash * cos, riseOf(tilt), -y,
      0, 0, 1, 0,
      0, 0, 0, 1,
    );
    this.stage.matrixWorldNeedsUpdate = true;
  }

  /** Holds off redrawing pictures until the zoom has stayed put for a moment. */
  private watchZoom() {
    const { zoom } = this.state.camera;
    if (zoom === this.zoom) return;
    const first = this.zoom === null;
    this.zoom = zoom;
    if (first) return;
    if (this.settling !== null) clearTimeout(this.settling);
    this.settling = setTimeout(() => {
      this.settling = null;
      this.state.invalidate();
    }, PICTURE.settleMs);
  }

  destroy() {
    if (this.settling !== null) clearTimeout(this.settling);
    for (const layer of this.layers) disposeSurface(layer);
    for (const token of this.tokens.values()) disposeToken(token);
    disposeSurface(this.lit);
    this.lamps.dispose();
    this.shadow.geometry.dispose();
    this.shadow.material.dispose();
    this.light.shadow.map?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private token(
    app: Application,
    element: TokenElement,
    pass: { view: View; order: number },
  ): boolean {
    const { view, order } = pass;
    const s = this.state;
    let token = this.tokens.get(element.id);
    if (!token) {
      token = {
        ...surface(),
        side: new Mesh(
          new CylinderGeometry(LOOK.radius, LOOK.radius, 1, LOOK.segments, 1, true),
          new MeshStandardMaterial({ depthTest: false, depthWrite: false, transparent: true }),
        ),
        key: "",
        source: null,
        figure: null,
        resolution: 0,
      };
      token.side.rotation.x = Math.PI / 2;
      // Its colours are multiplied by their alpha, so scaling it with mipmaps doesn't darken its rim.
      token.texture.premultiplyAlpha = true;
      token.texture.generateMipmaps = true;
      token.texture.minFilter = LinearMipmapLinearFilter;
      token.mesh.material.blending = CustomBlending;
      token.mesh.material.blendSrc = OneFactor;
      token.mesh.material.blendDst = OneMinusSrcAlphaFactor;
      token.mesh.material.alphaTest = 0.02;
      token.mesh.material.shadowSide = DoubleSide;
      this.tokens.set(element.id, token);
      this.stage.add(token.mesh, token.side);
    }
    // Extract local bounds: translation belongs to the 3D mesh, not its texture.
    const box = pictureFrame(view.root.getLocalBounds());
    const transform = s.place(element);
    const { zoom } = s.camera;
    const { lift, tilt, alpha, dx, dy, ...pose } = view.motion ?? AT_REST;
    const high = s.elevations.heightOf(element);
    // Nearer the eye, so bigger.
    const scale = pose.scale * (1 + leanOf(high, s.elevations.slope));
    const cell = cellOf(s);
    // A disc turns on the spot to stay upright on screen; a plain picture lies on the floor and turns with it.
    const plain = isPlainToken(element);
    const picture = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const offset = plain ? picture : unturned(picture, floorTurn(s.camera));
    const middle = {
      x: view.root.x + dx * cell + offset.x,
      y: view.root.y + dy * cell + offset.y,
    };
    const cx = middle.x * zoom;
    const cy = -middle.y * zoom;
    const shown = toScreen(s.camera, middle);
    const key = tokenTextureKey(view, transform);
    const resolution = Math.min(PICTURE.maxResolution, zoom * devicePixelRatio);
    // However it's turned.
    const reach = Math.hypot(box.width, box.height) * zoom;
    const onScreen =
      Math.abs(shown.x - s.size.width / 2) < (s.size.width + reach) / 2 &&
      Math.abs(shown.y - s.size.height / 2) < (s.size.height + reach) / 2;
    const changed = token.source !== view.root || token.key !== key;
    const blurred = this.settling === null && onScreen && token.resolution !== resolution;
    // The frame's budget runs from its first redraw, so each frame gets at least one done.
    if (blurred) this.redrawUntil ??= performance.now() + PICTURE.budgetMs;
    const redraw = changed || (blurred && performance.now() < (this.redrawUntil ?? Infinity));
    if (redraw) {
      const source = app.renderer.extract.canvas({
        target: view.root,
        frame: box,
        resolution,
      });
      if (!(source instanceof HTMLCanvasElement))
        throw new Error("The token texture is not a browser canvas.");
      paint(token, source);
      token.key = key;
      token.source = view.root;
      token.resolution = resolution;
    }
    // Only what stands on the ground has an overhead shadow, so it's drawn by a step's lift alone.
    token.mesh.castShadow = !s.elevations.aloft(element);
    const height = lift * cell * zoom;
    const thickness = Math.min(box.width, box.height) * zoom * LOOK.thickness;
    token.mesh.position.set(cx, cy, height + thickness);
    token.mesh.scale.set(box.width * zoom * scale, box.height * zoom * scale, 1);
    token.mesh.rotation.z = (plain ? 0 : turnAngle(s.camera)) - tilt;
    token.mesh.material.opacity = alpha;
    // Its colours are already multiplied by their alpha, so a fade has to dim them as well.
    token.mesh.material.color.setRGB(alpha, alpha, alpha, SRGBColorSpace);
    token.mesh.renderOrder = order;
    token.mesh.visible = true;
    token.side.visible = !plain;
    token.side.position.set(cx, cy, height + thickness / 2);
    token.side.scale.set(box.width * zoom * scale, thickness, box.height * zoom * scale);
    token.side.material.color.set(element.colour);
    token.side.material.opacity = view.root.groupAlpha * alpha;
    token.side.renderOrder = order;
    token.figure = {
      x: transform.x + dx * cell,
      y: transform.y + dy * cell,
      size: Math.min(transform.w, transform.h) * pose.scale,
      base: high + lift * cell,
      plane: high,
      alpha: alpha * view.root.groupAlpha,
      picture: token,
    };
    return blurred && !redraw;
  }

  /** Draw on demand; returns whether pictures left to redraw need another frame. */
  render(
    app: Application,
    world: Container,
    drawing: {
      views: ReadonlyMap<string, View>;
      lighting: LightingLayer;
      flatChanged: boolean;
    },
  ): boolean {
    const { width, height } = this.state.size;
    if (width <= 0 || height <= 0) return false;
    this.watchZoom();
    this.redrawUntil = null;
    this.setStage();
    const passes = drawPasses(app, world, {
      ...drawing,
      over: (id) => {
        const element = this.state.byId.get(id);
        return element ? this.state.elevations.over(element) : 0;
      },
    });
    for (const layer of this.layers) layer.mesh.visible = false;
    for (const token of this.tokens.values()) {
      token.mesh.visible = false;
      token.side.visible = false;
      token.figure = null;
    }
    const lampOrders: LampOrders = { dark: null, wash: null };
    const view = [width, height, app.renderer.resolution].join(":");
    const drawn: { layer: FlatSurface; roots: Container[] }[] = [];
    let layerIndex = 0;
    let moving = false;
    let firstToken = -1;
    const seen = new Set<string>();
    for (const [index, pass] of passes.entries()) {
      const order = index * 2 + 2;
      if ("lamps" in pass) lampOrders[pass.lamps] = order;
      else if ("roots" in pass) {
        let layer = this.layers[layerIndex];
        const fresh = !layer;
        if (!layer) {
          layer = { ...surface(), looks: null, view: "" };
          this.layers.push(layer);
          this.scene.add(layer.mesh);
        }
        layerIndex++;
        // Hovering tokens alone leave the flat drawings as they were.
        if (drawing.flatChanged || fresh) {
          // Moving a token leaves the map under it, mostly the slowest to draw, as it was.
          if (layer.view !== view || !sameLooks(layer.looks, looksOf(pass.roots)))
            raster(app, pass.roots, layer);
          layer.view = view;
          drawn.push({ layer, roots: pass.roots });
        }
        layer.mesh.position.set(width / 2, -height / 2, 0);
        layer.mesh.scale.set(width, height, 1);
        layer.mesh.renderOrder = order;
        layer.mesh.visible = true;
      } else {
        seen.add(pass.id);
        const element = this.state.byId.get(pass.id);
        if (element?.type !== "token") continue;
        try {
          moving = this.token(app, element, { view: pass.view, order }) || moving;
          if (firstToken < 0) firstToken = order;
        } catch (error) {
          if (!this.failed.has(pass.id)) {
            console.error(`Cannot draw token "${element.name || element.id}" in 3D:`, error);
            this.failed.add(pass.id);
          }
          const token = this.tokens.get(pass.id);
          if (token) {
            token.mesh.visible = false;
            token.side.visible = false;
            token.figure = null;
          }
        }
      }
    }
    for (const [id, token] of this.tokens) {
      if (seen.has(id)) continue;
      disposeToken(token);
      this.tokens.delete(id);
      this.failed.delete(id);
    }
    while (this.layers.length > layerIndex) disposeSurface(this.layers.pop()!);
    const top = Math.max(0, ...[...this.tokens.values()].map((t) => t.mesh.position.z));
    const span = Math.max(width, height, top) + LOOK.cameraMargin;
    this.camera.position.set(0, 0, span * 2);
    this.camera.near = 0.1;
    this.camera.far = span * LOOK.cameraDepth;
    this.camera.updateProjectionMatrix();
    // Over the middle of the view, on the stage.
    const { camera } = this.state;
    const middle = toWorld(camera, { x: width / 2, y: height / 2 });
    const across = middle.x * camera.zoom;
    const up = -middle.y * camera.zoom;
    // From the top left of the screen, however the floor's turned.
    const back = -span * LOOK.lightSlope;
    const from = unturned({ x: back, y: back }, floorTurn(camera));
    this.light.position.set(across + from.x, up - from.y, span);
    this.light.target.position.set(across, up, 0);
    this.stage.updateMatrixWorld(true);
    const shadowCamera = this.light.shadow.camera;
    shadowCamera.left = -span;
    shadowCamera.bottom = -span;
    shadowCamera.right = span;
    shadowCamera.top = span;
    shadowCamera.near = 0.1;
    shadowCamera.far = span * LOOK.cameraDepth;
    shadowCamera.updateProjectionMatrix();
    this.shadow.position.set(width / 2, -height / 2, 0);
    this.shadow.scale.set(width, height, 1);
    this.shadow.visible = firstToken >= 0;
    this.shadow.renderOrder = firstToken - 1;
    const { lighting } = drawing;
    const lit = lampOrders.dark !== null && lighting.lit.bounds.isValid;
    if (lit && drawing.flatChanged) raster(app, [lighting.lit], this.lit);
    const { elevations, heightsPainted } = this.state;
    // Drawing one picture hides the others' drawings for a moment, which counts as a change, so look once all are done.
    for (const { layer, roots } of drawn) layer.looks = looksOf(roots);
    this.lamps.draw(this.renderer, this.camera, {
      ground: {
        maps: elevations.grounds,
        unseen: this.state.unseenGround,
        tallest: elevations.tallest,
        slope: elevations.slope,
        rise: elevations.rise,
        lift: elevations.lift,
        middle: elevations.middle(),
        painted: heightsPainted,
      },
      size: this.state.size,
      camera: this.state.camera,
      cell: cellOf(this.state),
      lamps: lighting.lamps,
      // In the order they're drawn, so the one on top is the one that's lit.
      figures: [...this.tokens.values()]
        .toSorted((a, b) => a.mesh.renderOrder - b.mesh.renderOrder)
        .flatMap((token) => token.figure ?? []),
      dark: lighting.dark,
      lit: lit ? this.lit.texture : null,
      orders: lampOrders,
    });
    const shadowKey = [
      width,
      height,
      camera.x,
      camera.y,
      camera.tilt,
      turnAngle(camera),
      ...[...this.tokens.values()].flatMap((t) =>
        t.mesh.visible
          ? [
              [
                t.mesh.position.toArray(),
                t.mesh.scale.toArray(),
                t.mesh.rotation.z,
                t.mesh.castShadow,
                t.texture.version,
              ].join(":"),
            ]
          : [],
      ),
    ].join("|");
    this.renderer.shadowMap.needsUpdate = shadowKey !== this.shadowKey;
    this.shadowKey = shadowKey;
    this.renderer.render(this.scene, this.camera);
    return moving;
  }
}

function disposeToken(token: TokenSurface) {
  disposeSurface(token);
  token.side.removeFromParent();
  token.side.geometry.dispose();
  token.side.material.dispose();
}
