/* eslint-disable @typescript-eslint/no-magic-numbers, max-lines-per-function, no-console */
import { Camera3D, linearRgbToSrgb, View3D } from "@pixi/3d";
import type { Matrix4 } from "@pixi/3d";
import { Application } from "pixi.js";
import { reducedMotion } from "../ui/transition";
import backdropGrade from "./backdropGrade";
import { buildScene, freshSeed, SCENE_KINDS } from "./backdropScene";
import { between, drifted } from "./framing";
import type { Shot } from "./framing";
import type { BackdropScene, SceneKind } from "./backdropScene";
import { CLOSE_SECONDS, OPEN_SECONDS } from "./diorama/diorama";
import { blend, linear } from "./diorama/kit";
import { playback, playbackMode } from "./playback";
import type { Playback, PlaybackEvent } from "./playback";
import { nextKind, OVERLAP, SCENE_SECONDS } from "./slideshow";

/*
 * Puts the lobby's backdrop scenes (backdropScene.ts) on a canvas with
 * PixiJS 3D on WebGPU (WebGL where WebGPU is missing), and keeps them
 * alive: each opens like a page of a pop-up book, its torches flicker, its
 * trees sway, the wisp flies off to scout and back, and the viewer's eye
 * follows the mouse a little, so the layers of the diorama shift against
 * each other. Every so often, or when the viewer asks, the scene folds away
 * and the next opens in its place (slideshow.ts). The finished picture is
 * graded (backdropGrade.ts). It's drawn 30 times a second, or every frame
 * while the eye is moving, at the screen's full resolution. Paused, or with
 * reduced motion, it's a still picture
 * (playback.ts), and moves on only when asked.
 */

/** Seconds the sky behind takes to ease most of the way from one scene's to the next. */
const SKY_FADE = 1.6;
const DARK = "#04050a";
const CLIP = { near: 0.4, far: 90 };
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

/** A scene on show: when it started opening, and, once the next is coming, when it started closing. */
interface Showing {
  scene: BackdropScene;
  opened: number;
  closing?: number;
}

/** In development, `?backdrop=<kind>` shows only that kind of scene. */
function chosenKind(): number | undefined {
  if (!import.meta.env.DEV) return undefined;
  const asked = new URLSearchParams(location.search).get("backdrop");
  const kind = SCENE_KINDS.find((each) => each === asked);
  return kind === undefined ? undefined : SCENE_KINDS.indexOf(kind);
}

/** In development, `?seed=<seed>` lays every scene out from that seed, to see one again. */
function chosenSeed() {
  if (!import.meta.env.DEV) return freshSeed();
  return new URLSearchParams(location.search).get("seed") ?? freshSeed();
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
  const camera = new FramedCamera({ near: CLIP.near, far: CLIP.far });
  const grade = backdropGrade();
  grade.painterly.setDark(linear(DARK));
  const view = new View3D({
    camera,
    autoResize: true,
    shadowQuality: "high",
    toneMapping: "none",
    background: DARK,
    passes: grade.passes,
  });
  app.stage.addChild(view);

  /** The scene on show, and the one before it while it closes. */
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
  let clear = linear(DARK);
  let skyAt = -Infinity;

  const settling = () => Math.abs(pointer.x - sway.x) + Math.abs(pointer.y - sway.y) > SETTLED;
  const showings = () => [leaving, current].filter((showing) => showing !== undefined);

  /** Where the eye is at a moment: drifting through the current scene's shot, or moving to it from the last one's. */
  const shotAt = (seconds: number): Shot => {
    const own = ({ scene, opened }: Showing) =>
      drifted(scene.shot, state.reducedMotion ? 0 : Math.max(0, seconds - opened));
    if (!current) throw new Error("There's no scene on show to frame.");
    if (!leaving) return own(current);
    return between(
      own(leaving),
      own(current),
      (seconds - current.opened + OVERLAP) / (OVERLAP + 2.4),
    );
  };

  /** Draws the scenes on show at a moment; `moving` lets the eye move towards the mouse. */
  const draw = (seconds: number, moving: boolean) => {
    if (!current) return;
    if (moving) {
      const closing = 1 - Math.exp(-Math.min(0.1, Math.max(0, seconds - lastSeconds)) * SWAY_RATE);
      sway.x += (pointer.x - sway.x) * closing;
      sway.y += (pointer.y - sway.y) * closing;
    }
    lastSeconds = seconds;
    const { eye, target: looking, fov } = shotAt(seconds);
    camera.position.set(eye[0] + sway.x * SWAY.x, eye[1] + sway.y * SWAY.y, eye[2]);
    camera.lookAt({ x: looking[0], y: looking[1], z: looking[2] });
    camera.below = Math.tan((fov / 2) * (Math.PI / 180));
    if (leaving?.closing !== undefined && seconds - leaving.closing > CLOSE_SECONDS) {
      leaving.scene.diorama.dispose();
      leaving = undefined;
    }
    const still = state.reducedMotion;
    for (const { scene, opened, closing } of showings()) {
      scene.diorama.pose(
        seconds,
        still ? Infinity : seconds - opened,
        closing === undefined ? undefined : seconds - closing,
      );
    }
    // The sky behind eases from the last scene's to this one's, or is simply there in a still picture.
    const easing = playbackMode(state) === "animate" ? Math.max(0, seconds - skyAt) : Infinity;
    skyAt = seconds;
    const to = current.scene.diorama.backdrop;
    const share = 1 - Math.exp(-easing / SKY_FADE);
    clear = blend(clear, to, share);
    view.background = linearRgbToSrgb([...clear]);
    app.render();
  };

  const applySize = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height || !current) return;
    app.renderer.resolution = devicePixelRatio;
    app.renderer.resize(width, height);
    grade.painterly.setPixelRatio(devicePixelRatio);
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
    draw(now / 1000, true);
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
    // Resizing clears the canvas, so draw straight away rather than waiting for the next frame.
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

  /** Puts a scene on show: opened over the last while animating, or straight away in a still picture. */
  function bringOn(scene: BackdropScene) {
    const seconds = performance.now() / 1000;
    const animate = playbackMode(state) === "animate";
    leaving?.scene.diorama.dispose();
    leaving = undefined;
    if (current && animate) leaving = { ...current, closing: seconds };
    else current?.scene.diorama.dispose();
    // A still picture shows it already open.
    current = {
      scene,
      opened: animate ? seconds + (leaving ? OVERLAP : 0) : seconds - OPEN_SECONDS,
    };
    view.root.addChild(scene.diorama.root);
    shownFor = 0;
    onSceneChange(scene.kind);
    applySize();
    if (!animate) {
      lastSeconds = seconds;
      show();
    }
    // Building a scene holds up the page, so the next waits until this one has opened.
    upcoming = undefined;
    clearTimeout(preparing);
    preparing = setTimeout(prepareNext, animate ? OPEN_SECONDS * 1000 : 0);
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

  const load = async () => {
    // Lay the first scene out while the renderer starts.
    const building = prepare(kind);
    try {
      await app.init({
        canvas,
        preference: "webgpu",
        powerPreference: "low-power",
        antialias: true,
        autoStart: false,
        sharedTicker: false,
        resolution: devicePixelRatio,
        width: canvas.clientWidth || 1,
        height: canvas.clientHeight || 1,
        background: DARK,
      });
    } catch (error) {
      console.warn("The lobby's backdrop needs WebGPU or WebGL, so it's left dark.", error);
      void building.then((scene) => scene?.diorama.dispose());
      return;
    }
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
      document.removeEventListener("visibilitychange", visibility);
      for (const { scene } of showings()) scene.diorama.dispose();
      void upcoming?.then((scene) => scene?.diorama.dispose());
      app.destroy({ removeView: false }, { children: true });
    },
  };
}
