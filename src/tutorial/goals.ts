import type { ToolId } from "../scene/tools";
import type { SceneElement } from "../scene/types";
import type { PieceKey } from "./dungeon";
import { evaluateGoal } from "./goalEval";

/*
 * What a tutorial step asks the player to do, and how to tell they've done
 * it. A goal compares the table as the step began (`before`) with the table
 * now, so it notices the player's own action rather than what was already
 * there.
 */

/** The things the tutorial counts: each kind of scene element, maps with a height map, chat messages, rolls and note pages. */
export type Tally =
  | SceneElement["type"]
  | "character-note"
  | "message"
  | "note"
  | "relief"
  | "roll";

export type Goal =
  | { kind: "elevated"; piece: PieceKey }
  /** Take one of something away. */
  | { kind: "fewer"; of: Tally }
  /** Lock one of the dungeon's pieces in place. */
  | { kind: "locked"; piece: PieceKey }
  /** Make one more of something. */
  | { kind: "more"; of: Tally }
  /** Move one of the dungeon's pieces. */
  | { kind: "moved"; piece: PieceKey }
  /** Open one of the dungeon's doors. */
  | { kind: "opened"; piece: PieceKey }
  /** Nothing to do: the player reads, then presses Next. */
  | { kind: "read" }
  /** Change how one of the dungeon's pieces moves. */
  | { kind: "restyled"; piece: PieceKey }
  /** Tilt the view. */
  | { kind: "tilted" }
  /** Pick a tool. */
  | { kind: "tool"; tool: ToolId }
  /** Turn the board. */
  | { kind: "turned" };

/** Where one of the dungeon's pieces is, whether it's locked, and whether it's open if it's a door. */
export interface PieceState {
  x: number;
  y: number;
  locked: boolean;
  open: boolean;
  /** The height it's been given, or -1 if it's at rest. */
  elevation?: number;
  /** How it moves: walking, flying and so on. */
  moveStyle?: string;
}

/**
 * The table as the tutorial sees it. A tally or piece that's missing isn't
 * known yet (the scene is still loading), which no goal counts as done.
 */
export interface World {
  tool: ToolId;
  /** Whether the view is tilted. */
  tilted: boolean;
  /** How far the board's turned, in radians. */
  boardAngle: number;
  tally: Partial<Record<Tally, number>>;
  pieces: Partial<Record<PieceKey, PieceState>>;
}

function tallySnapshot(goal: Goal, before: World, now: World) {
  if (goal.kind !== "more" && goal.kind !== "fewer") {
    return { hasBeforeTally: false, beforeTally: 0, hasNowTally: false, nowTally: 0 };
  }
  const was = before.tally[goal.of];
  const is = now.tally[goal.of];
  return {
    hasBeforeTally: was !== undefined,
    beforeTally: was ?? 0,
    hasNowTally: is !== undefined,
    nowTally: is ?? 0,
  };
}

function pieceSnapshot(goal: Goal, before: World, now: World) {
  if (!("piece" in goal)) {
    return {
      hasBeforePiece: false,
      beforeX: 0,
      beforeY: 0,
      beforeOpen: false,
      beforeLocked: false,
      beforeElevation: 0,
      beforeStyle: "",
      hasNowPiece: false,
      nowX: 0,
      nowY: 0,
      nowOpen: false,
      nowLocked: false,
      nowElevation: 0,
      nowStyle: "",
    };
  }
  const was = before.pieces[goal.piece];
  const is = now.pieces[goal.piece];
  const empty = { x: 0, y: 0, open: false, locked: false, elevation: 0, moveStyle: "" };
  const beforePiece = was ?? empty;
  const nowPiece = is ?? empty;
  return {
    hasBeforePiece: was !== undefined,
    beforeX: beforePiece.x,
    beforeY: beforePiece.y,
    beforeOpen: beforePiece.open,
    beforeLocked: beforePiece.locked,
    beforeElevation: beforePiece.elevation ?? 0,
    beforeStyle: beforePiece.moveStyle ?? "",
    hasNowPiece: is !== undefined,
    nowX: nowPiece.x,
    nowY: nowPiece.y,
    nowOpen: nowPiece.open,
    nowLocked: nowPiece.locked,
    nowElevation: nowPiece.elevation ?? 0,
    nowStyle: nowPiece.moveStyle ?? "",
  };
}

/** Whether `now` shows the goal done since `before`. */
export function goalMet(goal: Goal, before: World, now: World): boolean {
  return evaluateGoal(goal.kind, {
    toolMatches: goal.kind === "tool" && now.tool === goal.tool,
    beforeTilted: before.tilted,
    nowTilted: now.tilted,
    beforeAngle: before.boardAngle,
    nowAngle: now.boardAngle,
    ...tallySnapshot(goal, before, now),
    ...pieceSnapshot(goal, before, now),
  });
}

/**
 * The world a step started from, with whatever it didn't know yet (a scene
 * that hadn't loaded) filled in from `now`, the first time it's known.
 */
export function rebase(before: World, now: World): World {
  return {
    tool: before.tool,
    tilted: before.tilted,
    boardAngle: before.boardAngle,
    tally: { ...now.tally, ...before.tally },
    pieces: { ...now.pieces, ...before.pieces },
  };
}
