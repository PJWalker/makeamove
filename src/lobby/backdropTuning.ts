/* eslint-disable @typescript-eslint/no-magic-numbers */

/*
 * A hidden panel for trying out how the lobby's backdrop (backdropStage.ts)
 * draws: Ctrl+Alt+Shift+B shows and hides it, in any build. It can hold the
 * choices the backdrop otherwise makes for itself (how often a new picture is
 * drawn, at what resolution, with how many strokes), turn the fading between
 * pictures off, and hold the camera still, and it shows what's chosen and
 * what it costs.
 */

/** What the panel holds; anything left undefined, the backdrop chooses for itself. */
export interface BackdropTuning {
  /** How many refreshes each new picture is spread over. */
  pace?: number | undefined;
  /** Device pixels per CSS pixel. */
  scale?: number | undefined;
  /** The share of still strokes drawn. */
  strokes?: number | undefined;
  /** Whether each new picture fades in over the last, rather than showing as soon as it's done. */
  fade: boolean;
  /** Whether the camera stays where it is. */
  holdCamera: boolean;
}

/** What the backdrop is doing, for the panel to show. */
export interface BackdropReadout {
  /** Refreshes a second, and new pictures a second. */
  refreshes: number;
  pictures: number;
  /** GPU milliseconds per refresh, where the GPU can say. */
  gpu: number | undefined;
  scale: number;
  pace: number;
  strokes: number;
  shot: string;
}

interface Tuner {
  tuning: BackdropTuning;
  readout: () => BackdropReadout;
  /** Applies a changed resolution or share of strokes. */
  refit: () => void;
  next: () => void;
}

const CHOICES = {
  pace: [1, 2, 4, 8],
  scale: [0.25, 0.5, 0.75, 1, 1.5, 2, 3],
  strokes: [1, 0.75, 0.5, 0.4, 0.25],
} as const;

const LABELS: Record<keyof typeof CHOICES, (value: number) => string> = {
  pace: (value) => (value === 1 ? "every refresh" : `every ${String(value)} refreshes`),
  scale: (value) => `${String(value)}×`,
  strokes: (value) => `${String(Math.round(value * 100))}%`,
};

const TITLES: Record<keyof typeof CHOICES, string> = {
  pace: "New picture",
  scale: "Resolution",
  strokes: "Still strokes",
};

function choice(tuner: Tuner, key: keyof typeof CHOICES) {
  const label = document.createElement("label");
  label.textContent = `${TITLES[key]} `;
  const select = document.createElement("select");
  select.append(new Option("auto", ""));
  for (const value of CHOICES[key]) select.append(new Option(LABELS[key](value), String(value)));
  select.value = String(tuner.tuning[key] ?? "");
  select.addEventListener("change", () => {
    tuner.tuning[key] = select.value === "" ? undefined : Number(select.value);
    if (key !== "pace") tuner.refit();
  });
  label.append(select);
  return label;
}

function toggle(tuner: Tuner, key: "fade" | "holdCamera", title: string) {
  const label = document.createElement("label");
  Object.assign(label.style, { display: "flex", alignItems: "center", gap: "6px" });
  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = tuner.tuning[key];
  box.addEventListener("change", () => {
    tuner.tuning[key] = box.checked;
  });
  label.append(box, title);
  return label;
}

function describe(readout: BackdropReadout) {
  const gpu = readout.gpu === undefined ? "–" : readout.gpu.toFixed(1);
  return [
    `${readout.refreshes.toFixed(0)} refreshes/s, ${readout.pictures.toFixed(1)} pictures/s`,
    `GPU ${gpu} ms per refresh`,
    `${LABELS.pace(readout.pace)} at ${String(readout.scale)}×, ${LABELS.strokes(readout.strokes)} still strokes`,
    `shot: ${readout.shot}`,
  ].join("\n");
}

function panel(tuner: Tuner) {
  const root = document.createElement("div");
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Backdrop tuning");
  Object.assign(root.style, {
    position: "fixed",
    insetBlockEnd: "56px",
    insetInlineStart: "12px",
    zIndex: "10000",
    display: "grid",
    gap: "6px",
    padding: "10px 12px",
    font: "12px/1.4 ui-monospace, monospace",
    color: "#f3ead7",
    background: "rgb(10 12 20 / 0.85)",
    border: "1px solid rgb(243 234 215 / 0.25)",
    borderRadius: "8px",
  });
  const readout = document.createElement("pre");
  readout.style.margin = "0";
  const next = document.createElement("button");
  next.type = "button";
  next.textContent = "Next scene";
  next.addEventListener("click", tuner.next);
  root.append(
    choice(tuner, "pace"),
    toggle(tuner, "fade", "Fade between pictures"),
    choice(tuner, "scale"),
    choice(tuner, "strokes"),
    toggle(tuner, "holdCamera", "Hold the camera"),
    next,
    readout,
  );
  const update = () => {
    readout.textContent = describe(tuner.readout());
  };
  update();
  const updating = setInterval(update, 250);
  document.body.append(root);
  return () => {
    clearInterval(updating);
    root.remove();
  };
}

/** Listens for the shortcut that shows and hides the panel; returns what stops listening. */
export function backdropTuner(tuner: Tuner) {
  let close: (() => void) | undefined;
  const shortcut = (event: KeyboardEvent) => {
    if (!(event.ctrlKey && event.altKey && event.shiftKey && event.code === "KeyB")) return;
    event.preventDefault();
    if (close) {
      close();
      close = undefined;
    } else close = panel(tuner);
  };
  globalThis.addEventListener("keydown", shortcut);
  return () => {
    globalThis.removeEventListener("keydown", shortcut);
    close?.();
  };
}
