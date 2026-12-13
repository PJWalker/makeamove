import type { KeyboardEvent } from "react";

/** Move focus and selection within a tab list, without intercepting other keys. */
export default function navigateTabs(
  event: KeyboardEvent<HTMLElement>,
  orientation: "horizontal" | "vertical",
  select: (index: number) => void,
) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const tabs = [
    ...(event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]') ?? []),
  ];
  const index = tabs.indexOf(event.currentTarget);
  let target: number;
  switch (event.key) {
    case orientation === "vertical" ? "ArrowUp" : "ArrowLeft": {
      target = (index - 1 + tabs.length) % tabs.length;
      break;
    }
    case orientation === "vertical" ? "ArrowDown" : "ArrowRight": {
      target = (index + 1) % tabs.length;
      break;
    }
    case "Home": {
      target = 0;
      break;
    }
    case "End": {
      target = tabs.length - 1;
      break;
    }
    default: {
      return;
    }
  }
  event.preventDefault();
  tabs[target]?.focus();
  select(target);
}
