import { ColorMatrixFilter } from "pixi.js";
import type { Container } from "pixi.js";
import { doorShows } from "../doorRules";
import type { HeightField } from "../../media/heights";
import { downFrame } from "../downed";
import type { DownTurn } from "../downed";
import { kindOf } from "../tools";
import type { SelectKind } from "../tools";
import { wallShows } from "../wallRules";
import type { WallMode } from "../wallRules";
import { LAYERS } from "../types";
import type { Layer, PinElement, SceneElement, TokenElement } from "../types";
import type { PinLook } from "../pins";
import { reducedMotion } from "../../ui/transition";
import { easeOut } from "../ease";
import { buildView, contentKey } from "./elementViews";
import { DESTROY_VIEW } from "./view";
import type { View } from "./view";
import { cellOf } from "./motions";
import type { RenderState } from "./state";

/** How opaque the GM sees what's hidden from players. */
const HIDDEN_ALPHA = 0.45;
/** How solid an invisible token is, to whoever's shown it. */
const FAINT = 0.45;
/** How long, in ms, an element takes to fade as it's hidden or shown. */
const FADE_MS = 200;

/** A view's opacity on its way from one value to another. */
interface Fade {
  from: number;
  to: number;
  start: number;
}

/** How solid a pin is drawn, by how it looks to this viewer. */
const PIN_ALPHA: Record<PinLook, number> = { open: 1, secret: 0.6, broken: 0.35, hidden: 0 };

/** Which of the GM's helpers show: the sorts the tool in use can pick (lamps, areas, effect outlines), and what it does with walls. */
export interface HelpersShown {
  kinds: ReadonlySet<SelectKind>;
  walls: WallMode;
}

/** The scene's elements: a view per element, kept in its layer and in order. */
export default class ElementLayer {
  private readonly views = new Map<string, View>();
  /** Elements given a preview transform at the last sync, to put back once it's gone. */
  private previewed = new Set<string>();
  private order = "";
  private dropHighlightToken: string | null = null;
  private readonly dropFlashFrames = new Map<string, number>();
  private destroyed = false;
  /** Each token falling over, getting up, or lying down. */
  private readonly turns = new Map<string, DownTurn>();
  private readonly greys = new Map<string, ColorMatrixFilter>();
  /** Each view's opacity as it fades, and the opacity it's settled at. */
  private readonly fades = new Map<string, Fade>();
  /** Views of elements just hidden from this player, or tokens taken off the scene, fading out before they go. */
  private readonly leaving = new Map<string, { view: View; layer: Layer; shrinks: boolean }>();
  /** Views moved from their elements' places at the last frame, to put back once they arrive. */
  private travelling: ReadonlySet<string> = new Set();
  /** Elements to fade in or out at the next sync: just shown to this player, or just hidden. */
  private revealed: ReadonlySet<string> = new Set();
  private concealed: ReadonlySet<string> = new Set();
  /** Elements last drawn off their places, for being off the floor. */
  private readonly leaning = new Set<string>();
  /** Heights being painted, by map. */
  private readonly heights = new Map<string, HeightField>();
  /** Elements that couldn't be drawn, by the content that failed, to leave alone until it changes. */
  private readonly undrawable = new Map<string, string>();
  /** Whether a token's character is down. */
  downed: (token: TokenElement) => boolean = () => false;

  constructor(
    private readonly state: RenderState,
    private readonly layers: Record<Layer, Container>,
  ) {}

  destroy() {
    this.destroyed = true;
    for (const frame of this.dropFlashFrames.values()) cancelAnimationFrame(frame);
    this.dropFlashFrames.clear();
    for (const grey of this.greys.values()) grey.destroy();
    this.greys.clear();
  }

  /** Fade in what's just been shown to this player, and out what's just been hidden, at the next sync. */
  fadeNext(revealed: ReadonlySet<string>, concealed: ReadonlySet<string>) {
    this.revealed = revealed;
    this.concealed = concealed;
  }

  /** Rebuild every view on the next sync, such as once missing images can be fetched. */
  rebuildAll() {
    for (const view of this.views.values()) view.key = "";
  }

  /** Whether an element is drawn now. */
  shows(id: string): boolean {
    return this.views.get(id)?.root.visible ?? false;
  }

  /** The retained drawings used as portrait textures by the 3D scene. */
  tokenViews(): ReadonlyMap<string, View> {
    return new Map([...this.views].filter(([id]) => this.state.byId.get(id)?.type === "token"));
  }

  /**
   * Hide what's hidden for now (text being edited), tokens this device can't
   * see (`unseen`: out of sight or under fog), and the GM's helpers from
   * everyone else: lamps, areas, effect and fog outlines show to the GM only
   * while they can be picked (`shown.kinds`), walls as wallRules.ts says.
   */
  syncHidden(showHelpers: boolean, shown: HelpersShown, unseen: (token: TokenElement) => boolean) {
    const s = this.state;
    for (const [id, view] of this.views) {
      const element = s.byId.get(id);
      view.root.visible = !s.hidden.has(id) && !(element?.type === "token" && unseen(element));
      if (view.door && element?.type === "wall")
        view.door.visible = doorShows(showHelpers, true, element.known ?? "unfound");
      if (!view.helper || !element) continue;
      view.helper.visible =
        element.type === "wall"
          ? wallShows({ gm: showHelpers, door: element.door === true, ...shown.walls })
          : showHelpers && shown.kinds.has(kindOf(element));
    }
  }

  /**
   * Show each pin as it looks to this viewer (pins.ts): hidden, faded for the
   * GM's own (leading to a GM page) and fainter still when its target is gone,
   * named for what it leads to. Runs after syncHidden, once sight is known.
   * Returns the pins hidden from this viewer.
   */
  syncPins(lookOf: (pin: PinElement) => PinLook, labelOf: (pin: PinElement) => string) {
    const hidden = new Set<string>();
    for (const [id, view] of this.views) {
      const element = this.state.byId.get(id);
      if (element?.type !== "pin" || !view.pinLabel) continue;
      const look = lookOf(element);
      if (look === "hidden") hidden.add(id);
      view.root.visible &&= look !== "hidden";
      view.root.alpha = PIN_ALPHA[look];
      const label = labelOf(element);
      if (view.pinLabel.text !== label) view.pinLabel.text = label;
    }
    return hidden;
  }

  /** Play out the moving effects; whether they need more frames (not under reduced motion). */
  private animate(): boolean {
    const still = reducedMotion.matches;
    const time = still ? 0 : performance.now() / 1000;
    let animating = false;
    for (const view of this.views.values()) {
      if (!view.animate || !view.root.visible) continue;
      view.animate(time);
      animating = !still;
    }
    return animating;
  }

  /** A map's heights as they're drawn now; null if it has none, or they haven't loaded. */
  heightsOf(id: string): HeightField | null {
    return this.views.get(id)?.relief?.field ?? null;
  }

  /** Put what's off the floor where its height makes it show. */
  syncElevations() {
    const s = this.state;
    for (const [id, view] of this.views) {
      const element = s.byId.get(id);
      if (!element) continue;
      const place = s.place(element);
      const seen = s.elevations.seen(element);
      if (seen === place && !this.leaning.has(id)) continue;
      if (seen === place) this.leaning.delete(id);
      else this.leaning.add(id);
      // The 3D scene sizes a token itself, so its picture needn't be redrawn as it rises.
      view.apply(element.type === "token" ? { ...place, x: seen.x, y: seen.y } : seen);
    }
  }

  /** Show a map with heights being painted; null for its own. */
  paintHeights(id: string, field: HeightField | null) {
    if (field) this.heights.set(id, field);
    else this.heights.delete(id);
    this.views.get(id)?.relief?.paint(field);
  }

  /** Let views that draw by what's on screen (maps) follow the camera. */
  track(resolution: number) {
    const s = this.state;
    for (const view of this.views.values()) view.track?.(s, resolution);
  }

  sync() {
    const s = this.state;
    const seen = new Set<string>();
    for (const element of s.elements) if (this.syncElement(element)) seen.add(element.id);
    this.previewed = new Set(s.previews.keys());
    for (const [id, view] of this.views) {
      if (seen.has(id)) continue;
      this.views.delete(id);
      this.leaning.delete(id);
      // A token taken off the scene in sight shrinks away; what's hidden only fades.
      const shrinks = view.pose !== undefined && view.root.visible && !this.concealed.has(id);
      const layer = (shrinks || this.concealed.has(id)) && this.layerOf(view);
      if (layer) {
        this.leaving.set(id, { view, layer, shrinks });
        this.fadeTo(id, 0);
      } else {
        view.root.destroy(DESTROY_VIEW);
        this.fades.delete(id);
      }
    }
    this.revealed = new Set();
    this.concealed = new Set();
    this.restack();
  }

  /** Bring an element's view up to date; false, once logged, if it can't be drawn, so the rest still are. */
  private syncElement(element: SceneElement): boolean {
    const key = contentKey(element);
    if (this.undrawable.get(element.id) === key) return false;
    try {
      this.draw(element, key);
      this.undrawable.delete(element.id);
      return true;
    } catch (error) {
      console.error(`Can't draw ${element.type} ${element.name ?? ""} (${element.id})`, error);
      this.undrawable.set(element.id, key);
      return false;
    }
  }

  private draw(element: SceneElement, key: string) {
    const s = this.state;
    let view = this.views.get(element.id);
    if (view && view.key !== key) {
      view.root.destroy(DESTROY_VIEW);
      this.views.delete(element.id);
      view = undefined;
    }
    const fresh = !view;
    // Shown again while still fading out: the new view takes over.
    this.leaving.get(element.id)?.view.root.destroy(DESTROY_VIEW);
    this.leaving.delete(element.id);
    if (!view) {
      view = buildView(
        element,
        key,
        () => {
          if (view) view.revision = (view.revision ?? 0) + 1;
          s.invalidate();
        },
        this.dropHighlightToken,
        s.peers,
      );
      this.views.set(element.id, view);
      view.relief?.paint(this.heights.get(element.id) ?? null);
      // A new view isn't in a layer yet, so force a restack.
      this.order = "";
    }
    view.apply(s.place(element));
    if (element.type === "map") view.relief?.set(element);
    this.settle(element.id, element.hidden ? HIDDEN_ALPHA : 1, fresh);
  }

  /** Put the views in their layers in order, only when the order (or a layer) actually changed. */
  private restack() {
    const s = this.state;
    const order = s.elements.map((e) => `${e.layer}:${e.id}`).join(",");
    if (order === this.order) return;
    this.order = order;
    for (const layer of LAYERS) this.layers[layer].removeChildren();
    for (const element of s.elements) {
      const view = this.views.get(element.id);
      if (view) this.layers[element.layer].addChild(view.root);
    }
    // What's fading out stays in its layer until it's gone.
    for (const { view, layer } of this.leaving.values()) this.layers[layer].addChild(view.root);
  }

  /**
   * Fade a view to the opacity it should have: in from nothing if it's new
   * because it's just been shown, at once if it's new for any other reason.
   */
  private settle(id: string, opacity: number, fresh: boolean) {
    if (fresh && this.revealed.has(id)) this.fadeTo(id, opacity, 0);
    else if (fresh) this.fades.set(id, { from: opacity, to: opacity, start: -Infinity });
    else if (this.fades.get(id)?.to !== opacity) this.fadeTo(id, opacity);
  }

  /** Whether a token is see-through (invisible). */
  faint: (token: TokenElement) => boolean = () => false;

  /** Put what's `moving` where it is on its way, pose tokens, and swing doors. */
  syncMotions(moving: ReadonlySet<string>) {
    const s = this.state;
    const now = performance.now();
    for (const id of new Set([...moving, ...this.travelling])) {
      const element = s.byId.get(id);
      if (element) this.views.get(id)?.apply(s.place(element));
    }
    this.travelling = moving;
    const cell = cellOf(s);
    for (const [id, view] of this.views) {
      if (!view.pose && !view.swing) continue;
      const element = s.byId.get(id);
      if (element?.type === "token") {
        const pose = s.motions.pose(element, now);
        view.motion = this.faint(element) ? { ...pose, alpha: pose.alpha * FAINT } : pose;
      } else if (element?.type === "wall") view.swing?.(s.motions.openness(element, now), cell);
    }
  }

  /** Play out falls, fades and moving effects; whether they need more frames. */
  play(): boolean {
    const falling = this.syncDowned();
    const fading = this.syncFades();
    const effects = this.animate();
    return falling || fading || effects;
  }

  /** The layer a view is drawn in, if it's in one. */
  private layerOf(view: View): Layer | undefined {
    return LAYERS.find((layer) => view.root.parent === this.layers[layer]);
  }

  /** Start a view fading from where it is (or `from`) to `to`; at once, under reduced motion. */
  private fadeTo(id: string, to: number, from?: number) {
    const view = this.views.get(id) ?? this.leaving.get(id)?.view;
    const start = reducedMotion.matches ? -Infinity : performance.now();
    this.fades.set(id, { from: from ?? view?.root.alpha ?? to, to, start });
  }

  /** Play out fades, removing what's faded out; whether they need more frames. */
  private syncFades(): boolean {
    const now = performance.now();
    let animating = false;
    for (const [id, fade] of this.fades) {
      const view = this.views.get(id) ?? this.leaving.get(id)?.view;
      if (!view) {
        this.fades.delete(id);
        continue;
      }
      const progress = Math.min(1, (now - fade.start) / FADE_MS);
      view.root.alpha = fade.from + (fade.to - fade.from) * easeOut(progress);
      if (this.leaving.get(id)?.shrinks) view.root.scale.set(1 - easeOut(progress));
      if (progress < 1) {
        animating = true;
        continue;
      }
      if (this.leaving.delete(id)) {
        view.root.destroy(DESTROY_VIEW);
        this.fades.delete(id);
      }
    }
    return animating;
  }

  /** Moves just the elements being dragged, and any just let go. */
  syncPreviews() {
    const s = this.state;
    for (const id of this.previewed) {
      if (s.previews.has(id)) continue;
      const element = s.byId.get(id);
      if (element) this.views.get(id)?.apply(element);
    }
    for (const [id, t] of s.previews) this.views.get(id)?.apply(t);
    this.previewed = new Set(s.previews.keys());
  }

  /**
   * Turn down tokens upside down and grey them, playing out the fall (or
   * getting back up) as it happens. Returns whether it needs more frames.
   */
  private syncDowned(): boolean {
    const s = this.state;
    const now = performance.now();
    const still = reducedMotion.matches;
    let animating = false;
    for (const [id, view] of this.views) {
      const element = s.byId.get(id);
      if (!view.pose || element?.type !== "token") continue;
      const down = this.downed(element);
      let turn = this.turns.get(id);
      if (!turn) {
        // Already down when first drawn: no fall to play.
        turn = { from: down ? 1 : 0, down, start: -Infinity };
        this.turns.set(id, turn);
      } else if (turn.down !== down) {
        const showing = Math.min(1, Math.max(0, downFrame(turn, now - turn.start).turn));
        turn = { from: still ? (down ? 1 : 0) : showing, down, start: still ? -Infinity : now };
        this.turns.set(id, turn);
      }
      const frame = downFrame(turn, now - turn.start);
      if (!frame.done) animating = true;
      view.pose.rotation = Math.PI * frame.turn;
      view.pose.scale.set(frame.scale);
      view.grey = frame.grey;
      this.greyOut(id, view.pose, frame.grey);
    }
    for (const id of this.turns.keys()) {
      if (this.views.has(id)) continue;
      this.turns.delete(id);
      this.greys.get(id)?.destroy();
      this.greys.delete(id);
    }
    return animating;
  }

  /** Take the color out of a token, by `amount` from 0 to 1. */
  private greyOut(id: string, pose: Container, amount: number) {
    if (amount <= 0) {
      if (pose.filters?.length) pose.filters = null;
      return;
    }
    let grey = this.greys.get(id);
    if (!grey) {
      grey = new ColorMatrixFilter();
      grey.desaturate();
      grey.brightness(0.85, true);
      this.greys.set(id, grey);
    }
    grey.alpha = amount;
    if (pose.filters?.[0] !== grey) pose.filters = grey;
  }

  setDropHighlight(tokenId: string | null) {
    if (this.dropHighlightToken === tokenId) return;
    this.dropHighlightToken = tokenId;
    for (const [id, view] of this.views)
      if (view.dropHighlight) view.dropHighlight.visible = id === tokenId;
    this.state.invalidate("overlay");
  }

  flashToken(tokenId: string) {
    const view = this.views.get(tokenId);
    const ring = view?.dropFlash;
    if (!view || !ring) return;
    const oldFrame = this.dropFlashFrames.get(tokenId);
    if (oldFrame) cancelAnimationFrame(oldFrame);
    const start = performance.now();
    ring.visible = true;
    const animate = (now: number) => {
      if (this.destroyed || this.views.get(tokenId) !== view) {
        this.dropFlashFrames.delete(tokenId);
        return;
      }
      const progress = Math.min(1, (now - start) / 360);
      ring.alpha = Math.sin(progress * Math.PI);
      this.state.invalidate("overlay");
      if (progress < 1) this.dropFlashFrames.set(tokenId, requestAnimationFrame(animate));
      else {
        ring.visible = false;
        ring.alpha = 1;
        this.dropFlashFrames.delete(tokenId);
        this.state.invalidate("overlay");
      }
    };
    this.dropFlashFrames.set(tokenId, requestAnimationFrame(animate));
  }
}
