import { useEffect, useRef, useState } from "react";
import { IconNextScene, IconPause, IconPlay } from "../ui/icons";
import type { SceneKind } from "./backdropScene";
import type { BackdropPlayback } from "./backdropStage";

/** The renderer is large, so it loads after the rest of the lobby. */
const loadStage = () => import(/* webpackChunkName: "backdropStage" */ "./backdropStage");

/**
 * The lobby's backdrop: an adventuring party seen from behind, making their
 * way through a scene (a cave, a forest at night, a castle stair, a fiery
 * cavern, a dragon's lair, a snowy mountain top) built as a painted, cel-lit
 * diorama that pops up like a page of a pop-up book, laid out afresh each time
 * (backdropScene.ts, backdropStage.ts). It moves on to another every half
 * minute, or when asked.
 */
function LobbyBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playbackRef = useRef<BackdropPlayback | null>(null);
  const [paused, setPaused] = useState(false);
  const [scene, setScene] = useState<SceneKind>();
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let unmounted = false;
    const stage = async () => {
      const { stageBackdrop } = await loadStage();
      if (!unmounted) {
        playbackRef.current = stageBackdrop(canvas, {
          onPauseChange: setPaused,
          onSceneChange: setScene,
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
          onClick={() => playbackRef.current?.next()}
        >
          <IconNextScene size={16} />
        </button>
      </div>
    </div>
  );
}

export default LobbyBackdrop;
