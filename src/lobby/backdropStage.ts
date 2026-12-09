/* eslint-disable @typescript-eslint/no-magic-numbers, max-lines-per-function, no-console */
import { linearRgbToSrgb } from "@pixi/3d";
import { Application } from "pixi.js";
import { reducedMotion } from "../ui/transition";
import {
  breather,
  createSlot,
  projectFeature,
  smootherstep,
  softwareRendered,
} from "./backdropCamera";
import type { Slot } from "./backdropCamera";
import { applyGradeParams } from "./backdropGrade";
import { DEFAULT_BACKDROP_PARAMS, SCENE_FLOWS, SCENE_KINDS } from "./backdropParams";
import type { BackdropEvents, BackdropParams, BackdropPlayback, SceneKind } from "./backdropParams";
import { buildScene, chosenKind, chosenSeed, freshSeed } from "./backdropScene";
import { between, drifted, partyFocus } from "./framing";
import type { Shot } from "./framing";
import type { BackdropScene } from "./backdropScene";
import { CROSSFADE_SECONDS } from "./diorama/diorama";
import type { Vec3 } from "./diorama/kit";
import { playback, playbackMode } from "./playback";
import type { Playback, PlaybackEvent } from "./playback";
import { nextKind, SCENE_SECONDS } from "./slideshow";

/* Stages the lobby's 3D backdrop scenes on WebGPU/WebGL with smooth crossfades and live tuning. */
const DARK = "#04050a";
const SDR_PEAK = 0.96;
const HDR_PEAK = 3.2;
const SWAY = { x: 0.5, y: 0.22 };
const SWAY_RATE = 1.54;
const SETTLED = 0.002;
/** Milliseconds between frames while nothing but the scene itself moves, and how early a frame may come. */
const FRAME = 1000 / 30;
const SLACK = 2;
/** Adaptive resolution governor thresholds to hold >= 30fps on high-DPI displays and during crossfades. */
const GOVERNOR = { renderMs: 22, frameMs: 40, recoverMs: 12, step: 0.12, down: 10, up: 45 };
const minRatio = () => (devicePixelRatio > 1 ? 1 : 0.75);

const noop = () => undefined;

/** A scene on show inside one of the two slots. */
interface Showing {
  scene: BackdropScene;
  slot: Slot;
  opened: number;
  openedWall: number;
}

/** Shows the backdrop's scenes on `canvas` until the returned playback is disposed. */
export default function stageBackdrop(
  canvas: HTMLCanvasElement,
  { onPauseChange = noop, onSceneChange = noop, onTelemetry }: BackdropEvents = {},
): BackdropPlayback {
  if (softwareRendered()) {
    console.warn("The lobby's backdrop is left dark: it needs a GPU.");
    return { pause: noop, play: noop, next: noop, showScene: noop, setParams: noop, dispose: noop };
  }
  const app = new Application();
  const slots: [Slot, Slot] = [createSlot(app, DARK), createSlot(app, DARK)];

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
  let params: BackdropParams = { ...DEFAULT_BACKDROP_PARAMS };
  let lastSeconds = 0;
  let simSeconds = 0;
  let lastTelemetryAt = 0;
  let [renderScale, avgDrawMs, avgFrameMs, slowStreak, fastStreak] = [1, 10, FRAME, 0, 0];
  const effectiveRatio = () =>
    params.autoResolution
      ? Math.max(minRatio(), devicePixelRatio * renderScale)
      : Math.max(0.5, devicePixelRatio * params.resolutionScale);

  const applyParams = () => {
    for (const { grade } of slots) applyGradeParams(grade, params);
  };

  const emitTelemetry = (force = false) => {
    if (!onTelemetry || !current) return;
    const now = performance.now();
    if (!force && now - lastTelemetryAt < 250) return;
    lastTelemetryAt = now;
    onTelemetry({
      fps: avgFrameMs > 0 ? Math.round(1000 / avgFrameMs) : 0,
      drawMs: Math.round(avgDrawMs * 10) / 10,
      pixelRatio: Math.round(effectiveRatio() * 100) / 100,
      seed: current.scene.seed,
    });
  };

  const settling = () => Math.abs(pointer.x - sway.x) + Math.abs(pointer.y - sway.y) > SETTLED;
  const showings = () => [leaving, current].filter((showing) => showing !== undefined);

  /** Shared camera pose: drifting through the current scene, or gliding smoothly from the last scene's shot. */
  const shotAt = (poseSeconds: number, wallSeconds: number): Shot => {
    const own = ({ scene, opened }: Showing) =>
      drifted(scene.shot, state.reducedMotion ? 0 : Math.max(0, poseSeconds - opened));
    if (!current) throw new Error("There's no scene on show to frame.");
    if (!leaving) return own(current);
    return between(
      own(leaving),
      own(current),
      (wallSeconds - current.openedWall) / CROSSFADE_SECONDS,
    );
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
    const dt = Math.min(0.1, Math.max(0, seconds - lastSeconds));
    if (moving) {
      const closing = 1 - Math.exp(-dt * SWAY_RATE);
      sway.x += (pointer.x - sway.x) * closing;
      sway.y += (pointer.y - sway.y) * closing;
      simSeconds += dt * params.timeScale;
    }
    lastSeconds = seconds;
    const poseAt = state.reducedMotion ? 0 : simSeconds;
    const { eye, target: looking, fov } = shotAt(poseAt, seconds);
    const eyeAt: Vec3 = [
      eye[0] + sway.x * SWAY.x * params.swayScale,
      eye[1] + sway.y * SWAY.y * params.swayScale,
      eye[2],
    ];
    const effectiveFov = Math.max(18, Math.min(95, fov + params.fovOffset));
    const below = Math.tan((effectiveFov / 2) * (Math.PI / 180));

    if (leaving) {
      const progress = (seconds - current.openedWall) / CROSSFADE_SECONDS;
      if (progress >= 1) {
        clearLeaving();
        current.slot.layer.filters = null;
      } else {
        current.slot.filter.alpha = smootherstep(progress);
        current.slot.layer.filters = [current.slot.filter];
      }
    }

    const aspect = (canvas.clientWidth || 1) / (canvas.clientHeight || 1);
    for (const showing of showings()) {
      const { camera } = showing.slot;
      camera.position.set(eyeAt[0], eyeAt[1], eyeAt[2]);
      camera.lookAt({ x: looking[0], y: looking[1], z: looking[2] });
      camera.below = below;
      showing.scene.diorama.pose(poseAt);
      const focus = partyFocus(eyeAt, showing.scene.diorama.party);
      showing.slot.grade.dof.setFocus(focus);
      showing.slot.grade.painterly.setFocus(focus);
      const [fx, fy] = projectFeature(
        { eye: eyeAt, target: looking, below, aspect },
        showing.scene.diorama.feature ?? looking,
      );
      showing.slot.grade.painterly.setSceneFlow(fx, fy, SCENE_FLOWS[showing.scene.kind]);
    }
    const drawStart = performance.now();
    app.render();
    for (const showing of showings()) showing.slot.grade.painterly.afterRender(moving);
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
    if (!params.autoResolution) return;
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
    if (params.autoAdvance && shownFor >= SCENE_SECONDS) next();
    adaptResolution(draw(now / 1000, true), sinceLast);
    emitTelemetry();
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
  async function prepare(index: number, seedOverride?: string): Promise<BackdropScene | undefined> {
    const sceneKind = SCENE_KINDS[index % SCENE_KINDS.length]!;
    try {
      await breather();
      if (disposed) return undefined;
      const scene = buildScene(sceneKind, seedOverride ?? chosenSeed());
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
    if (only === undefined) {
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
    slot.grade.painterly.resetCanvas();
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
    current = { scene, slot, opened: state.reducedMotion ? 0 : simSeconds, openedWall: seconds };
    shownFor = 0;
    onSceneChange(scene.kind);
    applySize();
    emitTelemetry(true);
    if (!animate) {
      lastSeconds = seconds;
      show();
    }
    // Building a scene holds up the page, so the next waits until this crossfade finishes.
    upcoming = undefined;
    clearTimeout(preparing);
    preparing = setTimeout(prepareNext, animate ? CROSSFADE_SECONDS * 1000 : 0);
  }

  /** Switches directly to a chosen scene kind and optional seed. */
  let sceneRequest = 0;
  function showScene(targetKind: SceneKind, targetSeed?: string) {
    const index = SCENE_KINDS.indexOf(targetKind);
    if (index === -1) return;
    kind = index;
    clearTimeout(preparing);
    upcoming = undefined;
    const token = ++sceneRequest;
    const seed = targetSeed?.trim() ? targetSeed.trim() : freshSeed();
    void prepare(index, seed).then((scene) => {
      if (disposed || token !== sceneRequest) {
        scene?.diorama.dispose();
        return;
      }
      if (scene) bringOn(scene);
    });
  }

  /** Applies partial parameter updates immediately, redrawing right away if paused. */
  function setParams(patch: Partial<BackdropParams>) {
    const resChanged =
      (patch.autoResolution !== undefined && patch.autoResolution !== params.autoResolution) ||
      (patch.resolutionScale !== undefined && patch.resolutionScale !== params.resolutionScale);
    params = { ...params, ...patch };
    applyParams();
    if (resChanged) {
      applySize();
      emitTelemetry(true);
    }
    if (playbackMode(state) === "still") {
      if (
        patch.strokeMin !== undefined ||
        patch.strokeMax !== undefined ||
        patch.swirl !== undefined ||
        patch.colorBreak !== undefined
      ) {
        for (const slot of slots) slot.grade.painterly.resetCanvas();
      }
      draw(lastSeconds, false);
    }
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
    applyParams();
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
  const events = new AbortController();
  const { signal } = events;
  globalThis.addEventListener("pointermove", move, { passive: true, signal });
  document.addEventListener("mouseout", leave, { signal });
  globalThis.addEventListener("blur", reset, { signal });
  reducedMotion.addEventListener("change", motion, { signal });
  hdrMedia.addEventListener("change", syncHdr, { signal });
  document.addEventListener("visibilitychange", visibility, { signal });

  return {
    pause: () => {
      dispatch({ type: "pause" });
    },
    play: () => {
      dispatch({ type: "play" });
    },
    next,
    showScene,
    setParams,
    dispose() {
      disposed = true;
      clearTimeout(preparing);
      stopLoop();
      resizing.disconnect();
      events.abort();
      for (const { scene } of showings()) scene.diorama.dispose();
      for (const slot of slots) slot.grade.painterly.dispose();
      void upcoming?.then((scene) => scene?.diorama.dispose());
      app.destroy({ removeView: false }, { children: true });
    },
  };
}
