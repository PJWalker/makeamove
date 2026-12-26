import { notify } from "../lib/notices";
import { elementsFromClipboard } from "../scene/clipboard";
import type { NewElement } from "../scene/types";

/*
 * The system clipboard, as menus reach it: the keys copy and paste through the
 * browser's own events, but a menu has to ask, and the browser may refuse.
 */

/** Put clipboard HTML on the system clipboard, and whether it got there. */
export async function writeClipboard(html: string | null): Promise<boolean> {
  if (!html) return false;
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }) }),
    ]);
    return true;
  } catch (error) {
    console.error("Couldn't copy to the clipboard", error);
    notify({ text: "The browser didn't allow copying from the menu. Use Ctrl/⌘ + C instead." });
    return false;
  }
}

/** One clipboard item's scene elements, or else its image. */
async function readItem(item: ClipboardItem): Promise<File | NewElement[] | null> {
  if (item.types.includes("text/html")) {
    const html = await item.getType("text/html");
    const copies = elementsFromClipboard(await html.text());
    if (copies) return copies;
  }
  const type = item.types.find((t) => t.startsWith("image/"));
  return type ? new File([await item.getType(type)], "Pasted image", { type }) : null;
}

/** What's on the clipboard: scene elements, or else images; null if the browser won't say. */
export async function readClipboard(): Promise<{
  copies: NewElement[] | undefined;
  images: File[];
} | null> {
  try {
    const items = await navigator.clipboard.read();
    const read = await Promise.all(items.map(async (item) => readItem(item)));
    return {
      copies: read.find((r) => Array.isArray(r)),
      images: read.filter((r) => r instanceof File),
    };
  } catch (error) {
    console.error("Couldn't paste from the clipboard", error);
    notify({ text: "The browser didn't allow pasting from the menu. Use Ctrl/⌘ + V instead." });
    return null;
  }
}
