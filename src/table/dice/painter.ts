import {
  Container3D,
  DirectionalLight,
  FlatMaterial,
  Geometry3D,
  Material3D,
  Mesh3D,
  PlaneGeometry,
  View3D,
} from "@pixi/3d";
import type { Quaternion } from "@pixi/3d";
import { autoDetectRenderer, Color, Container, Texture } from "pixi.js";
import { contrastingTextColour } from "../../lib/colour";
import type { Surface } from "./rounding";
import type { DieLook } from "./types";
import {
  CHIP_FACE_OFFSET,
  CHIP_LABEL_SIZE,
  chipShape,
  labelOnFace,
  SCALE,
  shapeFor,
  SLOT,
} from "./shapes";

/*
 * Draws a die, in a pose, into a canvas. One small renderer draws every die,
 * with WebGPU (WebGL where WebGPU is missing); each frame of a die is copied
 * into the die's own canvas. The module waits for the renderer to start, so
 * painting is synchronous once it's loaded.
 */

/** A die or chip ready to draw; dispose() frees what's its own. */
export interface Model {
  node: Container3D;
  dispose: () => void;
}

/** A chip ready to draw, that can be shown with other text on it. */
export interface ChipModel extends Model {
  show: (text: string) => void;
}

/** How far in front of the dice the camera sits, and how deep it sees. */
const CAMERA_DISTANCE = 100;

async function startStage() {
  const renderer = await autoDetectRenderer({
    preference: "webgpu",
    width: SLOT,
    height: SLOT,
    resolution: devicePixelRatio,
    antialias: true,
    backgroundAlpha: 0,
  });
  const view = new View3D({
    width: SLOT,
    height: SLOT,
    // A dim fill from above: a brighter one would gloss the clearcoat over in white.
    environment: { skyColor: 0x33_33_33, groundColor: 0x00_00_00, intensity: 0.5 },
  });
  const { camera } = view;
  camera.mode = "orthographic";
  camera.orthographicSize = SLOT / 2;
  camera.near = 1;
  camera.far = 2 * CAMERA_DISTANCE;
  camera.position.set(0, 0, CAMERA_DISTANCE);
  const lights = [
    { intensity: 2.5, x: -2, y: 3, z: 4 },
    { intensity: 1.2, x: 3, y: -1, z: 2 },
  ].map(({ intensity, ...position }) => {
    const light = new DirectionalLight({ color: 0xff_ff_ff, intensity, position });
    light.lookAt({ x: 0, y: 0, z: 0 });
    return light;
  });
  view.root.addChild(...lights);
  const stage = new Container();
  stage.addChild(view);
  return { renderer, view, stage };
}
const stage = await startStage();

const dieFinish = {
  roughness: 0.2,
  metallic: 0.12,
  clearcoat: { factor: 1, roughness: 0.06 },
  specular: { factor: 1 },
  iridescence: { factor: 0.12 },
};
// Satin rather than glossy: a flat face turned to the light would shine its label away.
const chipFinish = { ...dieFinish, roughness: 0.55, clearcoat: { factor: 0.3, roughness: 0.06 } };
/** How much darker a chip's rim is than its faces: half the light. */
const RIM_SHADE = 0.73;

const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
/**
 * A CSS colour, as it reads where `context` sits in the page, as hex: the
 * renderer can't read oklch() or custom properties. `context` must be in the document.
 */
export function resolveColour(colour: string, context: Element): string {
  const sample = document.createElement("span");
  sample.style.color = colour;
  context.append(sample);
  const computed = getComputedStyle(sample).color;
  sample.remove();
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = "#888";
  probe.fillStyle = computed;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
  return `#${[r!, g!, b!].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Each surface's geometry, made once. */
const geometries = new WeakMap<Surface, Geometry3D>();
function geometryOf(surface: Surface) {
  let geometry = geometries.get(surface);
  if (!geometry) {
    geometry = new Geometry3D(surface);
    geometries.set(surface, geometry);
  }
  return geometry;
}

/** Labels are shared by every die that shows the same text in the same colour at the same size. */
const labels = new Map<string, { geometry: PlaneGeometry; material: FlatMaterial }>();
/**
 * A face's number or text, drawn on a square `size` units across, facing +Z.
 * Text of two lines puts a smaller caption over the main line.
 */
function labelParts(text: string, colour: string, size: number) {
  const key = `${text}|${colour}|${size}`;
  let made = labels.get(key);
  if (!made) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const context = canvas.getContext("2d")!;
    const font = (px: number) => `700 ${px}px ${getComputedStyle(document.body).fontFamily}`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = colour;
    const [first, second] = text.split("\n");
    if (second === undefined) {
      context.font = font(104);
      context.fillText(text, 64, 67, 120);
    } else {
      context.font = font(38);
      context.fillText(first!, 64, 38, 96);
      context.font = font(64);
      context.fillText(second, 64, 84, 104);
    }
    made = {
      geometry: new PlaneGeometry({ width: size, height: size, flipV: true }),
      material: new FlatMaterial({ baseColorTexture: Texture.from(canvas), alphaMode: "blend" }),
    };
    labels.set(key, made);
  }
  return made;
}

function label(text: string, colour: string, size: number) {
  return new Mesh3D(labelParts(text, colour, size));
}

/** A die as `look` draws it, in `colour` (hex), labelled so its first face shows label `first`. */
export function dieModel({ sides, label: labelOf }: DieLook, first: number, colour: string): Model {
  const shape = shapeFor(sides);
  const material = new Material3D({ ...dieFinish, baseColor: colour });
  const node = new Container3D({ scale: SCALE });
  node.addChild(new Mesh3D({ geometry: geometryOf(shape.surface), material }));
  const labelColour = contrastingTextColour(colour);
  for (const [index, face] of shape.faces.entries()) {
    const number = label(labelOf(labelOnFace(first, index, sides)), labelColour, face.size);
    number.position.copyFrom(face.centre.clone().addScaledVector(face.normal, 0.003));
    number.quaternion.copyFrom(face.labelRotation);
    node.addChild(number);
  }
  return {
    node,
    dispose: () => {
      node.destroy({ children: true });
      material.destroy();
    },
  };
}

/** A chip in `colour` (hex) with `front` on the face towards the viewer and `back` on the other. */
export function chipModel(front: string, back: string, colour: string): ChipModel {
  const shape = chipShape();
  const face = new Material3D({ ...chipFinish, baseColor: colour });
  const rim = new Material3D({
    ...chipFinish,
    baseColor: new Color(colour).multiply([RIM_SHADE, RIM_SHADE, RIM_SHADE]),
  });
  const node = new Container3D({ scale: SCALE });
  node.addChild(
    new Mesh3D({ geometry: geometryOf(shape.rim), material: rim }),
    new Mesh3D({ geometry: geometryOf(shape.faces), material: face }),
  );
  const labelColour = contrastingTextColour(colour);
  const sides = [1, -1].map((side) => {
    const words = label(side > 0 ? front : back, labelColour, CHIP_LABEL_SIZE);
    words.position.z = side * CHIP_FACE_OFFSET;
    if (side < 0) words.rotation.y = Math.PI;
    node.addChild(words);
    return words;
  });
  return {
    node,
    /** Shows `shown` on both faces. */
    show: (shown) => {
      const { material } = labelParts(shown, labelColour, CHIP_LABEL_SIZE);
      for (const words of sides) words.material = material;
    },
    dispose: () => {
      node.destroy({ children: true });
      face.destroy();
      rim.destroy();
    },
  };
}

/** Draws `node`, turned by `rotation`, into `canvas`, sizing it to the renderer's pixels. */
export function paint(node: Container3D, rotation: Quaternion, canvas: HTMLCanvasElement) {
  const { renderer, view, stage: root } = stage;
  node.quaternion.copyFrom(rotation);
  view.root.addChild(node);
  renderer.render(root);
  node.removeFromParent();
  // A WebGPU canvas only holds its picture until the task ends, so it's copied straight away.
  const source = renderer.canvas;
  if (canvas.width !== source.width || canvas.height !== source.height) {
    canvas.width = source.width;
    canvas.height = source.height;
  }
  const context = canvas.getContext("2d")!;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0);
}

/**
 * The unnumbered resting die, grey, as a WebP data URL for the flat fallback.
 * @public Drawn by scripts/generateDiceFallbacks.ts.
 */
export function renderBlank(sides: number) {
  const shape = shapeFor(sides);
  const material = new Material3D({ ...dieFinish, baseColor: 0x80_80_80 });
  const node = new Container3D({ scale: SCALE });
  node.addChild(new Mesh3D({ geometry: geometryOf(shape.surface), material }));
  const canvas = document.createElement("canvas");
  paint(node, shape.rest, canvas);
  node.destroy({ children: true });
  material.destroy();
  return canvas.toDataURL("image/webp", 0.9);
}
