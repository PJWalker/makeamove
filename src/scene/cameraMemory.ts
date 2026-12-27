import { isNumber, objectOf } from "../lib/guards";
import type { Guard } from "../lib/guards";
import { getStorageJson, setStorageJson } from "../platform/localStorage";
import type { Camera, Turn } from "./camera";

const cameraKey = (sceneId: string) => `mam:camera:${sceneId}`;

/** How far rounding can leave a turn's cosine and sine from fitting together. */
const ROUNDING = 1e-6;

const hasParts = objectOf({ cos: isNumber, sin: isNumber });
const isTurn: Guard<Turn> = (v): v is Turn =>
  hasParts(v) && Math.abs(Math.hypot(v.cos, v.sin) - 1) < ROUNDING;

const isCamera: Guard<Camera> = objectOf({
  x: isNumber,
  y: isNumber,
  zoom: isNumber,
  tilt: (v): v is number => isNumber(v) && v >= 0 && v < 1,
  turn: isTurn,
});

export function readSceneCamera(sceneId: string): Camera | null {
  return getStorageJson(cameraKey(sceneId), isCamera, null);
}

export function saveSceneCamera(sceneId: string, camera: Camera) {
  setStorageJson(cameraKey(sceneId), camera);
}
