/** Every kind of lobby backdrop scene, in a fixed order so a kind can be picked by index. */
export const SCENE_KINDS = [
  "cave",
  "forest",
  "castle",
  "cavern",
  "lair",
  "mountain",
  "bridge",
  "harbour",
  "canyon",
] as const;

export type SceneKind = (typeof SCENE_KINDS)[number];

/** Which render pass or diagnostic buffer the backdrop displays. */
export const DEBUG_VIEWS = ["final", "scene", "flow", "highpass", "delta"] as const;

export type BackdropDebugView = (typeof DEBUG_VIEWS)[number];

/** Conceptual brushwork flow field for a scene, anchored to its projected 3D landmark. */
export interface SceneFlow {
  /** Radial pull along the sightline toward the projected 3D landmark (tunnel, corridor, bridge). */
  radial: number;
  /** Starry-Night vortex swirl around the projected 3D landmark (dragon, sunset, peaks). */
  vortex: number;
  /** Dominant elemental drift vector (wind, ocean swells, rising volcanic convection). */
  driftX: number;
  driftY: number;
  /** Undulating wave/strata modulation frequency. */
  waveFreq: number;
  /** Organic curl-noise turbulence layered over the scene's conceptual flow. */
  curl: number;
}

export const SCENE_FLOWS: Readonly<Record<SceneKind, Readonly<SceneFlow>>> = {
  cave: { radial: 0.95, vortex: 0.25, driftX: 0, driftY: 0.15, waveFreq: 0.2, curl: 0.35 },
  forest: { radial: 0.15, vortex: 0.2, driftX: 0.85, driftY: -0.25, waveFreq: 0.55, curl: 0.7 },
  castle: { radial: 1, vortex: 0.05, driftX: 0, driftY: -0.15, waveFreq: 0.1, curl: 0.15 },
  cavern: { radial: 0.25, vortex: 0.35, driftX: 0.35, driftY: -0.95, waveFreq: 0.5, curl: 0.65 },
  lair: { radial: 0.2, vortex: 1, driftX: -0.25, driftY: -0.2, waveFreq: 0.35, curl: 0.55 },
  mountain: { radial: 0.15, vortex: 0.65, driftX: 0.9, driftY: -0.35, waveFreq: 0.7, curl: 0.75 },
  bridge: { radial: 0.85, vortex: 0.2, driftX: 0.15, driftY: -0.65, waveFreq: 0.35, curl: 0.45 },
  harbour: { radial: 0.15, vortex: 0.55, driftX: 1, driftY: -0.1, waveFreq: 0.85, curl: 0.4 },
  canyon: { radial: 0.55, vortex: 0.35, driftX: 0.8, driftY: -0.2, waveFreq: 0.65, curl: 0.45 },
};

/** Live-adjustable parameters for the lobby backdrop renderer and post-processing pipeline. */
export interface BackdropParams {
  // Playback & camera
  autoAdvance: boolean;
  timeScale: number;
  fovOffset: number;
  swayScale: number;

  // Exposure & bloom
  exposureBias: number;
  bloomIntensity: number;
  bloomThreshold: number;
  bloomRadius: number;

  // Ambient occlusion
  aoStrength: number;
  aoRadius: number;

  // Painterly sketch finish
  debugView: BackdropDebugView;
  brushStrength: number;
  strokeMin: number;
  strokeMax: number;
  strokeLength: number;
  curveSegments: number;
  regionBend: number;
  strokeLaziness: number;
  colourTolerance: number;
  detailMix: number;
  edgeSoftness: number;
  /** How far the paint stands up from the canvas and catches the light. */
  relief: number;
  /** How strongly contours are drawn in. */
  lineWork: number;
  /** How far the canvas's weave shows through. */
  canvasGrain: number;
  /** How much of the party's true form shows through the paint. */
  partyClarity: number;
  repaintDelta: number;
  paintInSeconds: number;
  guideBlur: number;
  colorBreak: number;
  saturationBoost: number;
  vignette: number;

  // Resolution
  autoResolution: boolean;
  resolutionScale: number;
}

export const DEFAULT_BACKDROP_PARAMS: Readonly<BackdropParams> = {
  autoAdvance: true,
  timeScale: 1,
  fovOffset: 0,
  swayScale: 0,

  exposureBias: 1,
  bloomIntensity: 0.96,
  bloomThreshold: 2.5,
  bloomRadius: 0.96,

  aoStrength: 2.4,
  aoRadius: 1,

  debugView: "final",
  brushStrength: 1,
  strokeMin: 2,
  strokeMax: 14,
  strokeLength: 6,
  curveSegments: 10,
  regionBend: 18,
  strokeLaziness: 0.15,
  colourTolerance: 0.11,
  detailMix: 1,
  edgeSoftness: 0.5,
  relief: 1,
  lineWork: 0.5,
  canvasGrain: 0.5,
  partyClarity: 0.4,
  repaintDelta: 0.045,
  paintInSeconds: 1,
  guideBlur: 0.7,
  colorBreak: 1.2,
  saturationBoost: 0.12,
  vignette: 1,

  autoResolution: true,
  resolutionScale: 1,
};

/** Live performance & state telemetry surfaced to the hidden tuning drawer. */
export interface BackdropTelemetry {
  fps: number;
  drawMs: number;
  pixelRatio: number;
  seed: string;
}

export interface BackdropPlayback {
  pause: () => void;
  play: () => void;
  /** Moves on to the next scene. */
  next: () => void;
  /** Switches directly to a specific scene kind and optional seed. */
  showScene: (kind: SceneKind, seed?: string) => void;
  /** Updates live rendering and post-processing parameters immediately. */
  setParams: (patch: Partial<BackdropParams>) => void;
  dispose: () => void;
}

export interface BackdropEvents {
  onPauseChange?: (paused: boolean) => void;
  /** A new scene has started to show. */
  onSceneChange?: (kind: SceneKind) => void;
  /** Periodic performance & active seed telemetry for the hidden tuner. */
  onTelemetry?: (telemetry: BackdropTelemetry) => void;
}
