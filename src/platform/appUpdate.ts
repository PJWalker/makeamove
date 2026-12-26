import { notify } from "../lib/notices";

/**
 * Say so when a newer version of the app takes over while this page is open:
 * parts of the old one that haven't loaded yet may be gone. A page that had no
 * version before this one is only being set up to work offline.
 */
export default function watchForUpdates() {
  // Absent outside secure contexts, whatever the types say.
  const workers = navigator.serviceWorker as ServiceWorkerContainer | undefined;
  if (!workers?.controller) return;
  workers.addEventListener("controllerchange", () => {
    notify({
      text: "Make a Move has been updated.",
      action: {
        label: "Reload",
        onChoose: () => {
          location.reload();
        },
      },
    });
  });
}
