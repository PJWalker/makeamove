import { expect, test } from "./browser-test";
import { createCampaign, drag, settled } from "./e2e-helpers";
import { createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import PopupTabs from "../src/ui/PopupTabs";

test("rapid panel changes settle on the last selected panel", async ({ page }) => {
  await createCampaign(page, "Panel transitions");
  const notes = page.getByRole("tab", { name: "Notes" });
  const chat = page.getByRole("tab", { name: /^Chat/ });

  await settled(page);
  // Start with the sidebar open, so each click switches panels by view transition.
  if ((await chat.getAttribute("aria-selected")) !== "true") await chat.click();
  await expect(chat).toHaveAttribute("aria-selected", "true");
  await page.addStyleTag({
    content: `
      ::view-transition-group(*),
      ::view-transition-old(*),
      ::view-transition-new(*) {
        animation-duration: 5s !important;
      }
    `,
  });
  await notes.click();
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .some(
        (animation) =>
          animation.effect instanceof KeyframeEffect &&
          animation.effect.pseudoElement?.startsWith("::view-transition"),
      ),
  );
  await chat.click({ timeout: 1000 });
  await notes.click({ timeout: 1000 });
  await chat.click({ timeout: 1000 });
  await notes.click({ timeout: 1000 });

  await expect(notes).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("No pages yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "New Page" })).toBeVisible();
});

test("panel creation actions share the title bar when docked and floating", async ({ page }) => {
  await createCampaign(page, "Inline panel actions", "dnd-5.5e");
  for (const [title, actions] of [
    ["Characters", ["New", "New Folder"]],
    ["Scenes", ["New Scene", "New Folder"]],
    ["Notes", ["New Page", "New GM Page", "New Folder"]],
    ["Items", ["New Gear", "New Move"]],
    ["Combat", ["Roll for NPCs", "Start"]],
  ] as const) {
    const tab = page.getByRole("tab", { name: title, exact: true });
    if ((await tab.getAttribute("aria-selected")) !== "true") await tab.click();
    // The panel takes clicks once the switch's transition is over.
    await settled(page);
    const header = page.locator(".sidebar-panel > .panel-header").filter({
      has: page.getByRole("heading", { name: title, exact: true }),
    });
    for (const action of actions) {
      await expect(header.getByRole("button", { name: action, exact: true })).toBeVisible();
    }
    if (actions.some((action) => action === "New Folder")) {
      await header.getByRole("button", { name: "New Folder", exact: true }).click();
      const panel = page.locator(".sidebar-panel").filter({ has: header });
      const folderName = panel.getByRole("textbox", { name: "Folder name" });
      await expect(folderName).toBeFocused();
      await expect(folderName).toHaveValue("Untitled folder");
      await expect(header.getByRole("button", { name: "New Folder", exact: true })).toBeVisible();
      await folderName.fill(`${title} folder`);
      await folderName.press("Enter");
      await expect(folderName).toHaveCount(0);
      await expect(
        panel.locator(".list-group").filter({ hasText: `${title} folder` }),
      ).toBeVisible();
    }
  }

  const itemsTab = page.getByRole("tab", { name: "Items", exact: true });
  if ((await itemsTab.getAttribute("aria-selected")) !== "true") await itemsTab.click();
  await page.getByRole("button", { name: "New Gear", exact: true }).click();
  const gearDialog = page.getByRole("dialog", { name: "New Gear", exact: true });
  await expect(gearDialog).toBeVisible();
  await expect(
    page.locator(".panel-actions").getByRole("button", { name: "New Gear" }),
  ).toBeVisible();
  await gearDialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(gearDialog).toHaveCount(0);
  await page.getByRole("tab", { name: "Items", exact: true }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Float in a Window" }).click();
  await settled(page);
  const itemsWindow = page.getByRole("region", { name: "Items", exact: true });
  const header = itemsWindow.locator(".panel-header");
  const title = header.getByRole("heading", { name: "Items", exact: true });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    for (const action of ["New Gear", "New Move"]) {
      const button = header.getByRole("button", { name: action, exact: true });
      await expect(button).toBeVisible();
      const titleBox = (await title.boundingBox())!;
      const buttonBox = (await button.boundingBox())!;
      expect(buttonBox.x).toBeGreaterThanOrEqual(titleBox.x + titleBox.width);
      expect(buttonBox.y).toBeLessThan(titleBox.y + titleBox.height);
      expect(buttonBox.y + buttonBox.height).toBeGreaterThan(titleBox.y);
    }
  }
  await header.getByRole("button", { name: "New Move", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "New Move", exact: true })).toBeVisible();
  await expect(itemsWindow).toHaveAttribute("data-rolled", "false");
});

test("a panel can be floated and docked on the other sidebar", async ({ page }) => {
  await createCampaign(page, "Window movement");
  const notesTab = page.getByRole("tab", { name: "Notes" });
  await notesTab.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Float in a Window" }).click();
  const notesWindow = page.getByRole("region", { name: "Notes" });
  await expect(notesWindow).toBeVisible();
  await expect(notesTab).toHaveCount(0);
  // The window takes clicks once its opening transition is over.
  await settled(page);

  const title = notesWindow.getByRole("heading", { name: "Notes" });
  const leftSidebar = page.getByRole("complementary", { name: "Left sidebar" });
  const leftTab = page.getByRole("tab", { name: "Scenes" });
  const leftTabBounds = await leftTab.boundingBox();
  expect(leftTabBounds).not.toBeNull();
  await drag(
    page,
    title,
    leftTabBounds!.x + leftTabBounds!.width / 2,
    leftTabBounds!.y + leftTabBounds!.height / 2,
  );

  await expect(notesWindow).toHaveCount(0);
  await expect(leftSidebar.getByRole("tab", { name: "Notes" })).toBeVisible();
});

test("a floating panel can be rolled up and restored", async ({ page }) => {
  await createCampaign(page, "Window animation");
  await page.getByRole("tab", { name: "Notes" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Float in a Window" }).click();

  const notesWindow = page.getByRole("region", { name: "Notes" });
  const title = notesWindow.getByRole("heading", { name: "Notes" });
  const newPage = notesWindow.getByRole("button", { name: "New Page" });
  await expect(newPage).toBeVisible();
  await settled(page);
  await title.dblclick();
  await expect(newPage).toBeHidden();
  await title.dblclick();
  await expect(newPage).toBeVisible();
});

test("popup tabs retain labelled panels while switching with the keyboard", async ({ page }) => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  function Example() {
    const [value, setValue] = useState("character");
    return createElement(PopupTabs, {
      tabs: [
        { id: "character", label: "Character", content: "Character options" },
        { id: "token", label: "Token", content: "Token options" },
      ],
      value,
      onChange: setValue,
    });
  }
  try {
    root.render(createElement(Example));
    const character = page.getByRole("tab", { name: "Character" });
    const token = page.getByRole("tab", { name: "Token" });
    await expect(character).toHaveAttribute("aria-selected", "true");
    await character.press("ArrowLeft");
    await expect(token).toHaveAttribute("aria-selected", "true");
    await expect(token).toBeFocused();
    expect(
      [...host.querySelectorAll('[role="tab"]')].every((tab) => {
        const panel = document.getElementById(tab.getAttribute("aria-controls") ?? "");
        return panel?.getAttribute("aria-labelledby") === tab.id;
      }),
    ).toBe(true);
  } finally {
    root.unmount();
    host.remove();
  }
});

test("sidebar tabs support roving keyboard focus and label their panels", async ({ page }) => {
  await createCampaign(page, "Keyboard tabs");
  const sidebar = page.getByRole("complementary", { name: "Right sidebar" });
  const first = sidebar.getByRole("tab").first();
  const last = sidebar.getByRole("tab").last();
  await first.press("Home");
  await expect(first).toHaveAttribute("aria-selected", "true");
  await first.press("ArrowUp");
  await expect(last).toBeFocused();
  await expect(last).toHaveAttribute("aria-selected", "true");
  await expect(last).toHaveAttribute("tabindex", "0");
  await expect(first).toHaveAttribute("tabindex", "-1");
  await last.press("ArrowDown");
  await expect(first).toBeFocused();
  await expect(first).toHaveAttribute("aria-selected", "true");
  expect(
    await sidebar.evaluate((element) =>
      [...element.querySelectorAll('[role="tab"]')].every((tab) => {
        const panel = document.getElementById(tab.getAttribute("aria-controls") ?? "");
        return panel?.getAttribute("aria-labelledby") === tab.id;
      }),
    ),
  ).toBe(true);
});

test("the list splitter supports keyboard bounds and cancels interrupted drags", async ({
  page,
}) => {
  await createCampaign(page, "Splitter keyboard");
  const sidebar = page.getByRole("complementary", { name: "Left sidebar" });
  const handle = sidebar.getByRole("separator", { name: "Resize left sidebar" });
  await handle.focus();
  await handle.press("Shift+ArrowRight");
  await handle.press("Shift+ArrowRight");
  const characters = sidebar.getByRole("tab", { name: "Characters" });
  if ((await characters.getAttribute("aria-selected")) !== "true") await characters.click();
  await settled(page);
  const splitter = sidebar.getByRole("separator", { name: "Resize character list" });
  await expect(splitter).toBeVisible();
  await splitter.focus();
  await splitter.press("ArrowRight");
  await expect(splitter).toHaveAttribute("aria-valuenow", "216");
  await splitter.press("Shift+ArrowLeft");
  await expect(splitter).toHaveAttribute("aria-valuenow", "152");
  await splitter.press("Home");
  await expect(splitter).toHaveAttribute("aria-valuenow", "100");
  await splitter.press("End");
  await expect(splitter).toHaveAttribute(
    "aria-valuenow",
    (await splitter.getAttribute("aria-valuemax"))!,
  );
  await splitter.press("Enter");
  await expect(splitter).toHaveAttribute("aria-valuenow", "200");
  await settled(page);
  const bounds = (await splitter.boundingBox())!;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(bounds.x + bounds.width / 2, y);
  await page.mouse.down();
  await splitter.evaluate((element) => {
    const x = element.getBoundingClientRect().left;
    element.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: x + 30 }));
  });
  await expect
    .poll(async () => Number(await splitter.getAttribute("aria-valuenow")))
    .toBeGreaterThan(200);
  const width = await splitter.getAttribute("aria-valuenow");
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await splitter.evaluate((element) => {
    element.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 600 }));
  });
  await page.mouse.up();
  await expect(splitter).toHaveAttribute("aria-valuenow", width!);
}, 30000);

test("a sidebar resizes from its tab strip's edge by pointer and keyboard", async ({ page }) => {
  await createCampaign(page, "Sidebar resizing");
  const sidebar = page.getByRole("complementary", { name: "Right sidebar" });
  const body = sidebar.getByRole("tabpanel");
  const handle = sidebar.getByRole("separator", { name: "Resize right sidebar" });
  const chatTab = sidebar.getByRole("tab", { name: /^Chat/ });
  await expect(sidebar).toHaveAttribute("data-open", "true");
  await expect(handle).toHaveAttribute("aria-valuenow", "340");
  const width = async () => (await body.boundingBox())!.width;
  expect(await width()).toBeCloseTo(340, 0);

  // Dragging the strip's outer edge widens the sidebar by the distance moved,
  // once the view transitions have settled (they take over hit-testing).
  await settled(page);
  const edge = (await handle.boundingBox())!;
  const x = edge.x + edge.width / 2;
  const y = edge.y + edge.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 60, y, { steps: 6 });
  await expect(page.locator("html")).toHaveClass(/is-dragging/);
  await page.mouse.up();
  await expect(page.locator("html")).not.toHaveClass(/is-dragging/);
  await expect(handle).toHaveAttribute("aria-valuenow", "400");
  expect(await width()).toBeCloseTo(400, 0);

  // An interrupted drag ends cleanly.
  await page.mouse.move(x - 60, y);
  await page.mouse.down();
  await page.mouse.move(x - 70, y);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect(page.locator("html")).not.toHaveClass(/is-dragging/);
  await page.mouse.move(x - 200, y);
  await page.mouse.up();
  await expect(handle).toHaveAttribute("aria-valuenow", "410");

  // The keyboard: arrows step, Shift steps further, Home shuts, Enter resets.
  await handle.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(handle).toHaveAttribute("aria-valuenow", "426");
  await page.keyboard.press("Shift+ArrowRight");
  await expect(handle).toHaveAttribute("aria-valuenow", "362");
  await page.keyboard.press("Home");
  await expect(sidebar).toHaveAttribute("data-open", "false");
  await expect(handle).toHaveAttribute("aria-valuetext", "Collapsed");
  await page.keyboard.press("ArrowLeft");
  await expect(sidebar).toHaveAttribute("data-open", "true");
  await expect(handle).toHaveAttribute("aria-valuenow", "362");
  await page.keyboard.press("Enter");
  await expect(handle).toHaveAttribute("aria-valuenow", "340");

  // The width is kept across a reload.
  await page.keyboard.press("End");
  const max = await handle.getAttribute("aria-valuemax");
  await expect(handle).toHaveAttribute("aria-valuenow", max!);
  await page.reload();
  await expect(handle).toHaveAttribute("aria-valuenow", max!);

  // The tabs still select and collapse the sidebar on click.
  await chatTab.click();
  await expect(sidebar).toHaveAttribute("data-open", "false");
  await chatTab.click();
  await expect(sidebar).toHaveAttribute("data-open", "true");
  await expect(chatTab).toHaveAttribute("aria-selected", "true");

  // A shut sidebar can be dragged back open from the strip's edge.
  await chatTab.click();
  await expect(sidebar).toHaveAttribute("data-open", "false");
  await settled(page);
  const shut = (await handle.boundingBox())!;
  const shutX = shut.x + shut.width / 2;
  const shutY = shut.y + shut.height / 2;
  await page.mouse.move(shutX, shutY);
  await page.mouse.down();
  await page.mouse.move(shutX - 300, shutY, { steps: 8 });
  await page.mouse.up();
  await expect(sidebar).toHaveAttribute("data-open", "true");
  await expect(handle).toHaveAttribute("aria-valuenow", "300");
});
