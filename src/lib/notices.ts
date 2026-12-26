import { store } from "./store";

/*
 * Short messages about something that went wrong or needs attention, shown
 * over whatever's open (ui/Notices.tsx). For what the player would otherwise
 * never know: work that isn't being saved, an import that did nothing.
 */

export interface Notice {
  readonly text: string;
  /** A way to deal with it, offered as a button. */
  readonly action?: { readonly label: string; readonly onChoose: () => void };
}

/** The notices showing, oldest first. */
export const notices = store<readonly Notice[]>([]);

/** Show a notice; one that says the same as one already showing changes nothing. */
export function notify(notice: Notice) {
  if (notices.value.some((n) => n.text === notice.text)) return;
  notices.value = [...notices.value, notice];
}

export function dismissNotice(notice: Notice) {
  notices.value = notices.value.filter((n) => n !== notice);
}
