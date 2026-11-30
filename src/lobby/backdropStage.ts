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
import { govern, governedScale, governor, refreshesPerPicture } from "./resolution";
import type { FrameSample } from "./resolution";
import { cameraWork, configureFrame, loosened } from "./cameraShot";
import { drawRuns } from "./splatCloud";
import { cadence, refresh } from "./cadence";
import type { Pose, Shot } from "./cameraShot";
import { backdropTuner } from "./backdropTuning";
import frameMeter from "./frameMeter";
import type { BackdropTuning } from "./backdropTuning";
import { backdropProbe, benchmark } from "./backdropProbe";
import { sceneView } from "./sceneView";
import backdropUpscale, { STILL_FRAMES } from "./backdropUpscale";
import type { SceneView } from "./sceneView";
import { buildSceneOffThread } from "./sceneWorker";
import eyeSway from "./eyeSway";
import softwareRendered from "./softwareRendered";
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
 * (backdropGrade.ts). It's shown every refresh; each new picture is drawn
 * over 1-8 of them (cadence.ts), at a resolution (resolution.ts) the strokes
 * are drawn a quarter of and built up to over a few pictures, then faded in
 * (backdropUpscale.ts). Paused, or with reduced motion, it's a still
 * picture (playback.ts), and moves on only when asked.
 */

/** Seconds the sky behind takes to ease most of the way from one scene's to the next. */
const SKY_FADE = 1.4;
const DARK = "#04050a";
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
  const meter = frameMeter(renderer);
  const drawingBuffer = new Vector2();

  const scene = new Scene();
  /** The eye, where it is now, and the camera the picture being drawn is seen from (shifted for the upscaling). */
  const [eye, camera] = [new PerspectiveCamera(), new PerspectiveCamera()];
  let pose: Pose | undefined;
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
  const sway = eyeSway(() => state.reducedMotion);
  let lastSeconds = 0;
  const [clear, clearTo] = [new Color(), new Color()];
  let skyAt = -Infinity;

  const showings = () => [leaving, current].filter((showing) => showing !== undefined);
  /** Seconds a scene has been on show for at a moment; a held moment is timed from when it first showed. */
  const into = (showing: Showing, seconds: number) =>
    probe?.at === undefined ? seconds - showing.painted : seconds;
  const tuning: BackdropTuning = { fade: true, holdCamera: false };
  /** Which part of which picture is drawn on each refresh. */
  let pacing = cadence();

  /** Points the eye at a moment; `moving` lets it move towards the mouse. */
  const aim = (seconds: number, moving: boolean) => {
    if (!current) return;
    if (moving) sway.follow(seconds - lastSeconds);
    lastSeconds = seconds;
    if (!tuning.holdCamera || !pose)
      pose = camerawork.pose(current.shot, into(current, seconds), seconds);
    const { eye: at, target, fov } = pose;
    eye.position.set(...sway.lean(at));
    eye.lookAt(looking.set(...target));
    eye.updateMatrixWorld();
    configureFrame(eye, aspect, fov);
    viewProjection.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
  };

  /** Starts a new picture, of the scenes on show at a moment, from where the eye is. */
  const begin = (seconds: number) => {
    if (!current) return;
    camera.copy(eye);
    camera.coordinateSystem = renderer.coordinateSystem; // Or the renderer resets the projection.
    upscale.view(viewProjection, looking);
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
      const painted = seconds - into(showing, seconds);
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
  };

  /** Draws the `part`th of `parts` runs of the picture begun, back to front, over those before it. */
  const drawPart = (part: number, parts: number) => {
    const clouds = showings().map(({ view }) => view.cloud);
    drawRuns(clouds, part, parts);
    renderer.autoClear = part === 0;
    renderer.setRenderTarget(upscale.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.autoClear = true;
  };

  /** Shows the pictures built, from where the eye is now, the newest `faded` of the way in. */
  const present = (seconds: number, faded: number) => {
    const started = performance.now();
    upscale.present(renderer, {
      viewProjection,
      lookingAt: looking,
      faded: tuning.fade ? faded : 1,
    });
    pipeline.render();
    void grade.adapt(renderer, seconds);
    meter.refreshed((milliseconds) => {
      if (disposed) return;
      const frame = probe?.frames.at(-1);
      if (frame) frame.gpu = milliseconds;
      judge(seconds, { milliseconds, measure: "gpu" });
    });
    probe?.frames.push({
      cpu: performance.now() - started,
      scale: renderer.getPixelRatio(),
      width: canvas.width,
      height: canvas.height,
    });
  };

  /** Draws and shows a whole picture of a moment, building up at most `weight` pictures of history. */
  const draw = (when: number, moving: boolean, weight?: number) => {
    const seconds = probe?.at ?? when;
    aim(seconds, moving);
    begin(seconds);
    drawPart(0, 1);
    upscale.resolve(renderer, weight);
    meter.pictured();
    pacing = cadence();
    present(seconds, 1);
  };

  /** The share of still strokes drawn, fewer on a smaller screen or a softer resolution. */
  let stillShare = 1;
  const applyResolution = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height || !current) return;
    renderer.setPixelRatio(tuning.scale ?? governedScale(resolution, devicePixelRatio));
    renderer.setSize(width, height, false);
    renderer.getDrawingBufferSize(drawingBuffer);
    upscale.setSize(drawingBuffer.x, drawingBuffer.y);
    stillShare = tuning.strokes ?? strokeShare(drawingBuffer.x * drawingBuffer.y);
    // Resizing cleared the picture being drawn.
    pacing = cadence();
    for (const { view } of showings())
      view.cloud.uniforms.viewport.value.set(upscale.target.width, upscale.target.height);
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
    if (tuning.scale !== undefined) return;
    const before = resolution;
    resolution = govern(resolution, sample, devicePixelRatio);
    if (resolution.rung !== before.rung) {
      applyResolution();
      if (playbackMode(state) === "animate") draw(seconds, false);
      else show();
    }
  }

  /**
   * A refresh while animating: draws the next part of the picture being
   * drawn, starting a new one if need be, and shows the pictures built so far.
   */
  const animateRefresh = (when: number) => {
    const seconds = probe?.at ?? when;
    aim(seconds, true);
    const step = refresh(pacing, tuning.pace ?? refreshesPerPicture(resolution));
    pacing = step.after;
    const { part, parts, shown, of } = step.refresh;
    if (part === 0) begin(seconds);
    drawPart(part, parts);
    if (part === parts - 1) {
      upscale.resolve(renderer);
      meter.pictured();
    }
    present(seconds, shown / of);
  };

  const tick = (now: number) => {
    const sinceLast = lastDraw ? now - lastDraw : 0;
    lastDraw = now;
    shownFor += Math.min(0.1, sinceLast / 1000);
    if (shownFor >= SCENE_SECONDS) next();
    animateRefresh(now / 1000);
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
  const stopTuning = backdropTuner({
    tuning,
    refit: resize,
    next,
    readout: () => ({
      ...meter.rates(),
      scale: renderer.getPixelRatio(),
      pace: pacing.parts,
      strokes: stillShare,
      shot: current?.shot.name ?? "–",
    }),
  });
  if (probe) {
    probe.bench = async (frames = 60) => {
      stopLoop();
      let seconds = lastSeconds;
      const drawFrame = () => {
        seconds += 1 / 30;
        draw(seconds, false);
      };
      const result = await meter.aside(async () =>
        benchmark(renderer, { frames, drawFrame, timed: meter.timed }),
      );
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
    meter.start();
    const first = await prepare(kind);
    if (!first) return;
    resizing.observe(canvas);
    bringOn(first);
    lastSeconds = performance.now() / 1000;
    show();
  };
  void load();

  const motion = () => {
    if (reducedMotion.matches) sway.centre();
    dispatch({ type: "motion", reduced: reducedMotion.matches });
  };
  const visibility = () => {
    dispatch({ type: "visibility", hidden: document.hidden });
  };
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
      stopTuning();
      resizing.disconnect();
      sway.dispose();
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
