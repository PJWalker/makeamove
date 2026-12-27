import { Application, Container, CullerPlugin, extensions } from "pixi.js";
import type { LinkRef as LinkReference } from "../features/notes/links";
import type { HeightField } from "../media/heights";
import type { PeerBlobs } from "../media/images";
import type { TokenStat } from "../systems/types";
import type { Camera } from "./camera";
import { UNTURNED } from "./floor";
import { DEFAULT_GRID } from "./grid";
import type { Grid, Point } from "./grid";
import type { PresenceMark } from "./presence";
import type { TokenMarks } from "./tokenMarks";
import { LAYERS } from "./types";
import type { Layer, PinElement, SceneElement, TextLook, TokenElement, Transform } from "./types";
import { pinLook } from "./pins";
import type { PinLook, PinSight } from "./pins";
import Clearing from "./render/clearing";
import ConditionLayer from "./render/conditions";
import { DraftLayer } from "./render/draft";
import type { Draft } from "./render/draft";
import { mapText } from "./render/elementViews";
import { loadSdfFonts } from "./render/sdfFont";
import { measureSdfText } from "./render/sdfText";
import { CANVAS_FONTS } from "./render/style";
import ElementLayer from "./render/elements";
import type { HelpersShown } from "./render/elements";
import GridLayer from "./render/grid";
import { Spectacle } from "./render/spectacle";
import { stack } from "./fog";
import type { Stratum } from "./fog";
import { FogOfWarLayer } from "./render/fogOfWar";
import type { FogOfWar } from "./render/fogOfWar";
import { LightingLayer } from "./render/lighting";
import type { Lighting } from "./render/lighting";
import { Elevations } from "./render/elevations";
import { Motions } from "./render/motions";
import { OverlayLayer } from "./render/overlay";
import type { OverlayState } from "./render/overlay";
import PresenceLayer from "./render/presence";
import type { RenderPart, RenderState } from "./render/state";
import Stems from "./render/stems";
import UnseenGround from "./render/unseenGround";
import { layOnFloor } from "./render/view";
import { releaseTextures } from "./render/textures";
import TokenLabelLayer from "./render/tokenLabels";
import { isDowned } from "./downed";
import ThreeScene from "./render/threeScene";

/** What a pin leads to, as this device has it. */
export interface PinTarget {
  label: string;
  gmOnly: boolean;
}

/** How long between frames when tokens are only hovering in place, in ms. */
const HOVER_FRAME_MS = 33;
/** How long between frames when conditions are showing on tokens, in ms. */
const LASTING_FRAME_MS = 50;

// Skip drawing elements that are off screen.
extensions.add(CullerPlugin);

const CLEAN: Record<RenderPart, boolean> = {
  elements: false,
  previews: false,
  camera: false,
  grid: false,
  overlay: false,
  presence: false,
  lighting: false,
};

/**
 * Draws a 3D scene from above, straight down or tilted, using retained Pixi drawings as textures.
 * It renders on demand rather than every frame:
 * anything that changes the picture calls invalidate(), and the next
 * animation frame redraws once. Each layer of the picture is drawn by its
 * own module in render/; this class holds the state they draw from and
 * decides which of them to redraw.
 */
export default class SceneRenderer implements RenderState {
  readonly app = new Application();

  /** `peers` supplies the images this device lacks. */
  constructor(readonly peers: PeerBlobs | null = null) {}

  // A render group, so panning and zooming is one GPU transform.
  readonly world = new Container({ isRenderGroup: true });
  readonly layers = Object.fromEntries(LAYERS.map((l) => [l, new Container()])) as Record<
    Layer,
    Container
  >;
  readonly motions: Motions = new Motions(this);
  readonly elevations: Elevations = new Elevations(this);
  readonly unseenGround: UnseenGround = new UnseenGround();
  /** Plays what happens on the scene: actions, items changing hands, conditions. */
  readonly spectacle: Spectacle = new Spectacle(this);
  private readonly gridLayer = new GridLayer();
  private readonly elementLayer = new ElementLayer(this, this.layers);
  private readonly lightingLayer = new LightingLayer(this);
  private readonly fogLayer = new FogOfWarLayer(this);
  private readonly stems = new Stems(this);
  private readonly sightClearing = new Clearing(this.lightingLayer.sightLayer);
  private readonly fogClearing = new Clearing(this.fogLayer.view);
  private readonly draftLayer = new DraftLayer();
  private readonly proposalLayer = new DraftLayer();
  private readonly tokenLabels = new TokenLabelLayer(this);
  private readonly conditions = new ConditionLayer(this);
  private readonly presence = new PresenceLayer(this);
  private readonly overlay = new OverlayLayer(this);

  /** The token under the pointer, whose name always shows. */
  private hoverToken: string | null = null;
  private hoverPointer: Point | null = null;
  private elementList: SceneElement[] = [];
  private elementsById = new Map<string, SceneElement>();
  private frame = 0;
  /** Whether a scene's elements have been drawn, so what changes from here on is news. */
  private settled = false;
  /** Whether the next frame is only for tokens hovering in place or lamps flickering, which leaves the flat drawings alone. */
  private flatsKept = false;
  /** Whether a condition is showing on a token, and so moving. */
  private lasting = false;
  private hoverTimer: ReturnType<typeof globalThis.setTimeout> | undefined;
  /**
   * What needs redrawing. previews: only drag transforms moved, not the
   * elements themselves. presence: only cursors, pings, trails and rulers.
   */
  private dirty: Record<RenderPart, boolean> = {
    ...CLEAN,
    camera: true,
    grid: true,
    overlay: true,
    presence: true,
    lighting: true,
  };
  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;
  private stopFetcherWatch: (() => void) | null = null;
  private three: ThreeScene | null = null;

  camera: Camera = { x: 0, y: 0, zoom: 1, tilt: 0, turn: UNTURNED };
  grid: Grid = DEFAULT_GRID;
  /** Live transforms while dragging; committed to the CRDT on release. */
  readonly previews = new Map<string, Transform>();
  /** Elements to hide for now, such as text while it's edited. */
  readonly hidden = new Set<string>();
  overlayState: OverlayState = {
    selected: [],
    handles: false,
    group: null,
    marquee: null,
    rangeFrom: null,
  };
  draft: Draft | null = null;
  /** What's proposed for adding, shown until it's added or dropped, whatever gestures come and go: walls found on a map. */
  proposal: Draft | null = null;
  /** Whether maps' heights show, tinted: while the GM works on them. */
  heightsShown = false;
  /** Show the GM's walls and lights (only the GM sees them). */
  showHelpers = false;
  /** Which of the GM's helpers show with the tool in use. */
  helpersShown: HelpersShown = {
    kinds: new Set(),
    walls: { selecting: false, picksWalls: false, building: false },
  };
  /** The scene's lighting: off, or how dark it is where no light reaches (0 to 1). */
  lighting: Lighting = { enabled: false, darkness: 0 };
  /**
   * The tokens whose sight this device sees by (a player's own characters),
   * or null to see everything (the GM, or a player with no tokens here).
   */
  viewers: string[] | null = null;
  /** Parts of the canvas covered by UI (toolbar, scene bar, sidebar), in screen px. */
  insets: () => { left: number; right: number; top: number } = () => ({
    left: 0,
    right: 0,
    top: 0,
  });
  onCameraChange: ((cam: Camera) => void) | null = null;
  /** Told when the graphics card drops the canvas, as after sleep or a driver reset: this renderer can't draw any more. */
  private onLost: (() => void) | null = null;
  /** Told, each frame, of the pins hidden from this viewer (out of sight, or leading somewhere they can't see). */
  onPinsHidden: ((ids: ReadonlySet<string>) => void) | null = null;
  /** What a pin leads to, on this device: its title and whether it's a GM page, or null if it isn't here. */
  private pinTarget: ((link: LinkReference) => PinTarget | null) | null = null;

  async init(host: HTMLElement, onLost: (() => void) | null = null) {
    this.onLost = onLost;
    await loadSdfFonts(CANVAS_FONTS);
    await this.app.init({
      width: host.clientWidth,
      height: host.clientHeight,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: devicePixelRatio,
      autoStart: false,
      preference: "webgpu",
      // By default the culler tests last frame's transforms, so a just-drawn
      // stroke (or anything just moved) can be culled at a stale position,
      // and with on-demand rendering it would stay hidden until the next
      // redraw. Fresh transforms cost little at our element counts.
      culler: { updateTransform: true },
    });
    if (this.destroyed) return;
    this.app.ticker.stop();
    // The controller handles input from DOM events. Left attached, Pixi's
    // event system hit-tests the stage on every pointer move and keeps
    // Ticker.system running a frame loop even when nothing is drawn.
    this.app.renderer.events.setTargetElement(null as unknown as HTMLElement);
    this.app.stage.eventMode = "none";
    this.three = new ThreeScene(this);
    this.three.resize(host.clientWidth, host.clientHeight);
    host.append(this.three.renderer.domElement);
    this.watchLoss(this.three.renderer.domElement);
    const lighting = this.lightingLayer;
    const strata: Record<Stratum, Container> = {
      ...this.layers,
      grid: this.gridLayer.view,
      tint: lighting.tintLayer,
      light: lighting.lightLayer,
      effects: this.spectacle.view,
      sight: this.sightClearing.view,
      fog: this.fogClearing.view,
    };
    // In the order fog.ts proves leaves only the layer above the fog showing over it.
    this.world.addChild(...stack().map((s) => strata[s]));
    this.app.stage.addChild(
      this.world,
      // Only tokens this device is shown have one, so nothing has to cover it.
      this.stems.view,
      this.tokenLabels.bars,
      this.tokenLabels.barText,
      this.tokenLabels.names,
      this.overlay.view,
      this.presence.view,
      this.presence.labels,
      this.conditions.view,
      this.conditions.texts,
    );
    this.resizeObserver = new ResizeObserver(() => {
      this.app.renderer.resize(host.clientWidth, host.clientHeight);
      this.three?.resize(host.clientWidth, host.clientHeight);
      this.invalidate("grid", "overlay");
    });
    this.resizeObserver.observe(host);
    // Images missing before peers connected get another go once they can be fetched.
    this.spectacle.shown = this.shown;
    this.spectacle.clear = (p) => !this.unseen(p);
    this.conditions.onEnd = (id, colour, offset) => {
      this.spectacle.pop(id, colour, offset);
    };
    this.elementLayer.faint = (token) => this.spectacle.looksOf(token).has("invisible");
    this.stopFetcherWatch =
      this.peers?.onAvailable(() => {
        this.elementLayer.rebuildAll();
        this.invalidate("elements");
      }) ?? null;
    this.invalidate("camera");
  }

  /** Say so, once, when either renderer loses the graphics card. */
  private watchLoss(canvas: HTMLCanvasElement) {
    for (const c of [canvas, this.app.canvas]) c.addEventListener("webglcontextlost", this.lost);
    const { renderer } = this.app;
    if ("gpu" in renderer) void renderer.gpu.device.lost.then(this.lost);
  }

  private readonly lost = () => {
    if (this.destroyed) return;
    this.onLost?.();
    this.onLost = null;
  };

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.hoverTimer);
    this.elementLayer.destroy();
    this.resizeObserver?.disconnect();
    this.stopFetcherWatch?.();
    this.three?.destroy();
    this.unseenGround.destroy();
    if (this.app.renderer) {
      this.app.destroy({ removeView: true, releaseGlobalResources: true }, { children: true });
      releaseTextures();
    }
  }

  get size() {
    return { width: this.app.screen.width, height: this.app.screen.height };
  }

  /** The scene's elements, bottom to top. */
  get elements(): readonly SceneElement[] {
    return this.elementList;
  }

  get byId(): ReadonlyMap<string, SceneElement> {
    return this.elementsById;
  }

  place(element: SceneElement): Transform {
    return this.previews.get(element.id) ?? this.motions.place(element);
  }

  invalidate(...what: RenderPart[]) {
    for (const w of what) this.dirty[w] = true;
    this.flatsKept = false;
    this.requestFrame();
  }

  private requestFrame() {
    if (!this.frame && !this.destroyed)
      this.frame = requestAnimationFrame(() => {
        this.render();
      });
  }

  /**
   * The elements to draw, bottom to top. `fade` names those just shown to
   * this player, to fade in, and those just hidden, to fade out.
   */
  setElements(
    elements: SceneElement[],
    fade?: { revealed: ReadonlySet<string>; concealed: ReadonlySet<string> },
  ) {
    if (this.settled)
      this.motions.follow(this.elementsById, elements, {
        dragged: this.previews,
        revealed: fade?.revealed ?? new Set(),
      });
    this.settled = true;
    this.elementLayer.fadeNext(fade?.revealed ?? new Set(), fade?.concealed ?? new Set());
    this.elementList = elements;
    this.elementsById = new Map(elements.map((e) => [e.id, e]));
    this.invalidate("elements", "overlay");
  }

  /** Take the scene away, so the next one's elements are simply there, rather than arriving. */
  leaveScene() {
    this.motions.clear();
    this.spectacle.clearAll();
    this.setElements([]);
    this.motions.clear();
    this.settled = false;
  }

  setCamera(cam: Camera) {
    this.camera = cam;
    this.invalidate("camera");
    this.onCameraChange?.(cam);
  }

  /** Other members' cursors, pings and rulers, plus this device's own ping and ruler. */
  setPresence(marks: PresenceMark[]) {
    this.presence.setMarks(marks);
    this.invalidate("presence");
  }

  heightsOf(mapId: string): HeightField | null {
    return this.elementLayer.heightsOf(mapId);
  }

  /** How many times heights being painted have changed. */
  heightsPainted = 0;

  /** Show a map with heights being painted; null for its own. */
  showHeights(mapId: string, field: HeightField | null) {
    this.elementLayer.paintHeights(mapId, field);
    this.heightsPainted++;
    this.invalidate("elements");
  }

  setGrid(grid: Grid) {
    this.grid = grid;
    this.gridLayer.reset();
    this.invalidate("grid");
  }

  private render() {
    this.frame = 0;
    if (this.destroyed || !this.app.renderer) return;
    const d = this.dirty;
    if (d.elements) this.elementLayer.sync();
    else if (d.previews) this.elementLayer.syncPreviews();
    const flatChanged = !this.flatsKept;
    this.flatsKept = true;
    const motion = this.motions.settle(performance.now());
    this.elementLayer.syncMotions(motion.moving);
    if (motion.active) d.overlay = true;
    if (motion.lighting) d.lighting = true;
    const moving = this.elementLayer.play();
    if (d.camera) {
      layOnFloor(this.world, this.camera);
      d.grid = d.overlay = true;
    }
    const rising = this.elevations.settle(performance.now());
    if (rising) Object.assign(d, { lighting: true, overlay: true });
    if (flatChanged) this.elementLayer.syncElevations();
    if (d.elements || d.previews) d.overlay = true;
    if (d.grid) this.gridLayer.draw(this);
    if (d.elements || d.previews || d.camera || d.lighting) {
      this.lightingLayer.draw(this.lighting, this.viewers, this.fogLayer.fog.mode !== "none");
      this.fogLayer.draw(this.lightingLayer.sight, this.lightingLayer.box);
    }
    if (flatChanged) this.findUnseenGround();
    this.elementLayer.track(this.app.renderer.resolution);
    if (flatChanged) this.layCovers();
    this.elementLayer.syncHidden(
      this.showHelpers,
      this.helpersShown,
      (token) => !this.tokenShown(token),
    );
    this.syncPins();
    const effects = flatChanged && this.spectacle.draw(performance.now());
    if (effects) this.lasting = effects.lasting;
    if (d.overlay) {
      const unseen = (element: SceneElement) => this.unseenMoving(element);
      this.draftLayer.draw(this.draft, this.layers, this.camera.zoom);
      this.proposalLayer.draw(this.proposal, this.layers, this.camera.zoom);
      this.overlay.draw(this.overlayState);
      this.tokenLabels.draw(this.hoverToken, this.hoverPointer, unseen);
      this.conditions.draw(this.tokenLabels.bars, this.hoverPointer, unseen);
    }
    // Targets ride on tokens, so presence redraws with anything else.
    const animating = this.presence.draw(
      this.draft,
      this.overlayState.rangeFrom,
      this.overlayState.selected,
    );
    const flickering = this.lightingLayer.flicker();
    this.dirty = { ...CLEAN };
    const redrawing = this.three!.render(this.app, this.world, {
      views: this.elementLayer.tokenViews(),
      lighting: this.lightingLayer,
      flatChanged,
    });
    if (animating) this.invalidate("presence");
    if (this.conditions.animating) this.invalidate("overlay");
    if (this.tokenLabels.animating) this.invalidate("overlay");
    if (moving) this.invalidate();
    if (redrawing) this.invalidate();
    if (rising) this.invalidate("lighting", "overlay");
    if (motion.active)
      this.invalidate("overlay", ...(motion.lighting ? ["lighting" as const] : []));
    if (effects && effects.playing) this.invalidate("presence");
    if (flickering) this.requestFrame();
    this.keepHovering();
  }

  private readonly shown = (token: TokenElement) => this.tokenShown(token);

  /** Picture the raised ground that's hidden from this device, to look past it. */
  private findUnseenGround() {
    const { grounds, slope, lift } = this.elevations;
    const flat = slope === 0 && lift === 0;
    this.unseenGround.draw(this.app, flat ? [] : grounds, this.solidCover());
  }

  /** What hides places from this device altogether: the fog, or without any, being out of sight; null for the GM. */
  private solidCover(): Container | null {
    if (this.fogLayer.fog.mode !== "none")
      return this.fogLayer.seeAll ? null : this.fogLayer.painted;
    return this.lightingLayer.sight ? this.lightingLayer.outOfSight : null;
  }

  concealed(p: Point): boolean {
    const { sight } = this.lightingLayer;
    return this.fogLayer.conceals(p, this.lightingLayer.inSight(p), sight !== null);
  }

  /** Lay solid dark, sight and fog over raised ground, clear of the tokens shown over it, and draw what those stand over. */
  private layCovers() {
    const { resolution } = this.app.renderer;
    const { darkCover, sightCover } = this.lightingLayer;
    for (const cover of [darkCover, sightCover, this.fogLayer.laid]) cover.follow(this, resolution);
    this.sightClearing.draw(this, this.shown);
    this.fogClearing.draw(this, this.shown);
    this.stems.draw(this.shown);
    this.unseenGround.sweep();
  }

  /** Keep drawing tokens that hover or bob, and conditions that show on a token, for as long as any do. */
  private keepHovering() {
    // A full frame is on its way, or this one's wait isn't over: lamps flicker quicker.
    if (this.frame && !this.flatsKept) return;
    if (this.hoverTimer !== undefined) return;
    const hovering = this.motions.restless((id) => this.elementLayer.shows(id));
    if (!hovering && !this.lasting) return;
    this.hoverTimer = globalThis.setTimeout(
      () => {
        this.hoverTimer = undefined;
        if (this.lasting) this.invalidate("presence");
        else this.requestFrame();
      },
      this.lasting ? LASTING_FRAME_MS : HOVER_FRAME_MS,
    );
  }

  /** The size text takes when drawn on the map, in world px. */
  /** The size text on the map is drawn at, unscaled. */
  measureText(look: TextLook): { w: number; h: number } {
    const m = measureSdfText(look.text, mapText(look, look.colour));
    return { w: Math.ceil(m.w), h: Math.ceil(m.h) };
  }

  // Elements

  /** What marks each token: a pip per condition, and a ring on the one whose turn it is. */
  setTokenMarks(marksFor: (tokenId: string, characterId?: string) => TokenMarks) {
    this.conditions.marksFor = marksFor;
    this.spectacle.setMarks(marksFor);
    this.invalidate("overlay");
  }

  setTokenStats(statsFor: (characterId: string) => TokenStat[]) {
    this.tokenLabels.statsFor = statsFor;
    this.elementLayer.downed = (token) =>
      !!token.characterId && isDowned(statsFor(token.characterId));
    this.invalidate("overlay");
  }

  setDropHighlight(tokenId: string | null) {
    this.elementLayer.setDropHighlight(tokenId);
  }

  flashToken(tokenId: string) {
    this.elementLayer.flashToken(tokenId);
  }

  // Light and sight

  /** Set the scene's lighting, who sees, and whether the GM's walls and lights show. */
  setLighting(lighting: Lighting, viewers: string[] | null, showHelpers: boolean) {
    this.lighting = lighting;
    this.viewers = viewers;
    this.showHelpers = showHelpers;
    this.invalidate("lighting", "overlay");
  }

  /** Set the scene's fog of war, and whether this device sees under it (the GM's). */
  setFog(fog: FogOfWar, seeAll: boolean) {
    this.motions.explore(new Set(fog.explored.keys()));
    this.fogLayer.fog = fog;
    this.fogLayer.seeAll = seeAll;
    this.invalidate("lighting", "overlay");
  }

  /**
   * Whether a token shows to this device, where it is now: one it sees
   * through always does, any other only if it isn't out of sight or under fog.
   */
  tokenShown(token: TokenElement): boolean {
    const own = this.viewers?.includes(token.id) ?? false;
    return this.places(token).every((t) =>
      this.fogLayer.showsToken(t, {
        own,
        inSight: this.lightingLayer.inSight(t),
        vision: this.lightingLayer.sight !== null,
      }),
    );
  }

  /**
   * Where an element must be in the open to be shown: where it's shown now
   * and, on a move, where it's really gone, so a move into or out of hiding
   * never gives away the other end.
   */
  private places(element: SceneElement): Transform[] {
    const t = this.place(element);
    return this.previews.has(element.id) || t === element ? [t] : [t, element];
  }

  private unseenMoving(element: SceneElement): boolean {
    return this.places(element).some((t) => this.unseen(t));
  }

  /** Whether a token there is hidden from this device: out of its viewers' sight, or under fog. */
  private unseen(t: Point): boolean {
    const { sight } = this.lightingLayer;
    return !this.fogLayer.clear(t, this.lightingLayer.inSight(t), sight !== null);
  }

  /** Where pins find what they lead to, as it changes. */
  setPinTargets(target: (link: LinkReference) => PinTarget | null) {
    this.pinTarget = target;
    this.invalidate("elements");
  }

  /** What decides how a pin looks to this device (pins.ts): the GM (who sees the helpers), or a player and their tokens' sight. */
  pinSight(pin: PinElement): PinSight {
    const target = this.targetOf(pin);
    return {
      gm: this.showHelpers,
      found: target !== null,
      gmOnly: target?.gmOnly === true,
      inSight: !this.unseen(this.previews.get(pin.id) ?? pin),
    };
  }

  /** How a pin looks to this device. */
  pinLookOf(pin: PinElement): PinLook {
    return pinLook(this.pinSight(pin));
  }

  /** Show each pin as it looks to this device, and say which are hidden from it. */
  private syncPins() {
    const hidden = this.elementLayer.syncPins(
      (pin) => this.pinLookOf(pin),
      (pin) => this.targetOf(pin)?.label ?? "Missing",
    );
    if (hidden.size > 0) this.onPinsHidden?.(hidden);
  }

  private targetOf(pin: PinElement): PinTarget | null {
    return this.pinTarget?.(pin.link) ?? null;
  }

  setHoverToken(id: string | null, pointer: Point | null = null) {
    if (
      id === this.hoverToken &&
      pointer?.x === this.hoverPointer?.x &&
      pointer?.y === this.hoverPointer?.y
    )
      return;
    this.hoverToken = id;
    this.hoverPointer = pointer;
    this.invalidate("overlay");
  }
}
