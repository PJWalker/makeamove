import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { growFrom, leave } from "../ui/morph";
import { DEBUG_VIEWS, DEFAULT_BACKDROP_PARAMS, SCENE_KINDS } from "./backdropParams";
import type {
  BackdropDebugView,
  BackdropParams,
  BackdropTelemetry,
  SceneKind,
} from "./backdropParams";

type NumericParam = {
  [K in keyof BackdropParams]: BackdropParams[K] extends number ? K : never;
}[keyof BackdropParams];

interface SliderSpec {
  key: NumericParam;
  label: string;
  min: number;
  max: number;
  step: number;
  format?: (value: number) => string;
}

const COPIED_MS = 1400;
const THREE_DP = 3;
const fmt2 = (v: number) => v.toFixed(2);
const fmt3 = (v: number) => v.toFixed(THREE_DP);
const fmt1 = (v: number) => v.toFixed(1);
const fmtMult = (v: number) => `${v.toFixed(2)}×`;
const fmtDeg = (v: number) => `${v > 0 ? "+" : ""}${String(Math.round(v))}°`;
const fmtPx = (v: number) => `${v.toFixed(1)}px`;
const fmtM = (v: number) => `${v.toFixed(1)}m`;
const fmtSec = (v: number) => `${v.toFixed(1)}s`;
const fmtInt = (v: number) => String(Math.round(v));

const VIEW_LABELS: Record<BackdropDebugView, string> = {
  final: "Final",
  scene: "3D Scene",
  flow: "Flow",
  highpass: "High-pass",
  delta: "Delta ΔE",
  impasto: "Impasto",
};

const SECTIONS: readonly { title: string; sliders: readonly SliderSpec[] }[] = [
  {
    title: "Camera & Motion",
    sliders: [
      { key: "timeScale", label: "Time speed", min: 0, max: 2.5, step: 0.05, format: fmtMult },
      { key: "fovOffset", label: "FOV offset", min: -12, max: 16, step: 1, format: fmtDeg },
      { key: "swayScale", label: "Mouse sway", min: 0, max: 2, step: 0.05, format: fmtMult },
    ],
  },
  {
    title: "Exposure & Bloom",
    sliders: [
      { key: "exposureBias", label: "Exposure", min: 0.4, max: 2, step: 0.02, format: fmtMult },
      { key: "bloomIntensity", label: "Bloom", min: 0, max: 2.5, step: 0.02, format: fmt2 },
      { key: "bloomThreshold", label: "Threshold", min: 0.5, max: 2.5, step: 0.02, format: fmt2 },
      { key: "bloomRadius", label: "Radius", min: 0.1, max: 1.5, step: 0.02, format: fmt2 },
    ],
  },
  {
    title: "Ambient Occlusion",
    sliders: [
      { key: "aoStrength", label: "Strength", min: 0, max: 6, step: 0.05, format: fmt2 },
      { key: "aoRadius", label: "Radius", min: 0.4, max: 3, step: 0.05, format: fmtMult },
    ],
  },
  {
    title: "Depth of Field",
    sliders: [
      { key: "dofBlur", label: "Bokeh blur", min: 0, max: 14, step: 0.2, format: fmtPx },
      { key: "dofRange", label: "Focus range", min: 1.5, max: 14, step: 0.2, format: fmtM },
    ],
  },
  {
    title: "Van Gogh Finish",
    sliders: [
      { key: "brushStrength", label: "Paint blend", min: 0, max: 1, step: 0.02, format: fmt2 },
      { key: "strokeMin", label: "Min stroke", min: 2, max: 18, step: 0.5, format: fmtPx },
      { key: "strokeMax", label: "Max stroke", min: 10, max: 72, step: 1, format: fmtPx },
      {
        key: "strokeLength",
        label: "Stroke length",
        min: 0.5,
        max: 4.5,
        step: 0.05,
        format: fmtMult,
      },
      {
        key: "curveSegments",
        label: "Curve segments",
        min: 1,
        max: 6,
        step: 1,
        format: fmtInt,
      },
      { key: "regionBend", label: "Region bend", min: 0, max: 18, step: 0.1, format: fmt2 },
      { key: "strokeLaziness", label: "Laziness", min: 0, max: 4, step: 0.05, format: fmt2 },
      {
        key: "colourTolerance",
        label: "Colour tol",
        min: 0.02,
        max: 0.5,
        step: 0.01,
        format: fmt2,
      },
      { key: "wetMix", label: "Wet pickup", min: 0, max: 0.75, step: 0.02, format: fmt2 },
      { key: "detailMix", label: "Detail density", min: 0, max: 1, step: 0.02, format: fmt2 },
      { key: "edgeSoftness", label: "Edge softness", min: 0, max: 1, step: 0.02, format: fmt2 },
      { key: "repaintDelta", label: "Repaint ΔE", min: 0.02, max: 0.3, step: 0.005, format: fmt3 },
      { key: "baseRefresh", label: "Base repaint", min: 0, max: 0.25, step: 0.002, format: fmt3 },
      {
        key: "paintInSeconds",
        label: "Paint-in time",
        min: 0.5,
        max: 6,
        step: 0.1,
        format: fmtSec,
      },
      { key: "swirl", label: "Flow swirl", min: 0, max: 10, step: 0.05, format: fmt2 },
      { key: "guideBlur", label: "Guide blur", min: 0, max: 6, step: 0.1, format: fmt1 },
      { key: "impasto", label: "Impasto", min: 0, max: 2.5, step: 0.05, format: fmtMult },
      { key: "colorBreak", label: "Broken colour", min: 0, max: 5, step: 0.05, format: fmt2 },
      { key: "saturationBoost", label: "Vibrance", min: 0, max: 0.8, step: 0.02, format: fmt2 },
      { key: "vignette", label: "Vignette", min: 0, max: 1, step: 0.02, format: fmt2 },
    ],
  },
];

function SliderRow({
  spec,
  value,
  onChange,
}: {
  spec: SliderSpec;
  value: number;
  onChange: (value: number) => void;
}) {
  const display = (spec.format ?? fmt1)(value);
  return (
    <label className="backdrop-tuner-row">
      <span className="backdrop-tuner-label">{spec.label}</span>
      <input
        type="range"
        className="backdrop-tuner-range"
        min={spec.min}
        max={spec.max}
        step={spec.step}
        value={value}
        onChange={(e) => {
          onChange(Number(e.target.value));
        }}
      />
      <span className="backdrop-tuner-value">{display}</span>
    </label>
  );
}

function PassViewSection({
  view,
  onChange,
}: {
  view: BackdropDebugView;
  onChange: (next: BackdropDebugView) => void;
}) {
  return (
    <section className="backdrop-tuner-section">
      <h3 className="backdrop-tuner-heading">Pass View</h3>
      <div className="backdrop-tuner-scenes">
        {DEBUG_VIEWS.map((item) => (
          <button
            key={item}
            type="button"
            className="backdrop-tuner-scene"
            aria-pressed={view === item}
            onClick={() => {
              onChange(item);
            }}
          >
            {VIEW_LABELS[item]}
          </button>
        ))}
      </div>
    </section>
  );
}

function ResolutionSection({
  params,
  onParamsChange,
}: {
  params: BackdropParams;
  onParamsChange: (patch: Partial<BackdropParams>) => void;
}) {
  return (
    <section className="backdrop-tuner-section">
      <h3 className="backdrop-tuner-heading">Resolution</h3>
      <label className="backdrop-tuner-toggle">
        <input
          type="checkbox"
          checked={params.autoResolution}
          onChange={(e) => {
            onParamsChange({ autoResolution: e.target.checked });
          }}
        />
        <span>Adaptive 30fps governor</span>
      </label>
      {!params.autoResolution && (
        <SliderRow
          spec={{
            key: "resolutionScale",
            label: "DPR scale",
            min: 0.5,
            max: 1,
            step: 0.05,
            format: fmtMult,
          }}
          value={params.resolutionScale}
          onChange={(value) => {
            onParamsChange({ resolutionScale: value });
          }}
        />
      )}
    </section>
  );
}

interface BackdropTunerProperties {
  scene: SceneKind | undefined;
  params: BackdropParams;
  telemetry: BackdropTelemetry | null;
  origin: Element | null;
  onParamsChange: (patch: Partial<BackdropParams>) => void;
  onReset: () => void;
  onSelectScene: (kind: SceneKind, seed?: string) => void;
  onClose: () => void;
}

/**
 * Hidden developer/art-direction drawer for tuning the splash screen's
 * shaders, camera, resolution, and scene seed in real time.
 */
function BackdropTuner({
  scene,
  params,
  telemetry,
  origin,
  onParamsChange,
  onReset,
  onSelectScene,
  onClose,
}: BackdropTunerProperties) {
  const panelRef = useRef<HTMLElement>(null);
  const [seedDraft, setSeedDraft] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useLayoutEffect(() => {
    if (panelRef.current && origin) growFrom(panelRef.current, origin);
  }, [origin]);

  const closeAnimated = () => {
    if (panelRef.current) void leave(panelRef.current, onClose, origin);
    else onClose();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeAnimated();
      }
    };
    globalThis.addEventListener("keydown", onKey);
    return () => {
      globalThis.removeEventListener("keydown", onKey);
    };
  });

  const commitSeed = () => {
    const draft = seedDraft;
    setSeedDraft(null);
    const trimmed = draft?.trim() ?? "";
    if (!scene || !trimmed || trimmed === telemetry?.seed) return;
    onSelectScene(scene, trimmed);
  };

  const copyParams = () => {
    void navigator.clipboard.writeText(JSON.stringify(params, null, 2)).then(() => {
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
      }, COPIED_MS);
    });
  };

  return (
    <aside
      ref={panelRef}
      className="backdrop-tuner"
      aria-label="Splash screen parameters"
      data-tuner-open="true"
    >
      <header className="backdrop-tuner-header">
        <div className="backdrop-tuner-title-group">
          <h2 className="backdrop-tuner-title">Backdrop Tuner</h2>
          {telemetry && (
            <span className="backdrop-tuner-stats">
              {telemetry.fps} fps · {telemetry.drawMs}ms · {telemetry.pixelRatio}×
            </span>
          )}
        </div>
        <div className="backdrop-tuner-actions">
          <button type="button" className="backdrop-tuner-chip" onClick={copyParams}>
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            className="backdrop-tuner-chip"
            onClick={onReset}
            disabled={JSON.stringify(params) === JSON.stringify(DEFAULT_BACKDROP_PARAMS)}
          >
            Reset
          </button>
          <button
            type="button"
            className="backdrop-tuner-close"
            aria-label="Close backdrop tuner"
            onClick={closeAnimated}
          >
            ×
          </button>
        </div>
      </header>

      <div className="backdrop-tuner-body">
        <section className="backdrop-tuner-section">
          <h3 className="backdrop-tuner-heading">Scene</h3>
          <div className="backdrop-tuner-scenes">
            {SCENE_KINDS.map((kind) => (
              <button
                key={kind}
                type="button"
                className="backdrop-tuner-scene"
                aria-pressed={scene === kind}
                onClick={() => {
                  onSelectScene(kind);
                }}
              >
                {kind}
              </button>
            ))}
          </div>
          <div className="backdrop-tuner-seed">
            <input
              type="text"
              className="backdrop-tuner-input"
              aria-label="Scene seed"
              placeholder="Seed"
              value={seedDraft ?? telemetry?.seed ?? ""}
              onChange={(e) => {
                setSeedDraft(e.target.value);
              }}
              onBlur={commitSeed}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitSeed();
              }}
            />
            <button
              type="button"
              className="backdrop-tuner-chip"
              onClick={() => {
                if (scene) onSelectScene(scene);
              }}
            >
              Roll
            </button>
          </div>
          <label className="backdrop-tuner-toggle">
            <input
              type="checkbox"
              checked={params.autoAdvance}
              onChange={(e) => {
                onParamsChange({ autoAdvance: e.target.checked });
              }}
            />
            <span>Auto-advance slideshow</span>
          </label>
        </section>

        <PassViewSection
          view={params.debugView}
          onChange={(debugView) => {
            onParamsChange({ debugView });
          }}
        />

        {SECTIONS.map((section) => (
          <section key={section.title} className="backdrop-tuner-section">
            <h3 className="backdrop-tuner-heading">{section.title}</h3>
            {section.sliders.map((spec) => (
              <SliderRow
                key={spec.key}
                spec={spec}
                value={params[spec.key]}
                onChange={(value) => {
                  onParamsChange({ [spec.key]: value });
                }}
              />
            ))}
          </section>
        ))}

        <ResolutionSection params={params} onParamsChange={onParamsChange} />
      </div>
    </aside>
  );
}

export default BackdropTuner;
