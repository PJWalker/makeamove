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
import seededRandom from "../lib/seededRandom";
import backdropGrade from "./backdropGrade";
import { freshSeed, SCENE_KINDS } from "./backdropScene";
import type { SceneKind } from "./backdropScene";
import { playback, playbackMode } from "./playback";
import type { Playback, PlaybackEvent } from "./playback";
import { govern, governedScale, governor } from "./resolution";
import type { FrameSample } from "./resolution";
import { cameraWork, configureFrame, loosened } from "./cameraShot";
import type { Shot } from "./cameraShot";
import { backdropProbe, benchmark } from "./backdropProbe";
import { sceneView } from "./sceneView";
import backdropUpscale, { STILL_FRAMES } from "./backdropUpscale";
import type { SceneView } from "./sceneView";
import { buildSceneOffThread } from "./sceneWorker";
import { hex, strokeShare } from "./splat";
import { nextKind, OVERLAP, PAINT_IN, paintProgress, SCENE_SECONDS } from "./slideshow";

/*
 * Puts the lobby's backdrop scenes (backdropScene.ts, built off the main
 * thread by scene.worker.ts) on a canvas with three's WebGPU renderer (WebGL
 * where WebGPU is missing), and keeps them alive: each paints itself in
 * stroke by stroke, the torches flicker and smoke, the wisp flies off to
 * scout and back, and each scene is filmed with a slow camera move of its
 * own (cameraShot.ts), which the eye follows the mouse a little off, so the
 * scene shifts in depth. Every so often, or when the viewer asks, the next
 * scene is painted in over it (slideshow.ts). The finished picture is graded
 * (backdropGrade.ts). It's drawn as often as the screen refreshes,
 * at a resolution chosen from how long frames take (resolution.ts);
 * the strokes are drawn at a quarter of that and built up to it over a few
 * frames (backdropUpscale.ts). Paused, or with reduced motion, it's a still
 * picture (playback.ts), and moves on only when asked.
 */

/** Seconds the sky behind takes to ease most of the way from one scene's to the next. */
const SKY_FADE = 1.4;
const DARK = "#04050a";
/** How far the eye moves with the mouse, in metres. */
const SWAY = { x: 0.4, y: 0.2 };
/** How quickly the eye catches up with the mouse: the share of the way it closes in a second is 1 - e^-rate. */
const SWAY_RATE = 1.54;
/** How far the eye moves, or turns (in radians), before the splats are re-sorted. */
const RESORT = 0.05;
const RESORT_TURN = 0.02;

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
  shot: Shot;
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
  let resolution = governor(devicePixelRatio);
  const camerawork = cameraWork(probe?.seed ? seededRandom(`${probe.seed} shots`) : Math.random);
  const looking = new Vector3();
  const sortedFrom = new Vector3(Infinity, 0, 0);
  const [facing, sortedFacing] = [new Vector3(), new Vector3()];
  const [viewProjection, culling] = [new Matrix4(), new Matrix4()];
  let aspect = 1;
  const pointer = { x: 0, y: 0 };
  const sway = { x: 0, y: 0 };
  let lastSeconds = 0;
  const [clear, clearTo] = [new Color(), new Color()];
  let skyAt = -Infinity;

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
    // A held moment is timed from when the scene first showed.
    const into = (showing: Showing) =>
      probe?.at === undefined ? seconds - showing.painted : seconds;
    const { eye, target, fov } = camerawork.pose(current.shot, into(current), seconds);
    camera.position.set(eye[0] + sway.x * SWAY.x, eye[1] + sway.y * SWAY.y, eye[2]);
    camera.lookAt(looking.set(...target));
    camera.updateMatrixWorld();
    configureFrame(camera, aspect, fov);
    projection.copy(camera.projectionMatrix);
    upscale.view(viewProjection.multiplyMatrices(projection, camera.matrixWorldInverse), looking);
    upscale.shift(camera.projectionMatrix);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.getWorldDirection(facing);
    const resort =
      camera.position.distanceTo(sortedFrom) > RESORT || facing.angleTo(sortedFacing) > RESORT_TURN;
    if (resort) {
      sortedFrom.copy(camera.position);
      sortedFacing.copy(facing);
      loosened(culling.copy(camera.projectionMatrix));
    }
    if (leaving?.fading !== undefined && paintProgress(Infinity, seconds - leaving.fading) <= 0) {
      leaving.view.dispose();
      leaving = undefined;
    }
    for (const showing of showings()) {
      const { view, fading } = showing;
      const painted = seconds - into(showing);
      const { cloud } = view;
      cloud.uniforms.drawProgress.value = state.reducedMotion
        ? 1
        : paintProgress(seconds - painted, fading === undefined ? undefined : seconds - fading);
      cloud.frame(camera);
      if (resort) cloud.sortFor(camera.matrixWorldInverse, culling, stillShare);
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

  /** The share of still strokes drawn, fewer on a smaller screen or a softer resolution. */
  let stillShare = 1;
  const applyResolution = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height || !current) return;
    renderer.setPixelRatio(probe?.scale ?? governedScale(resolution, devicePixelRatio));
    renderer.setSize(width, height, false);
    renderer.getDrawingBufferSize(drawingBuffer);
    upscale.setSize(drawingBuffer.x, drawingBuffer.y);
    stillShare = strokeShare(drawingBuffer.x * drawingBuffer.y);
    for (const { view } of showings()) fitView(view);
    grade.settings.pixelRatio.value = renderer.getPixelRatio();
    aspect = width / height;
    // The view's edges have moved, so what's left out of it must be worked out again.
    sortedFrom.set(Infinity, 0, 0);
  };

  let looping = false;
  let lastDraw = 0;
  const stopLoop = () => {
    looping = false;
    void renderer.setAnimationLoop(null);
  };

  const dispatch = (event: PlaybackEvent) => {
    const before = state;
    state = playback(state, event);
    if (state.paused !== before.paused) onPauseChange(state.paused);
    show();
  };

  /** Takes in how long a frame took, and adjusts the resolution. */
  function judge(seconds: number, sample: FrameSample) {
    if (probe?.scale !== undefined) return;
    const before = resolution;
    resolution = govern(resolution, sample, devicePixelRatio);
    if (resolution.rung !== before.rung) {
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
    const sinceLast = lastDraw ? now - lastDraw : 0;
    lastDraw = now;
    shownFor += Math.min(0.1, sinceLast / 1000);
    if (shownFor >= SCENE_SECONDS) next();
    draw(now / 1000, true);
    if (sinceLast) judge(now / 1000, { milliseconds: sinceLast, measure: "interval" });
  };

  /** Brings the canvas in line with the playback: animating, a still picture, or nothing. */
  function show() {
    if (!current) return;
    const mode = playbackMode(state);
    if (mode === "animate") {
      if (!looping) {
        looping = true;
        lastDraw = 0;
        void renderer.setAnimationLoop(tick);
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
    current = {
      view,
      painted: animate ? seconds + (leaving ? OVERLAP : 0) : seconds - PAINT_IN,
      shot: camerawork.next(current?.shot.name, animate ? seconds : undefined),
    };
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
