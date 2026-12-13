import type { ReactNode } from "react";
import { useId } from "react";
import navigateTabs from "./tabNavigation";

/**
 * Square folder tabs across the top of a pop-up.
 */
function PopupTabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: readonly { id: T; label: string; content: ReactNode }[];
  value: T;
  onChange: (id: T) => void;
}) {
  const id = useId();
  return (
    <div className="popup-tabbed">
      <div
        className="popup-tabs"
        role="tablist"
        aria-label="Token options"
        aria-orientation="horizontal"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            id={`${id}-tab-${t.id}`}
            aria-controls={`${id}-panel-${t.id}`}
            aria-selected={value === t.id}
            tabIndex={value === t.id ? 0 : -1}
            type="button"
            role="tab"
            className="popup-tab"
            onClick={() => {
              onChange(t.id);
            }}
            onKeyDown={(event) => {
              navigateTabs(event, "horizontal", (index) => {
                const next = tabs[index];
                if (next) onChange(next.id);
              });
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          id={`${id}-panel-${tab.id}`}
          role="tabpanel"
          aria-labelledby={`${id}-tab-${tab.id}`}
          className="popup-tab-panel"
          hidden={tab.id !== value}
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}

export default PopupTabs;
