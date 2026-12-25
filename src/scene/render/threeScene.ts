import {
  AmbientLight,
  CustomBlending,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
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
import { easeOut } from "../ease";
import { isPlainToken } from "../types";
import type { TokenElement, Transform } from "../types";
import { reducedMotion } from "../../ui/transition";
import { AT_REST } from "../tokenMotion";
import LampLights from "./lamps/lampLights";
import type { LampOrders } from "./lamps/lampLights";
import type { Figure } from "./lamps/figures";
import type { LightingLayer } from "./lighting";
import { cellOf } from "./motions";
import ResizableTexture from "./resizableTexture";
import type { RenderState } from "./state";
import type { View } from "./view";

interface Surface {
  canvas: HTMLCanvasElement;
  texture: ResizableTexture;
  mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
}

interface TokenSurface extends Surface {
  side: Mesh<CylinderGeometry, MeshStandardMaterial>;
  height: number;
  from: number;
  target: number;
  start: number;
  key: string;
  source: Container | null;
  /** As lamps meet it, where it's drawn now. */
  figure: Figure | null;
  /** What its picture was drawn at, in px per map unit. */
  resolution: number;
}

/** Something drawn in the stack: a token, the lamps (their colours, or the darkness they light), or flat drawings. */
type Pass = { id: string; view: View } | { lamps: "dark" | "wash" } | { roots: Container[] };

const RISE_MS = 200;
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

function surface(): Surface {
  const canvas = document.createElement("canvas");
  const texture = new ResizableTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.generateMipmaps = false;
  const mesh = new Mesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  return { canvas, texture, mesh };
}

function paint(s: Surface, source: HTMLCanvasElement) {
  if (s.canvas.width !== source.width || s.canvas.height !== source.height) {
    s.canvas.width = source.width;
    s.canvas.height = source.height;
  }
  const context = s.canvas.getContext("2d");
  if (!context) throw new Error("The 3D scene's texture canvas is unavailable.");
  context.clearRect(0, 0, s.canvas.width, s.canvas.height);
  context.drawImage(source, 0, 0);
  s.texture.needsUpdate = true;
}

/**
 * The part of the map a token's picture covers. Pixi cuts a picture's size down
 * to whole units, which would shave its right and bottom edges, so this rounds
 * out instead, with a unit's room for the edges to fade in.
 */
function pictureFrame(bounds: Bounds): Rectangle {
  return bounds.rectangle.clone().ceil().pad(1);
}

function disposeSurface(s: Surface) {
  s.mesh.removeFromParent();
  s.mesh.geometry.dispose();
  s.mesh.material.dispose();
  s.texture.dispose();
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
 * ones from an overhead light always, and longer ones from each lamp (lamps/).
 * Retained Pixi drawings supply textures, keeping its exact fog/annotation
 * stack and existing hit coordinates. The orthographic camera never tilts:
 * elevation changes height and shadows, not the token's map footprint.
 */
export default class ThreeScene {
  readonly renderer = new WebGLRenderer({ alpha: true, antialias: true });
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera();
  private readonly light = new DirectionalLight(LOOK.white, 2);
  private readonly shadow = new Mesh(
    new PlaneGeometry(1, 1),
    new ShadowMaterial({ opacity: 0.3, depthTest: false, depthWrite: false }),
  );
  private readonly layers: Surface[] = [];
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
    this.scene.add(
      this.light,
      this.light.target,
      new AmbientLight(LOOK.white, LOOK.ambient),
      this.shadow,
      this.lamps.wash,
      this.lamps.dark,
    );
    this.renderer.domElement.dataset["sceneRenderer"] = "3d";
    this.renderer.domElement.setAttribute("aria-label", "Top-down 3D game canvas");
  }

  resize(width: number, height: number) {
    this.renderer.setSize(width, height);
    this.camera.left = 0;
    this.camera.right = width;
    this.camera.top = 0;
    this.camera.bottom = -height;
    this.camera.updateProjectionMatrix();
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
    const target = element.elevation ?? 0;
    if (!token) {
      token = {
        ...surface(),
        side: new Mesh(
          new CylinderGeometry(LOOK.radius, LOOK.radius, 1, LOOK.segments, 1, true),
          new MeshStandardMaterial({ depthTest: false, depthWrite: false, transparent: true }),
        ),
        height: target,
        from: target,
        target,
        start: 0,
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
      token.mesh.castShadow = true;
      this.tokens.set(element.id, token);
      this.scene.add(token.mesh, token.side);
    }
    const now = performance.now();
    if (target !== token.target) {
      token.from = token.height;
      token.target = target;
      token.start = now;
    }
    const progress = reducedMotion.matches ? 1 : Math.min(1, (now - token.start) / RISE_MS);
    token.height = token.from + (token.target - token.from) * easeOut(progress);
    // Extract local bounds: translation belongs to the 3D mesh, not its texture.
    const box = pictureFrame(view.root.getLocalBounds());
    const transform = s.place(element);
    const { zoom, x, y } = s.camera;
    const { lift, scale, tilt, alpha, dx, dy } = view.motion ?? AT_REST;
    const cell = cellOf(s);
    const cx = (view.root.x + dx * cell + box.x + box.width / 2) * zoom + x;
    const cy = -((view.root.y + dy * cell + box.y + box.height / 2) * zoom + y);
    const key = tokenTextureKey(view, transform);
    const resolution = Math.min(PICTURE.maxResolution, zoom * devicePixelRatio);
    const onScreen =
      Math.abs(cx - s.size.width / 2) < (s.size.width + box.width * zoom) / 2 &&
      Math.abs(cy + s.size.height / 2) < (s.size.height + box.height * zoom) / 2;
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
    const pxPerUnit = s.grid.size / s.grid.unit;
    const height = (token.height * pxPerUnit + lift * cell) * zoom;
    const thickness = Math.min(box.width, box.height) * zoom * LOOK.thickness;
    token.mesh.position.set(cx, cy, height + thickness);
    token.mesh.scale.set(box.width * zoom * scale, box.height * zoom * scale, 1);
    token.mesh.rotation.z = -tilt;
    token.mesh.material.opacity = alpha;
    // Its colours are already multiplied by their alpha, so a fade has to dim them as well.
    token.mesh.material.color.setRGB(alpha, alpha, alpha, SRGBColorSpace);
    token.mesh.renderOrder = order;
    token.mesh.visible = true;
    token.side.visible = !isPlainToken(element);
    token.side.position.set(cx, cy, height + thickness / 2);
    token.side.scale.set(box.width * zoom * scale, thickness, box.height * zoom * scale);
    token.side.material.color.set(element.colour);
    token.side.material.opacity = view.root.groupAlpha * alpha;
    token.side.renderOrder = order;
    token.figure = {
      x: view.root.x + dx * cell,
      y: view.root.y + dy * cell,
      size: Math.min(transform.w, transform.h) * scale,
      base: height / zoom,
      alpha: alpha * view.root.groupAlpha,
      picture: token,
    };
    return (blurred && !redraw) || (progress < 1 && token.from !== token.target);
  }

  /** Draw on demand; returns whether a height change, or pictures left to redraw, need another frame. */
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
    const passes = drawPasses(app, world, drawing);
    for (const layer of this.layers) layer.mesh.visible = false;
    for (const token of this.tokens.values()) {
      token.mesh.visible = false;
      token.side.visible = false;
      token.figure = null;
    }
    const lampOrders: LampOrders = { dark: null, wash: null };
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
          layer = surface();
          this.layers.push(layer);
          this.scene.add(layer.mesh);
        }
        layerIndex++;
        // Hovering tokens alone leave the flat drawings as they were.
        if (drawing.flatChanged || fresh) raster(app, pass.roots, layer);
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
    this.light.position.set(
      width / 2 - span * LOOK.lightSlope,
      -height / 2 + span * LOOK.lightSlope,
      span,
    );
    this.light.target.position.set(width / 2, -height / 2, 0);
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
    this.lamps.draw(this.renderer, this.camera, {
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
      ...[...this.tokens.values()].flatMap((t) =>
        t.mesh.visible
          ? [
              [
                t.mesh.position.toArray(),
                t.mesh.scale.toArray(),
                t.mesh.rotation.z,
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

/** Contiguous flat drawings stay together; a token, or the lamps, splits the stack. */
function drawPasses(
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

/** Render one slice, restoring every visibility flag even on failure. */
function raster(app: Application, roots: Container[], target: Surface) {
  const included = new Set(roots);
  const ancestors = new Set<Container>();
  for (const root of roots) {
    let { parent } = root;
    while (parent) {
      ancestors.add(parent);
      ({ parent } = parent);
    }
  }
  const saved = new Map<Container, boolean>();
  const isolate = (root: Container) => {
    if (included.has(root)) return;
    for (const child of root.children) {
      saved.set(child, child.visible);
      child.visible &&= included.has(child) || ancestors.has(child);
      if (child.visible) isolate(child);
    }
  };
  try {
    isolate(app.stage);
    app.render();
    paint(target, app.canvas);
  } finally {
    for (const [root, visible] of saved) root.visible = visible;
  }
}
