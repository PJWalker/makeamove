import type * as React from "react";
import type { ReactNode } from "react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { ReadonlyStore, Store } from "../lib/store";
import { IconBack } from "./icons";
import { useQuery } from "./useQuery";

/*
 * A panel that is a list and a detail (characters and their sheets, notes
 * and their pages), shown side by side or one at a time. Side by side, the
 * list's width can be dragged; one at a time, the two levels slide like a
 * navigation stack, with a back bar on the detail. The choice is kept per
 * device, and a panel too narrow for two columns shows one at a time
 * regardless, with the switch disabled.
 */

export type PaneLayoutMode = "split" | "stack";
export type PaneLevel = "detail" | "list";

/** Narrower than this, the list and detail take turns. */
const SPLIT_MIN_W = 381;
const LIST_MIN_W = 100;
/** Room the detail keeps beside the list when the split is dragged. */
const DETAIL_MIN_W = 160;
/** Scrolled more than half under the title and back bars, the name counts as gone. */
const NAME_VIEW: IntersectionObserverInit = { rootMargin: "-100px 0px 0px", threshold: 0.5 };
export interface PaneLayout {
  key: string;
  listWidth: Store<number>;
  chosen: Store<PaneLayoutMode>;
  tooNarrow: Store<boolean>;
  /** What actually shows. */
  mode: ReadonlyStore<PaneLayoutMode>;
  save(): void;
  /** Put the list back to its default width. */
  resetWidth(): void;
  /** The panel's two-pane element, while it's on screen. */
  el: HTMLElement | null;
  /** Record the panel's two-pane element (a ref callback). */
  attach(element: HTMLElement | null): void;
  /** The layout switch for the panel's title bar. */
  Toggle: () => React.JSX.Element;
}

/** The widest the list may be in a panel this wide. */
const maxListWidth = (panelWidth: number) => Math.max(LIST_MIN_W, panelWidth - DETAIL_MIN_W);

const clampListWidth = (width: number, panelWidth: number) =>
  Math.max(LIST_MIN_W, Math.min(maxListWidth(panelWidth), width));

function measureLayout(layout: PaneLayout, width: number) {
  layout.tooNarrow.value = width < SPLIT_MIN_W;
}

function setSplitWidth(layout: PaneLayout, width: number, panelWidth: number) {
  layout.listWidth.value = clampListWidth(width, panelWidth);
}

export function TwoPane({
  layout,
  level,
  list,
  detail,
  title,
  listTitle,
  backLabel,
  onBack,
  resizeLabel,
}: {
  layout: PaneLayout;
  level: PaneLevel;
  /** The list pane. */
  list: ReactNode;
  /** The detail pane, under its back bar. */
  detail: ReactNode;
  /** Named in the back bar. */
  title: string;
  /**
   * Named in the back bar instead while the detail's own name field
   * (data-pane-name) is in view, so the name isn't there twice.
   */
  listTitle?: string;
  backLabel: string;
  onBack: () => void;
  resizeLabel: string;
}) {
  const rootReference = useRef<HTMLDivElement>(null);
  const stopDragRef = useRef<(() => void) | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const [nameShown, setNameShown] = useState(false);
  const listId = useId();
  const [panelWidth, setPanelWidth] = useState(SPLIT_MIN_W);
  const mode = useQuery(layout.mode);
  const listWidth = useQuery(layout.listWidth);
  const width = clampListWidth(listWidth, panelWidth);
  const maxWidth = maxListWidth(panelWidth);
  useEffect(() => {
    const element = rootReference.current;
    if (!element) return;
    const measure = () => {
      setPanelWidth(element.clientWidth);
      measureLayout(layout, element.clientWidth);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(element);
    return () => {
      ro.disconnect();
    };
  }, [layout]);
  // The name field comes and goes with what the detail shows, so look for it afresh each time.
  useEffect(() => {
    const name = detailRef.current?.querySelector("[data-pane-name]");
    if (!listTitle || !name) {
      setNameShown(false);
      return undefined;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setNameShown(entry.isIntersecting);
    }, NAME_VIEW);
    observer.observe(name);
    return () => {
      observer.disconnect();
    };
  }, [listTitle, detail]);
  useLayoutEffect(() => () => stopDragRef.current?.(), [layout, mode]);

  function dragSplit(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || mode !== "split" || stopDragRef.current) return;
    e.preventDefault();
    const split = e.currentTarget;
    const grid = split.parentElement!;
    const { pointerId } = e;
    split.focus();
    const move = (event: PointerEvent) => {
      if (event.pointerId === pointerId)
        layout.listWidth.value = Math.round(
          clampListWidth(event.clientX - grid.getBoundingClientRect().left, grid.clientWidth),
        );
    };
    const finish = (event: PointerEvent) => {
      if (event.pointerId === pointerId) cleanup();
    };
    const cleanup = () => {
      stopDragRef.current = null;
      split.removeEventListener("pointermove", move);
      split.removeEventListener("pointerup", finish);
      split.removeEventListener("pointercancel", finish);
      split.removeEventListener("lostpointercapture", finish);
      window.removeEventListener("blur", cleanup);
      if (split.hasPointerCapture(pointerId)) split.releasePointerCapture(pointerId);
      layout.save();
    };
    split.setPointerCapture(pointerId);
    stopDragRef.current = cleanup;
    split.addEventListener("pointermove", move);
    split.addEventListener("pointerup", finish);
    split.addEventListener("pointercancel", finish);
    split.addEventListener("lostpointercapture", finish);
    window.addEventListener("blur", cleanup);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (mode !== "split" || e.altKey || e.ctrlKey || e.metaKey) return;
    const step = e.shiftKey ? 64 : 16;
    let next: number;
    switch (e.key) {
      case "ArrowLeft": {
        next = width - step;
        break;
      }
      case "ArrowRight": {
        next = width + step;
        break;
      }
      case "Home": {
        next = LIST_MIN_W;
        break;
      }
      case "End": {
        next = maxWidth;
        break;
      }
      case "Enter": {
        e.preventDefault();
        stopDragRef.current?.();
        layout.resetWidth();
        return;
      }
      default: {
        return;
      }
    }
    e.preventDefault();
    stopDragRef.current?.();
    setSplitWidth(layout, next, layout.el?.clientWidth ?? panelWidth);
    layout.save();
  }

  return (
    <div className="panes-root" ref={rootReference}>
      <div
        className="panes"
        ref={(element) => {
          layout.attach(element);
        }}
        data-layout={mode}
        data-level={level}
        // Its own transition name, so two panels can slide at once.
        style={{
          "--list-w": `${String(width)}px`,
          "--pane-vt": `pane-${layout.key}`,
        }}
      >
        <div className="panes-list" id={listId}>
          {list}
        </div>
        <div
          className="panes-split"
          role="separator"
          aria-orientation="vertical"
          aria-label={resizeLabel}
          aria-valuemin={LIST_MIN_W}
          aria-controls={listId}
          aria-valuemax={maxWidth}
          aria-valuenow={width}
          aria-valuetext={`${String(width)}px`}
          tabIndex={mode === "split" ? 0 : -1}
          onPointerDown={dragSplit}
          onKeyDown={onKeyDown}
          onDoubleClick={() => {
            stopDragRef.current?.();
            layout.resetWidth();
          }}
        />
        <div className="panes-detail" ref={detailRef}>
          <div className="panes-back panel-bar">
            <button
              type="button"
              className="panes-back-btn"
              aria-label={backLabel}
              onClick={onBack}
            >
              <IconBack />
            </button>
            <span className="panes-title">{nameShown && listTitle ? listTitle : title}</span>
          </div>
          {detail}
        </div>
      </div>
    </div>
  );
}
