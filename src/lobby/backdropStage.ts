/* eslint-disable @typescript-eslint/no-magic-numbers, max-lines-per-function, no-console */
import { Camera3D, linearRgbToSrgb, View3D } from "@pixi/3d";
import type { Matrix4 } from "@pixi/3d";
import { AlphaFilter, Application, Container } from "pixi.js";
import { reducedMotion } from "../ui/transition";
import backdropGrade from "./backdropGrade";
import { buildScene, chosenKind, chosenSeed, SCENE_KINDS } from "./backdropScene";
import { between, drifted, partyFocus } from "./framing";
import type { Shot } from "./framing";
import type { BackdropScene, SceneKind } from "./backdropScene";
import { CROSSFADE_SECONDS } from "./diorama/diorama";
import { linear } from "./diorama/kit";
import type { Vec3 } from "./diorama/kit";
import { playback, playbackMode } from "./playback";
import type { Playback, PlaybackEvent } from "./playback";
import { nextKind, SCENE_SECONDS } from "./slideshow";

/*
 * Puts the lobby's backdrop scenes (backdropScene.ts) on a canvas with
 * PixiJS 3D on WebGPU (WebGL where WebGPU is missing), and keeps them alive:
 * torches flicker, trees sway, the wisp flies off to scout, and the viewer's
 * eye follows the mouse a little. When moving from one scene to the next,
 * both views share the same smoothly gliding camera while the incoming scene
 * crossfades cleanly over the outgoing one.
 */

const DARK = "#04050a";
/** Peak linear luminance the painterly shoulder rolls towards: SDR white, or extended HDR headroom. */
const SDR_PEAK = 0.96;
const HDR_PEAK = 3.2;
const CLIP = { near: 0.4, far: 180 };
/** The aspect ratio the scene is composed for, and how much of its width a narrower screen may crop. */
const ASPECT = 1.6;
const CROP = 0.72;
/** How far the eye moves with the mouse, in metres. */
const SWAY = { x: 0.5, y: 0.22 };
/** How quickly the eye catches up with the mouse: the share of the way it closes in a second is 1 - e^-rate. */
const SWAY_RATE = 1.54;
/** The eye is still once it's this close to where the mouse puts it. */
const SETTLED = 0.002;
/** Milliseconds between frames while nothing but the scene itself moves, and how early a frame may come. */
const FRAME = 1000 / 30;
const SLACK = 2;
/** Adaptive resolution governor thresholds to hold >= 30fps on high-DPI displays and during crossfades. */
const GOVERNOR = { renderMs: 22, frameMs: 40, recoverMs: 12, step: 0.12, down: 10, up: 45 };
const minRatio = () => (devicePixelRatio > 1 ? 1 : 0.75);

const smootherstep = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * c * (c * (c * 6 - 15) + 10);
};

/**
 * A camera that frames the view so the party stays at the bottom: the bottom
 * edge stays put, and a narrow screen sees more of the sky above rather than
 * losing the party off the sides.
 */
class FramedCamera extends Camera3D {
  /** How far below the middle the bottom edge is, as the tangent of the angle down to it. */
  below = Math.tan(Math.PI / 8);

  override computeProjection(aspect: number, out: Matrix4) {
    const { below } = this;
    const half = Math.max(below, (below * ASPECT * CROP) / aspect);
    this.fov = (2 * Math.atan(half) * 180) / Math.PI;
    super.computeProjection(aspect, out);
    // Shift the frame up, so its bottom edge is `below` down whatever its height.
    const { elements } = out;
    elements[9] = -(elements[11] ?? -1) * ((half - below) / half);
    return out;
  }
}

export interface BackdropPlayback {
  pause: () => void;
  play: () => void;
  /** Moves on to the next scene. */
  next: () => void;
  dispose: () => void;
}

export interface BackdropEvents {
  onPauseChange?: (paused: boolean) => void;
  /** A new scene has started to show. */
  onSceneChange?: (kind: SceneKind) => void;
}

const noop = () => undefined;

/** Software WebGL (no GPU, as in headless test browsers) draws the scene at ~1 fps and starves the page. */
function softwareRendered(): boolean {
  const probe = document.createElement("canvas");
  const gl = probe.getContext("webgl2") ?? probe.getContext("webgl");
  if (!gl) return true;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return /swiftshader|llvmpipe|softpipe/i.test(name);
}

/** One of two compositing slots, each holding a View3D and its own camera kept in sync. */
interface Slot {
  layer: Container;
  filter: AlphaFilter;
  camera: FramedCamera;
  view: View3D;
  grade: ReturnType<typeof backdropGrade>;
}

/** A scene on show inside one of the two slots. */
interface Showing {
  scene: BackdropScene;
  slot: Slot;
  opened: number;
}

/** Lets the browser paint before a scene is laid out, which takes a moment. */
const breather = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 0));
  });

/** Shows the backdrop's scenes on `canvas` until the returned playback is disposed. */
export function stageBackdrop(
  canvas: HTMLCanvasElement,
  { onPauseChange = noop, onSceneChange = noop }: BackdropEvents = {},
): BackdropPlayback {
  if (softwareRendered()) {
    console.warn("The lobby's backdrop is left dark: it needs a GPU.");
    return { pause: noop, play: noop, next: noop, dispose: noop };
  }
  const app = new Application();
  const darkLinear = linear(DARK);

  const makeSlot = (): Slot => {
    const camera = new FramedCamera({ near: CLIP.near, far: CLIP.far });
    const grade = backdropGrade();
    grade.painterly.setDark(darkLinear);
    const view = new View3D({
      camera,
      autoResize: true,
      shadowQuality: "high",
      toneMapping: "none",
      background: DARK,
      passes: grade.passes,
    });
    const layer = new Container();
    layer.visible = false;
    layer.addChild(view);
    app.stage.addChild(layer);
    return { layer, filter: new AlphaFilter({ alpha: 1 }), camera, view, grade };
  };
  const slots: [Slot, Slot] = [makeSlot(), makeSlot()];

  /** The scene on show, and the one before it while crossfading out. */
  let current: Showing | undefined;
  let leaving: Showing | undefined;
  /** The next scene, built and ready, or on its way. */
  let upcoming: Promise<BackdropScene | undefined> | undefined;
  let switching = false;
  /** Seconds the current scene has been animated for. */
  let shownFor = 0;
  const only = chosenKind();
  let kind = only ?? Math.floor(Math.random() * SCENE_KINDS.length);

  let disposed = false;
  let state: Playback = {
    paused: false,
    hidden: document.hidden,
    reducedMotion: reducedMotion.matches,
  };
  const pointer = { x: 0, y: 0 };
  const sway = { x: 0, y: 0 };
  let lastSeconds = 0;
  let [renderScale, avgDrawMs, avgFrameMs, slowStreak, fastStreak] = [1, 10, FRAME, 0, 0];
  const effectiveRatio = () => Math.max(minRatio(), devicePixelRatio * renderScale);

  const settling = () => Math.abs(pointer.x - sway.x) + Math.abs(pointer.y - sway.y) > SETTLED;
  const showings = () => [leaving, current].filter((showing) => showing !== undefined);

  /** Shared camera pose: drifting through the current scene, or gliding smoothly from the last scene's shot. */
  const shotAt = (seconds: number): Shot => {
    const own = ({ scene, opened }: Showing) =>
      drifted(scene.shot, state.reducedMotion ? 0 : Math.max(0, seconds - opened));
    if (!current) throw new Error("There's no scene on show to frame.");
    if (!leaving) return own(current);
    return between(own(leaving), own(current), (seconds - current.opened) / CROSSFADE_SECONDS);
  };

  const clearLeaving = () => {
    if (!leaving) return;
    leaving.scene.diorama.dispose();
    leaving.slot.layer.visible = false;
    leaving.slot.layer.filters = null;
    leaving = undefined;
  };

  /** Draws the active scene(s) at a moment; `moving` lets the eye move towards the mouse. */
  const draw = (seconds: number, moving: boolean): number => {
    if (!current) return 0;
    if (moving) {
      const closing = 1 - Math.exp(-Math.min(0.1, Math.max(0, seconds - lastSeconds)) * SWAY_RATE);
      sway.x += (pointer.x - sway.x) * closing;
      sway.y += (pointer.y - sway.y) * closing;
    }
    lastSeconds = seconds;
    const { eye, target: looking, fov } = shotAt(seconds);
    const eyeAt: Vec3 = [eye[0] + sway.x * SWAY.x, eye[1] + sway.y * SWAY.y, eye[2]];
    const below = Math.tan((fov / 2) * (Math.PI / 180));

    if (leaving) {
      const progress = (seconds - current.opened) / CROSSFADE_SECONDS;
      if (progress >= 1) {
        clearLeaving();
        current.slot.layer.filters = null;
      } else {
        current.slot.filter.alpha = smootherstep(progress);
        current.slot.layer.filters = [current.slot.filter];
      }
    }

    for (const showing of showings()) {
      const { camera } = showing.slot;
      camera.position.set(eyeAt[0], eyeAt[1], eyeAt[2]);
      camera.lookAt({ x: looking[0], y: looking[1], z: looking[2] });
      camera.below = below;
      showing.scene.diorama.pose(seconds);
      const focus = partyFocus(eyeAt, showing.scene.diorama.party);
      showing.slot.grade.dof.setFocus(focus);
      showing.slot.grade.painterly.setFocus(focus);
    }
    const drawStart = performance.now();
    app.render();
    return performance.now() - drawStart;
  };

  const applySize = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height || !current) return;
    const ratio = effectiveRatio();
    app.renderer.resize(width, height, ratio);
    for (const slot of slots) {
      slot.grade.painterly.setPixelRatio(ratio);
      slot.grade.dof.setPixelRatio(ratio);
    }
  };

  /** Keeps frame pacing at or above 30fps by trimming internal resolution only when the GPU falls behind. */
  const adaptResolution = (drawMs: number, sinceLast: number) => {
    if (sinceLast <= 0 || sinceLast > 250) return;
    avgDrawMs = avgDrawMs * 0.85 + drawMs * 0.15;
    avgFrameMs = avgFrameMs * 0.85 + sinceLast * 0.15;
    const minScale = minRatio() / devicePixelRatio;
    if (avgDrawMs > GOVERNOR.renderMs || avgFrameMs > GOVERNOR.frameMs) {
      slowStreak++;
      fastStreak = 0;
      if (slowStreak >= GOVERNOR.down && renderScale > minScale + 0.01) {
        renderScale = Math.max(minScale, renderScale - GOVERNOR.step);
        slowStreak = 0;
        applySize();
      }
    } else if (renderScale < 1 && avgDrawMs < GOVERNOR.recoverMs && avgFrameMs < FRAME + 4) {
      fastStreak++;
      slowStreak = 0;
      if (fastStreak >= GOVERNOR.up) {
        renderScale = Math.min(1, renderScale + GOVERNOR.step * 0.5);
        fastStreak = 0;
        applySize();
      }
    } else {
      slowStreak = 0;
      fastStreak = 0;
    }
  };

  let animation = 0;
  let lastDraw = 0;
  const stopLoop = () => {
    cancelAnimationFrame(animation);
    animation = 0;
  };

  const dispatch = (event: PlaybackEvent) => {
    const before = state;
    state = playback(state, event);
    if (state.paused !== before.paused) onPauseChange(state.paused);
    show();
  };

  const tick = (now: number) => {
    animation = requestAnimationFrame(tick);
    const moving = settling();
    if (!moving && now - lastDraw < FRAME - SLACK) return;
    const sinceLast = lastDraw ? now - lastDraw : 0;
    lastDraw = now;
    shownFor += Math.min(0.1, sinceLast / 1000);
    if (shownFor >= SCENE_SECONDS) next();
    adaptResolution(draw(now / 1000, true), sinceLast);
  };

  /** Brings the canvas in line with the playback: animating, a still picture, or nothing. */
  function show() {
    if (!current) return;
    const mode = playbackMode(state);
    if (mode === "animate") {
      if (!animation) {
        lastDraw = 0;
        animation = requestAnimationFrame(tick);
      }
      return;
    }
    stopLoop();
    if (mode === "still") draw(state.reducedMotion ? 0 : lastSeconds, false);
  }

  const resize = () => {
    applySize();
    if (playbackMode(state) === "animate") draw(performance.now() / 1000, false);
    else show();
  };
  const resizing = new ResizeObserver(resize);

  /** Lays out a scene of the kind at `index`, and readies its shaders; nothing if that fails. */
  async function prepare(index: number): Promise<BackdropScene | undefined> {
    const sceneKind = SCENE_KINDS[index] ?? "forest";
    try {
      await breather();
      if (disposed) return undefined;
      const scene = buildScene(sceneKind, chosenSeed());
      if (!disposed) return scene;
      scene.diorama.dispose();
    } catch (error) {
      console.warn(`The lobby's ${sceneKind} backdrop couldn't be built.`, error);
    }
    return undefined;
  }

  let preparing: ReturnType<typeof setTimeout> | undefined;
  /** Starts building the scene after the one on show. */
  const prepareNext = () => {
    if (only === undefined && SCENE_KINDS.length > 1) {
      kind = nextKind(
        kind,
        SCENE_KINDS.length,
        Math.floor(Math.random() * (SCENE_KINDS.length - 1)),
      );
    }
    upcoming = prepare(kind);
  };

  /** Puts a scene on show: crossfaded over the last while animating, or straight away in a still picture. */
  function bringOn(scene: BackdropScene) {
    const seconds = performance.now() / 1000;
    const animate = playbackMode(state) === "animate";
    clearLeaving();
    if (current && animate) {
      leaving = current;
      leaving.slot.layer.filters = null;
    } else if (current) {
      current.scene.diorama.dispose();
      current.slot.layer.visible = false;
      current.slot.layer.filters = null;
    }
    const slot = leaving?.slot === slots[0] ? slots[1] : slots[0];
    slot.view.root.addChild(scene.diorama.root);
    slot.view.background = linearRgbToSrgb([...scene.diorama.backdrop]);
    slot.layer.visible = true;
    app.stage.addChild(slot.layer);
    if (leaving) {
      slot.filter.alpha = 0;
      slot.layer.filters = [slot.filter];
    } else {
      slot.layer.filters = null;
    }
    current = { scene, slot, opened: seconds };
    shownFor = 0;
    onSceneChange(scene.kind);
    applySize();
    if (!animate) {
      lastSeconds = seconds;
      show();
    }
    // Building a scene holds up the page, so the next waits until this crossfade finishes.
    upcoming = undefined;
    clearTimeout(preparing);
    preparing = setTimeout(prepareNext, animate ? CROSSFADE_SECONDS * 1000 : 0);
  }

  /** Moves on to the next scene as soon as it's ready. */
  function next() {
    if (switching) return;
    if (!upcoming) {
      clearTimeout(preparing);
      prepareNext();
    }
    if (!upcoming) return;
    switching = true;
    void upcoming.then((scene) => {
      switching = false;
      if (disposed) scene?.diorama.dispose();
      else if (scene) bringOn(scene);
      else prepareNext();
    });
  }

  const hdrMedia = globalThis.matchMedia("(dynamic-range: high)");
  let hdrCanvas = false;
  const syncHdr = () => {
    const peak = hdrCanvas && hdrMedia.matches ? HDR_PEAK : SDR_PEAK;
    for (const slot of slots) slot.grade.painterly.setPeak(peak);
  };

  const load = async () => {
    const building = prepare(kind);
    try {
      await app.init({
        canvas,
        preference: "webgpu",
        antialias: true,
        autoStart: false,
        sharedTicker: false,
        resolution: effectiveRatio(),
        width: canvas.clientWidth || 1,
        height: canvas.clientHeight || 1,
        background: DARK,
        ...(hdrMedia.matches ? { format: "rgba16float" } : {}),
      });
    } catch (error) {
      console.warn("The lobby's backdrop needs WebGPU or WebGL, so it's left dark.", error);
      void building.then((scene) => scene?.diorama.dispose());
      return;
    }
    hdrCanvas = app.renderer.view.texture.source.format === "rgba16float";
    syncHdr();
    const first = await building;
    if (!first || disposed) return;
    resizing.observe(canvas);
    bringOn(first);
    lastSeconds = performance.now() / 1000;
    show();
  };
  void load();

  const move = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || state.reducedMotion) return;
    pointer.x = Math.max(-1, Math.min(1, (event.clientX / innerWidth) * 2 - 1));
    pointer.y = Math.max(-1, Math.min(1, 1 - (event.clientY / innerHeight) * 2));
  };
  const reset = () => {
    pointer.x = 0;
    pointer.y = 0;
  };
  const leave = (event: MouseEvent) => {
    if (!event.relatedTarget) reset();
  };
  const motion = () => {
    if (reducedMotion.matches) {
      reset();
      sway.x = 0;
      sway.y = 0;
    }
    dispatch({ type: "motion", reduced: reducedMotion.matches });
  };
  const visibility = () => {
    dispatch({ type: "visibility", hidden: document.hidden });
  };
  globalThis.addEventListener("pointermove", move, { passive: true });
  document.addEventListener("mouseout", leave);
  globalThis.addEventListener("blur", reset);
  reducedMotion.addEventListener("change", motion);
  hdrMedia.addEventListener("change", syncHdr);
  document.addEventListener("visibilitychange", visibility);

  return {
    pause: () => {
      dispatch({ type: "pause" });
    },
    play: () => {
      dispatch({ type: "play" });
    },
    next,
    dispose() {
      disposed = true;
      clearTimeout(preparing);
      stopLoop();
      resizing.disconnect();
      globalThis.removeEventListener("pointermove", move);
      document.removeEventListener("mouseout", leave);
      globalThis.removeEventListener("blur", reset);
      reducedMotion.removeEventListener("change", motion);
      hdrMedia.removeEventListener("change", syncHdr);
      document.removeEventListener("visibilitychange", visibility);
      for (const { scene } of showings()) scene.diorama.dispose();
      void upcoming?.then((scene) => scene?.diorama.dispose());
      app.destroy({ removeView: false }, { children: true });
    },
  };
}
