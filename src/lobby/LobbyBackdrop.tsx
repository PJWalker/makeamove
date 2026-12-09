import { useEffect, useRef, useState } from "react";
import { IconNextScene, IconPause, IconPlay } from "../ui/icons";
import BackdropTuner from "./BackdropTuner";
import { DEFAULT_BACKDROP_PARAMS } from "./backdropParams";
import type {
  BackdropParams,
  BackdropPlayback,
  BackdropTelemetry,
  SceneKind,
} from "./backdropParams";

/** The renderer is large, so it loads after the rest of the lobby. */
const loadStage = () => import(/* webpackChunkName: "backdropStage" */ "./backdropStage");

const initialTunerOpen = () =>
  typeof location !== "undefined" && new URLSearchParams(location.search).has("tune");

/**
 * The lobby's backdrop: an adventuring party seen from behind, making their
 * way through a scene (a cave, a forest at night, a castle stair, a fiery
 * cavern, a dragon's lair, a snowy mountain top) built as a painted, cel-lit
 * diorama that pops up like a page of a pop-up book, laid out afresh each time
 * (backdropScene.ts, backdropStage.ts). It moves on to another every half
 * minute, or when asked.
 *
 * A hidden tuning drawer can be toggled with Alt+Shift+B, Alt+Click on Next
 * scene, or `?tune` in the URL.
 */
function LobbyBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playbackRef = useRef<BackdropPlayback | null>(null);
  const [paused, setPaused] = useState(false);
  const [scene, setScene] = useState<SceneKind>();
  const [tunerOpen, setTunerOpen] = useState(initialTunerOpen);
  const [tunerOrigin, setTunerOrigin] = useState<Element | null>(null);
  const [params, setParams] = useState<BackdropParams>(() => ({ ...DEFAULT_BACKDROP_PARAMS }));
  const [telemetry, setTelemetry] = useState<BackdropTelemetry | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let unmounted = false;
    const stage = async () => {
      const { default: stageBackdrop } = await loadStage();
      if (!unmounted) {
        playbackRef.current = stageBackdrop(canvas, {
          onPauseChange: setPaused,
          onSceneChange: setScene,
          onTelemetry: setTelemetry,
        });
      }
    };
    void stage();
    return () => {
      unmounted = true;
      playbackRef.current?.dispose();
      playbackRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey && event.shiftKey && event.code === "KeyB") {
        event.preventDefault();
        setTunerOrigin(null);
        setTunerOpen((was) => !was);
      }
    };
    globalThis.addEventListener("keydown", onKey);
    return () => {
      globalThis.removeEventListener("keydown", onKey);
    };
  }, []);

  const updateParams = (patch: Partial<BackdropParams>) => {
    setParams((prev) => ({ ...prev, ...patch }));
    playbackRef.current?.setParams(patch);
  };

  const resetParams = () => {
    const fresh = { ...DEFAULT_BACKDROP_PARAMS };
    setParams(fresh);
    playbackRef.current?.setParams(fresh);
  };

  const toggle = () => {
    if (paused) playbackRef.current?.play();
    else playbackRef.current?.pause();
  };

  return (
    <div className="lobby-backdrop" data-scene={scene}>
      <canvas className="lobby-backdrop-canvas" ref={canvasRef} />
      <div className="lobby-backdrop-controls">
        <button
          type="button"
          className="lobby-backdrop-button"
          aria-label={paused ? "Play background animation" : "Pause background animation"}
          title={paused ? "Play" : "Pause"}
          onClick={toggle}
        >
          {paused ? <IconPlay size={16} /> : <IconPause size={16} />}
        </button>
        <button
          type="button"
          className="lobby-backdrop-button"
          aria-label="Show another background scene"
          title="Next scene"
          onClick={(event) => {
            if (event.altKey) {
              setTunerOrigin(event.currentTarget);
              setTunerOpen((was) => !was);
            } else {
              playbackRef.current?.next();
            }
          }}
        >
          <IconNextScene size={16} />
        </button>
      </div>
      {tunerOpen && (
        <BackdropTuner
          scene={scene}
          params={params}
          telemetry={telemetry}
          origin={tunerOrigin}
          onParamsChange={updateParams}
          onReset={resetParams}
          onSelectScene={(kind, seed) => {
            playbackRef.current?.showScene(kind, seed);
          }}
          onClose={() => {
            setTunerOpen(false);
          }}
        />
      )}
    </div>
  );
}

export default LobbyBackdrop;
