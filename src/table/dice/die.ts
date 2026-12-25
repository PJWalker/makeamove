import { Quaternion, Vector3 } from "@pixi/3d";
import { chipModel, dieModel, paint, resolveColour } from "./painter";
import type { ChipModel, Model } from "./painter";
import type { DieHull, DiePose, DieThrow, DieTray } from "./physics";
import { CHIP_FACES, chipHull, firstLabelFor, labelOnFace, SCALE, shapeFor, SLOT } from "./shapes";
import { simulateDiceInWorker, warmDice } from "./simulation";
import { centreOf, glideTrack, lyingAt, rollTrack, struck } from "./tracks";
import { atRest, carried, lifted, lowered, released } from "./dieView";
import type { DieView } from "./dieView";
import type { DieLook, Point, Pose, Track } from "./types";

/*
 * A die: one canvas, in its slot, for as long as the slot is there. At rest it's
 * drawn in its slot; while it moves, the same canvas is lifted into the top layer
 * and carried over the page, and lowered back into its slot when it comes to rest.
 * It plays one motion at a time, and every motion ends with it at rest in its slot.
 */

/** Radians per second a tumbling die turns, and how long it takes to settle back. */
const SPIN_SPEED = 12;
const SETTLE_MS = 220;
/** How often a moving chip of many faces flicks to another. */
const FLICK_MS = 70;
/** How much bigger a die is drawn for each unit it's lifted off the table. */
const LIFT_GROWTH = 0.05;
const MS_PER_SECOND = 1000;

/** A direction picked evenly from all round. */
function randomDirection() {
  const z = 2 * Math.random() - 1;
  const a = 2 * Math.PI * Math.random();
  const ring = Math.sqrt(1 - z * z);
  return new Vector3(ring * Math.cos(a), ring * Math.sin(a), z);
}

const dice = new WeakMap<HTMLCanvasElement, Die>();
/** The die drawn in `canvas`, if any. */
export const dieOf = (canvas: HTMLCanvasElement) => dice.get(canvas);

export class Die {
  private readonly colour: string;
  /** The label on its first face (a chip's front), which sets how all its faces are labelled. */
  private first: number;
  private model: ChipModel | Model;
  /** The face a chip shows, while it flicks through them. */
  private flicked: number;
  private flickedAt = 0;
  /** How it lies at rest. */
  private readonly rotation: Quaternion;
  private motion: { stop: () => void } | undefined;
  /** A copy of its canvas, in a copy of its tray carried over the page: it's drawn there instead. */
  private carriedIn: HTMLCanvasElement | undefined;
  /** Where it's seen: always exactly one place (dieView.ts). */
  private view: DieView = atRest();
  private disposed = false;

  /** A die drawn in `canvas`, which must sit in the die's slot, in the document. */
  constructor(
    readonly canvas: HTMLCanvasElement,
    private look: DieLook,
  ) {
    canvas.popover = "manual";
    this.colour = resolveColour(look.colour, this.slot);
    this.rotation = look.form === "chip" ? new Quaternion() : shapeFor(look.sides).rest.clone();
    this.first = look.shown;
    this.flicked = look.shown;
    this.model = this.build();
    dice.set(canvas, this);
    void warmDice();
  }

  get slot(): HTMLElement {
    return this.canvas.parentElement ?? this.canvas;
  }
  get alive() {
    return !this.disposed && this.canvas.isConnected;
  }
  get hull(): DieHull {
    return this.look.form === "chip" ? chipHull : shapeFor(this.look.sides).hull;
  }
  /** How it lies at rest. */
  get restingRotation() {
    return this.rotation.clone();
  }
  get moving() {
    return Boolean(this.motion);
  }

  /** A chip of more sides than it has faces, which flicks through them as it rolls and shows the same on both. */
  private get flicks() {
    return this.look.form === "chip" && this.look.sides > CHIP_FACES.length;
  }

  private build() {
    const { look, first, colour } = this;
    if (look.form === "die") return dieModel(look, first, colour);
    if (this.flicks) return chipModel(look.label(look.shown), look.label(look.shown), colour);
    return chipModel(look.label(first), look.label(labelOnFace(first, 1, look.sides)), colour);
  }

  /** Labels the die so that, lying as `rotation` turns it, it shows the face it rolled. */
  private numberFor(rotation: Quaternion) {
    if (this.flicks) return;
    const faces =
      this.look.form === "chip"
        ? CHIP_FACES
        : shapeFor(this.look.sides).faces.map((face) => face.normal);
    const first = firstLabelFor(faces, this.look, rotation);
    if (first === this.first) return;
    this.model.dispose();
    this.first = first;
    this.model = this.build();
  }

  private draw(rotation: Quaternion, into = this.canvas) {
    paint(this.model.node, rotation, into);
  }

  /**
   * A chip of many faces, `ms` into a motion, flicks to another face every
   * FLICK_MS; with no `ms`, at rest, it shows the face it rolled.
   */
  private flick(ms?: number) {
    const { model, look } = this;
    if (!this.flicks || !("show" in model)) return;
    let face = look.shown;
    if (ms !== undefined) {
      const step = Math.floor(ms / FLICK_MS);
      if (step === this.flickedAt) return;
      this.flickedAt = step;
      face = (this.flicked + 1 + Math.floor(Math.random() * (look.sides - 1))) % look.sides;
    }
    if (face === this.flicked) return;
    this.flicked = face;
    model.show(look.label(face));
  }

  /** Into the top layer, over everything on the page, free of its slot. */
  private lift() {
    if (this.canvas.isConnected && !this.canvas.matches(":popover-open")) this.canvas.showPopover();
  }

  private place({ x, y, lift }: Pose) {
    const copy = this.carriedIn;
    if (copy?.parentElement) {
      // Its tray is being carried: it moves with the copy of its tray.
      const here = centreOf(this.slot);
      const there = centreOf(copy.parentElement);
      x += there.x - here.x;
      y += there.y - here.y;
    }
    const [left, top, scale] = [x - SLOT / 2, y - SLOT / 2, 1 + lift * LIFT_GROWTH].map(String);
    this.canvas.style.transform = `translate(${left}px, ${top}px) scale(${scale})`;
    this.canvas.style.setProperty("--lift", String(lift));
  }

  /** Seen where `next` says: lifted or in its slot, and in the carried copy or not. */
  private show(next: DieView) {
    this.view = next;
    if (next.lifted) this.lift();
    else this.lower();
    if (!this.carriedIn) return;
    if (next.copyShown) this.carriedIn.style.removeProperty("visibility");
    else this.carriedIn.style.visibility = "hidden";
  }

  /** Back into its slot. */
  private lower() {
    if (this.canvas.matches(":popover-open")) this.canvas.hidePopover();
    this.canvas.style.removeProperty("transform");
    this.canvas.style.removeProperty("--lift");
  }

  /** Ends any motion, leaving it at rest in its slot. */
  private stop() {
    this.motion?.stop();
  }

  /** Draws it at rest in its slot. */
  rest() {
    this.stop();
    this.draw(this.rotation);
  }

  /**
   * Plays `track`, from `delay` ms after now, to rest lying as `final` turns it;
   * until then it stays as it was. A chip flicks through its faces from `tumbling`
   * ms after now. Settles when it's at rest, or stopped.
   */
  play(
    track: Track,
    final: Quaternion,
    { delay = 0, tumbling = delay }: { delay?: number; tumbling?: number } = {},
  ): Promise<void> {
    this.stop();
    if (!this.alive) return Promise.resolve();
    this.numberFor(final);
    return new Promise((resolve) => {
      let frame = 0;
      let start: number | undefined;
      const stop = () => {
        cancelAnimationFrame(frame);
        this.motion = undefined;
        this.show(lowered(this.view));
        this.rotation.copyFrom(final);
        if (!this.disposed) {
          this.flick();
          this.draw(this.rotation);
          if (this.carriedIn) this.draw(this.rotation, this.carriedIn);
        }
        resolve();
      };
      this.motion = { stop };
      let firstDrawn: number | undefined;
      let playing = false;
      const tick = (now: number) => {
        start ??= now;
        // However long its first frame took to reach the screen (the renderer may have just started), the motion plays out from there.
        if (firstDrawn !== undefined && !playing) {
          start += now - firstDrawn;
          playing = true;
        }
        const ms = now - start;
        if (!this.alive) {
          stop();
          return;
        }
        if (ms >= delay) {
          const { pose, done } = track(ms);
          if (done) {
            // Lowered from where its motion ends, however many frames were dropped on the way.
            this.place(pose);
            stop();
            return;
          }
          if (!this.view.lifted) this.show(lifted(this.view));
          this.place(pose);
          if (ms >= tumbling) this.flick(ms - tumbling);
          this.draw(pose.rotation);
          firstDrawn ??= now;
        }
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
  }

  /**
   * While its tray is carried, as a copy of it, over the page: a die still moving
   * moves with the copy, and comes to rest in it. The returned function ends that.
   */
  carry(copy: HTMLCanvasElement): () => void {
    this.carriedIn = copy;
    // The copy was made of the canvas as it was, wherever it had been carried to.
    copy.style.removeProperty("transform");
    copy.style.removeProperty("--lift");
    // A die that's flying stays flying; one that hasn't taken off yet (still
    // waiting out its delay) is seen at rest in the copy until it does.
    this.show(carried(this.view));
    return () => {
      if (this.carriedIn !== copy) return;
      this.show(released(this.view));
      this.carriedIn = undefined;
    };
  }

  /** Thrown from `from` into its slot, with the other dice thrown into its tray now. */
  throwIn(from: Point, delay: number, seed: string) {
    return throwDie(this, { from, delay, seed });
  }

  /** Rolled where it lies, showing face `shown` once it stops, as its tray moves at `trayVelocity` px/s. */
  rollInPlace(shown: number, seed: string, delay: number, trayVelocity: Point) {
    this.look = { ...this.look, shown };
    return throwDie(this, { delay, seed, trayVelocity });
  }

  /** Carried, at rest, from `from` into its slot. */
  glideIn(from: Point, delay: number) {
    return this.play(glideTrack(this.slot, from, delay, this.rotation.clone()), this.rotation, {
      delay,
    });
  }

  /**
   * Tumbles the die where it is, drawn into `into` (its own canvas, or a copy
   * of it); the returned function settles it back to rest.
   */
  tumble(into = this.canvas): () => void {
    const rest = this.rotation.clone();
    const rotation = rest.clone();
    const axis = randomDirection();
    const spin = new Quaternion();
    let settling: { start: number; from: Quaternion } | undefined;
    const start = performance.now();
    let last = start;
    const tick = (now: number) => {
      const turn = (SPIN_SPEED * (now - last)) / MS_PER_SECOND;
      last = now;
      const t = settling ? Math.min(1, (now - settling.start) / SETTLE_MS) : 0;
      if (settling) settling.from.slerp(rest, (1 - Math.cos(Math.PI * t)) / 2, rotation);
      else rotation.premultiply(spin.setFromAxisAngle(axis, turn));
      this.flick(settling ? undefined : now - start);
      if (!this.disposed) this.draw(rotation, into);
      if (t < 1 && into.isConnected) frame = requestAnimationFrame(tick);
    };
    let frame = requestAnimationFrame(tick);
    return () => {
      if (!into.isConnected) cancelAnimationFrame(frame);
      settling ??= { start: performance.now(), from: rotation.clone() };
    };
  }

  dispose() {
    this.disposed = true;
    this.stop();
    this.model.dispose();
    dice.delete(this.canvas);
  }
}

/*
 * Rolls: the dice thrown into a tray in the same task are rolled together,
 * knocking into each other, and each comes to rest in its own slot. The roll is
 * worked out in the tray's own frame, so the dice follow the tray as it moves.
 */

interface Throw {
  die: Die;
  seed: string;
  delay: number;
  /** Thrown from here, over the tray's edge; else rolled where it lies as the tray moves this fast. */
  from?: Point;
  trayVelocity?: Point;
  settle: (landed: Promise<void>) => void;
}

const pending = new Map<HTMLElement, Throw[]>();
/** Each tray's latest roll, so the next one there waits until its dice are moving. */
const rolling = new WeakMap<HTMLElement, Promise<void>>();

function throwDie(
  die: Die,
  options: { seed: string; delay: number } & ({ from: Point } | { trayVelocity: Point }),
): Promise<void> {
  return new Promise((settle) => {
    const tray = die.slot.closest<HTMLElement>(".roll-card") ?? die.slot;
    if (pending.size === 0) queueMicrotask(rollPending);
    pending.set(tray, [...(pending.get(tray) ?? []), { die, ...options, settle }]);
  });
}

function rollPending() {
  const batches = [...pending];
  pending.clear();
  for (const [tray, all] of batches) {
    for (const gone of all) if (!gone.die.alive) gone.settle(Promise.resolve());
    const throws = all.filter(({ die }) => die.alive);
    if (throws.length > 0)
      rolling.set(
        tray,
        (rolling.get(tray) ?? Promise.resolve()).then(() => roll(tray, throws)),
      );
  }
}

/** The dice lying still in `tray` that aren't being thrown. */
function lyingIn(tray: HTMLElement, throws: Throw[]) {
  return [...tray.querySelectorAll<HTMLCanvasElement>(".die-canvas")].flatMap((canvas) => {
    const die = dieOf(canvas);
    return die?.alive && !die.moving && !throws.some((thrown) => thrown.die === die) ? [die] : [];
  });
}

/** The roll of `throws` among the dice `lying` in `tray`, in the tray's own frame, for the physics. */
function inTrayFrame(tray: HTMLElement, throws: Throw[], lying: Die[]): [DieTray, DieThrow[]] {
  const box = tray.getBoundingClientRect();
  const inTray = ({ x, y }: Point) => ({ x: (x - box.left) / SCALE, y: (y - box.top) / SCALE });
  return [
    { left: 0, top: 0, right: box.width / SCALE, bottom: box.height / SCALE },
    [
      ...throws.map(({ die, seed, delay, trayVelocity }) => {
        const target = inTray(centreOf(die.slot));
        return {
          hull: die.hull,
          seed,
          delay,
          target,
          ...(trayVelocity
            ? {
                state: struck(
                  die.hull,
                  die.restingRotation,
                  target,
                  trayVelocity,
                  box.height / SCALE,
                ),
              }
            : {}),
        };
      }),
      ...lying.map((die) => {
        const target = inTray(centreOf(die.slot));
        return {
          hull: die.hull,
          seed: "",
          target,
          heavy: true,
          state: lyingAt(die.hull, die.restingRotation, target),
        };
      }),
    ],
  ];
}

/**
 * Rolls `throws` into `tray`, among the dice lying still there: those are knocked
 * about by the rolling dice, but keep the faces they show.
 */
async function roll(tray: HTMLElement, throws: Throw[]) {
  const lying = lyingIn(tray, throws);
  let frames: DiePose[][] | undefined;
  try {
    frames = await simulateDiceInWorker(...inTrayFrame(tray, throws, lying));
  } catch (error) {
    console.error("The dice couldn't be rolled; they're shown at rest.", error);
  }
  for (const [index, { die, delay, from, settle }] of throws.entries()) {
    const poses = frames?.[index];
    // Gone while the roll was worked out.
    if (!die.alive) {
      settle(Promise.resolve());
      continue;
    }
    if (!poses) {
      die.rest();
      settle(Promise.resolve());
      continue;
    }
    const { x, y, z, w } = poses.at(-1)!.quaternion;
    const track = rollTrack(poses, tray, die.slot, delay, from);
    // A die thrown in appears as it's thrown; one in the tray is shown from the start, as it may be knocked before it's struck.
    settle(
      die.play(track, new Quaternion(x, y, z, w), { delay: from ? delay : 0, tumbling: delay }),
    );
  }
  for (const [index, die] of lying.entries()) {
    const poses = frames?.[throws.length + index];
    if (poses && die.alive) void die.play(rollTrack(poses, tray, die.slot, 0), die.restingRotation);
  }
}
