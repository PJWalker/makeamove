/* eslint-disable @typescript-eslint/no-magic-numbers, max-lines-per-function, no-console */
import {
  Color,
  Matrix4,
  PerspectiveCamera,
  RenderPipeline,
  Scene,
  Vector2,
  Vector3,
  WebGPURenderer,
} from "three/webgpu";
import { reducedMotion } from "../ui/transition";
import backdropGrade from "./backdropGrade";
import { freshSeed, SCENE_KINDS } from "./backdropScene";
import type { SceneKind } from "./backdropScene";
import { playback, playbackMode } from "./playback";
import type { Playback, PlaybackEvent } from "./playback";
import { govern, governedScale, governor, retry } from "./resolution";
import type { FrameSample } from "./resolution";
import { VIEWER } from "./sceneRecipe";
import { backdropProbe, benchmark } from "./backdropProbe";
import { sceneView } from "./sceneView";
import backdropUpscale, { STILL_FRAMES } from "./backdropUpscale";
import type { SceneView } from "./sceneView";
import { buildSceneOffThread } from "./sceneWorker";
import { hex } from "./splat";
import { nextKind, OVERLAP, PAINT_IN, paintProgress, SCENE_SECONDS } from "./slideshow";

/*
 * Puts the lobby's backdrop scenes (backdropScene.ts, built off the main
 * thread by scene.worker.ts) on a canvas with three's WebGPU renderer (WebGL
 * where WebGPU is missing), and keeps them alive: each paints itself in
 * stroke by stroke, the torches flicker and smoke, the wisp flies off to
 * scout and back, and the viewer's eye follows the mouse a little, so the
 * scene shifts in depth. Every so often, or when the viewer asks, the next
 * scene is painted in over it (slideshow.ts). The finished picture is graded
 * (backdropGrade.ts). It's drawn 24 times a second, or 60 while the eye is
 * moving, at a resolution chosen from how long frames take (resolution.ts);
 * the strokes are drawn at a quarter of that and built up to it over a few
 * frames (backdropUpscale.ts). Paused, or with reduced motion, it's a still
 * picture (playback.ts), and moves on only when asked.
 */

/** Seconds the sky behind takes to ease most of the way from one scene's to the next. */
const SKY_FADE = 1.4;
const DARK = "#04050a";
const CLIP = { near: 0.1, far: 90 };
/** The aspect ratio the scene is composed for, and how much of its width a narrower screen may crop. */
const ASPECT = 1.6;
const CROP = 0.72;
/** How far the eye moves with the mouse, in metres. */
const SWAY = { x: 0.4, y: 0.2 };
/** How quickly the eye catches up with the mouse: the share of the way it closes in a second is 1 - e^-rate. */
const SWAY_RATE = 1.54;
/** The eye is still once it's this close to where the mouse puts it. */
const SETTLED = 0.002;
/** How far the eye moves before the splats are re-sorted. */
const RESORT = 0.05;
/** Milliseconds between frames while nothing but the cave itself moves, while the eye moves too, and how early a frame may come. */
const FRAME = 1000 / 24;
const MOVING_FRAME = 1000 / 60;
const SLACK = 2;

/**
 * Frames the view so the party stays at the bottom: the bottom edge stays put,
 * and a narrow screen sees more of the dark above rather than losing the party
 * off the sides.
 */
function configureFrame(camera: PerspectiveCamera, aspect: number) {
  const below = Math.tan(((VIEWER.fov / 2) * Math.PI) / 180);
  const half = Math.max(below, (below * ASPECT * CROP) / aspect);
  const { near, far } = CLIP;
  camera.projectionMatrix.makePerspective(
    -half * aspect * near,
    half * aspect * near,
    (2 * half - below) * near,
    -below * near,
    near,
    far,
  );
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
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

/** A scene on show: when it started painting in, and, once the next is coming, when it started unpainting. */
interface Showing {
  view: SceneView;
  painted: number;
  fading?: number;
}

/** Shows the backdrop's scenes on `canvas` until the returned playback is disposed. */
export function stageBackdrop(
  canvas: HTMLCanvasElement,
  { onPauseChange = noop, onSceneChange = noop }: BackdropEvents = {},
): BackdropPlayback {
  if (softwareRendered()) {
    console.warn("The lobby's backdrop is left dark: it needs a GPU.");
    return { pause: noop, play: noop, next: noop, dispose: noop };
  }
  const renderer = new WebGPURenderer({
    canvas,
    powerPreference: "low-power",
    trackTimestamp: true,
  });
  renderer.setClearColor(DARK);
  /** Whether the GPU can time its own work; until then, the gaps between frames are measured. */
  let timed = false;
  let measuring = false;
  /** Frames drawn since the GPU's timings were last read, which a reading adds up. */
  let unmeasured = 0;
  const drawingBuffer = new Vector2();

  const scene = new Scene();
  const camera = new PerspectiveCamera();
  /** The camera's projection, before each frame's shift for the upscaling. */
  const projection = new Matrix4();
  const upscale = backdropUpscale();
  const grade = backdropGrade(upscale.picture);
  const [red, green, blue] = hex(DARK);
  grade.settings.dark.value.set(red ** (1 / 2.2), green ** (1 / 2.2), blue ** (1 / 2.2));
  const pipeline = new RenderPipeline(renderer, grade.output);
  // The splats are drawn in sRGB already, and the grade works on them as they are.
  pipeline.outputColorTransform = false;

  /** The scene on show, and the one before it while it unpaints. */
  let current: Showing | undefined;
  let leaving: Showing | undefined;
  /** The next scene, built and ready, or on its way. */
  let upcoming: Promise<SceneView | undefined> | undefined;
  let switching = false;
  /** Seconds the current scene has been animated for. */
  let shownFor = 0;
  const probe = backdropProbe();
  let kind = (SCENE_KINDS as readonly string[]).indexOf(probe?.kind ?? "");
  if (kind < 0) kind = Math.floor(Math.random() * SCENE_KINDS.length);

  let disposed = false;
  const alive = () => !disposed;
  let state: Playback = {
    paused: false,
    hidden: document.hidden,
    reducedMotion: reducedMotion.matches,
  };
  let resolution = governor();
  const eye = new Vector3(...VIEWER.eye);
  const target = new Vector3(...VIEWER.target);
  const sortedFrom = new Vector3(Infinity, 0, 0);
  const pointer = { x: 0, y: 0 };
  const sway = { x: 0, y: 0 };
  let lastSeconds = 0;
  const [clear, clearTo] = [new Color(), new Color()];
  let skyAt = -Infinity;

  const settling = () => Math.abs(pointer.x - sway.x) + Math.abs(pointer.y - sway.y) > SETTLED;
  const showings = () => [leaving, current].filter((showing) => showing !== undefined);

  /**
   * Draws the scenes on show at a moment; `moving` lets the eye move towards
   * the mouse. The upscaled picture builds up at most `weight` frames of history.
   */
  const draw = (when: number, moving: boolean, weight?: number) => {
    if (!current) return;
    const seconds = probe?.at ?? when;
    const started = performance.now();
    if (moving) {
      const closing = 1 - Math.exp(-Math.min(0.1, Math.max(0, seconds - lastSeconds)) * SWAY_RATE);
      sway.x += (pointer.x - sway.x) * closing;
      sway.y += (pointer.y - sway.y) * closing;
    }
    lastSeconds = seconds;
    camera.position.set(eye.x + sway.x * SWAY.x, eye.y + sway.y * SWAY.y, eye.z);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    camera.projectionMatrix.copy(projection);
    upscale.shift(camera.projectionMatrix);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const resort = camera.position.distanceTo(sortedFrom) > RESORT;
    if (resort) sortedFrom.copy(camera.position);
    if (leaving?.fading !== undefined && paintProgress(Infinity, seconds - leaving.fading) <= 0) {
      leaving.view.dispose();
      leaving = undefined;
    }
    for (const showing of showings()) {
      const { view, fading } = showing;
      // A held moment is timed from when the scene first showed.
      const painted = probe?.at === undefined ? showing.painted : 0;
      const { cloud } = view;
      cloud.uniforms.drawProgress.value = state.reducedMotion
        ? 1
        : paintProgress(seconds - painted, fading === undefined ? undefined : seconds - fading);
      cloud.frame(camera);
      if (resort) cloud.sortFor(camera.matrixWorldInverse, camera.projectionMatrix);
      view.at(seconds, seconds - painted);
    }
    // The sky behind eases from the last scene's to this one's, or is simply there in a still picture.
    const easing = playbackMode(state) === "animate" ? Math.max(0, seconds - skyAt) : Infinity;
    skyAt = seconds;
    clear.lerp(clearTo.setRGB(...current.view.sky), 1 - Math.exp(-easing / SKY_FADE));
    renderer.setClearColor(clear);
    renderer.setRenderTarget(upscale.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    upscale.resolve(renderer, weight);
    pipeline.render();
    unmeasured++;
    void grade.adapt(renderer, seconds);
    if (timed && !measuring) void measureGpu(seconds);
    probe?.frames.push({
      cpu: performance.now() - started,
      scale: renderer.getPixelRatio(),
      width: canvas.width,
      height: canvas.height,
    });
  };

  const fitView = (view: SceneView) => {
    view.cloud.uniforms.viewport.value.set(upscale.target.width, upscale.target.height);
  };

  const applyResolution = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height || !current) return;
    renderer.setPixelRatio(probe?.scale ?? governedScale(resolution, devicePixelRatio));
    renderer.setSize(width, height, false);
    renderer.getDrawingBufferSize(drawingBuffer);
    upscale.setSize(drawingBuffer.x, drawingBuffer.y);
    for (const { view } of showings()) fitView(view);
    grade.settings.pixelRatio.value = renderer.getPixelRatio();
    configureFrame(camera, width / height);
    projection.copy(camera.projectionMatrix);
    // The view's edges have moved, so what's left out of it must be worked out again.
    sortedFrom.set(Infinity, 0, 0);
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

  /** Takes in how long a frame took, and adjusts the resolution or gives up. */
  function judge(seconds: number, sample: FrameSample) {
    if (probe?.scale !== undefined) return;
    const before = resolution;
    resolution = govern(resolution, sample, devicePixelRatio);
    if (resolution.gaveUp && !before.gaveUp) {
      console.warn("The lobby's backdrop can't keep up on this device, so it's paused.");
      dispatch({ type: "pause" });
    } else if (resolution.rung !== before.rung) {
      applyResolution();
      if (playbackMode(state) === "animate") draw(seconds, false);
      else show();
    }
  }

  /** Times the frame just drawn on the GPU, once it's finished. */
  async function measureGpu(seconds: number) {
    measuring = true;
    const frames = unmeasured;
    unmeasured = 0;
    const total = await renderer.resolveTimestampsAsync("render");
    measuring = false;
    const milliseconds = typeof total === "number" && frames > 0 ? total / frames : 0;
    if (!disposed && milliseconds > 0) {
      const frame = probe?.frames.at(-1);
      if (frame) frame.gpu = milliseconds;
      judge(seconds, { milliseconds, measure: "gpu" });
    }
  }

  const tick = (now: number) => {
    // eslint-disable-next-line react-doctor/three-prefer-set-animation-loop -- frames are paced here: 24 a second, 60 while the eye moves
    animation = requestAnimationFrame(tick);
    const moving = settling();
    if (now - lastDraw < (moving ? MOVING_FRAME : FRAME) - SLACK) return;
    const sinceLast = lastDraw ? now - lastDraw : 0;
    lastDraw = now;
    shownFor += Math.min(0.1, sinceLast / 1000);
    if (shownFor >= SCENE_SECONDS) next();
    draw(now / 1000, true);
    if (sinceLast && !timed) judge(now / 1000, { milliseconds: sinceLast, measure: "interval" });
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
    if (mode === "still") settle(state.reducedMotion ? 0 : lastSeconds);
  }

  /** Draws a still picture, built up from enough frames to be as sharp as a moving one. */
  function settle(seconds: number) {
    upscale.restart();
    for (let frame = 0; frame < STILL_FRAMES; frame++) draw(seconds, false, STILL_FRAMES);
  }

  const resize = () => {
    applyResolution();
    // Resizing clears the canvas, so draw straight away rather than waiting for the next frame.
    if (playbackMode(state) === "animate") draw(performance.now() / 1000, false);
    else show();
  };
  const resizing = new ResizeObserver(resize);
  if (probe) {
    probe.refit = resize;
    probe.bench = async (frames = 60) => {
      stopLoop();
      measuring = true;
      let seconds = lastSeconds;
      const result = await benchmark(renderer, {
        frames,
        drawFrame: () => {
          seconds += 1 / 30;
          draw(seconds, false);
          unmeasured = 0;
        },
        timed,
      });
      measuring = false;
      show();
      return result;
    };
  }

  /** Builds a scene of the kind at `index`, and readies its shaders; nothing if that fails. */
  async function prepare(index: number): Promise<SceneView | undefined> {
    const sceneKind = SCENE_KINDS[index] ?? "cave";
    const seed = probe?.seed ?? freshSeed();
    try {
      const built = await buildSceneOffThread({ type: "build", kind: sceneKind, seed });
      if (!alive()) return undefined;
      const view = sceneView(sceneKind, seed, built, DARK);
      await view.compile(renderer, camera);
      if (alive()) return view;
      view.dispose();
    } catch (error) {
      console.warn(`The lobby's ${sceneKind} backdrop couldn't be built.`, error);
    }
    return undefined;
  }

  /** Starts building the scene after the one on show. */
  const prepareNext = () => {
    kind = nextKind(kind, SCENE_KINDS.length, Math.floor(Math.random() * (SCENE_KINDS.length - 1)));
    upcoming = prepare(kind);
  };

  /** Puts a scene on show: painted in over the last while animating, or straight away in a still picture. */
  function bringOn(view: SceneView) {
    const seconds = performance.now() / 1000;
    const animate = playbackMode(state) === "animate";
    leaving?.view.dispose();
    leaving = undefined;
    if (current && animate) leaving = { ...current, fading: seconds };
    else current?.view.dispose();
    // A still picture shows it already painted in.
    current = { view, painted: animate ? seconds + (leaving ? OVERLAP : 0) : seconds - PAINT_IN };
    // Drawn over whatever it replaces.
    view.cloud.mesh.renderOrder = (leaving?.view.cloud.mesh.renderOrder ?? 0) + 1;
    scene.add(view.cloud.mesh);
    sortedFrom.set(Infinity, 0, 0);
    shownFor = 0;
    onSceneChange(view.kind);
    applyResolution();
    if (!animate) {
      lastSeconds = seconds;
      show();
    }
    prepareNext();
  }

  /** Moves on to the next scene as soon as it's ready. */
  function next() {
    if (switching || !upcoming) return;
    switching = true;
    void upcoming.then((view) => {
      switching = false;
      if (!alive()) view?.dispose();
      else if (view) bringOn(view);
      else prepareNext();
    });
  }

  const load = async () => {
    try {
      await renderer.init();
    } catch (error) {
      console.warn("The lobby's backdrop needs WebGPU or WebGL, so it's left dark.", error);
      return;
    }
    if (disposed) return;
    // Only WebGPU's timestamps are reliable; the WebGL fallback's may never resolve.
    timed = "isWebGPUBackend" in renderer.backend && renderer.hasFeature("timestamp-query");
    const first = await prepare(kind);
    if (!first) return;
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
      resolution = retry(resolution);
      dispatch({ type: "play" });
    },
    next,
    dispose() {
      disposed = true;
      stopLoop();
      resizing.disconnect();
      globalThis.removeEventListener("pointermove", move);
      document.removeEventListener("mouseout", leave);
      globalThis.removeEventListener("blur", reset);
      reducedMotion.removeEventListener("change", motion);
      document.removeEventListener("visibilitychange", visibility);
      for (const { view } of showings()) view.dispose();
      void upcoming?.then((view) => view?.dispose());
      pipeline.dispose();
      upscale.dispose();
      void renderer.dispose();
    },
  };
}
