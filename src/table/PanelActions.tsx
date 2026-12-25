import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

const PanelActionsContext = createContext<{
  target: HTMLDivElement | null;
  setTarget: (target: HTMLDivElement | null) => void;
} | null>(null);
PanelActionsContext.displayName = "PanelActionsContext";

export function PanelActionsProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  const value = useMemo(() => ({ target, setTarget }), [target]);
  return <PanelActionsContext value={value}>{children}</PanelActionsContext>;
}

/**
 * Where a panel's actions go in its title bar. When their labels don't fit
 * beside the title, the slot is marked data-compact: "some" leaves only the
 * main button its label, and "all" shows just the icons (panels.css).
 */
export function PanelActionsSlot() {
  const context = useContext(PanelActionsContext);
  const row = context?.target;
  const slotReference = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const slot = slotReference.current;
    const header = slot?.parentElement;
    if (!slot || !header || !row) return;
    // Measured with the labels showing, then compacted only as far as they overflow.
    const fit = () => {
      slot.removeAttribute("data-compact");
      for (const compact of ["some", "all"]) {
        if (row.offsetWidth <= slot.clientWidth) return;
        slot.dataset["compact"] = compact;
      }
    };
    // The header for the room there is, the row for what's in it.
    const observer = new ResizeObserver(fit);
    observer.observe(header);
    observer.observe(row);
    return () => {
      observer.disconnect();
    };
  }, [row]);
  return (
    <div className="panel-actions" ref={slotReference}>
      <div className="panel-actions-row" ref={context?.setTarget} />
    </div>
  );
}

export function PanelActions({ children }: { children: ReactNode }) {
  const context = useContext(PanelActionsContext);
  return context?.target ? createPortal(children, context.target) : null;
}
