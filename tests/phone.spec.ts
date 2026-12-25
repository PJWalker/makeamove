import { expect, test, type Page } from "./browser-test";
import { createCampaign, drag, settled } from "./e2e-helpers";

const PHONE = { width: 375, height: 812 };

async function onPhone(page: Page, name: string, size = PHONE) {
  await page.setViewportSize(size);
  await createCampaign(page, name);
}

const bounds = (page: Page, selector: string) =>
  page.evaluate(() => document.querySelector(selector)!.getBoundingClientRect());

test("on a phone, a floating window fills the screen below the toolbar and stays put", async ({
  page,
}) => {
  await onPhone(page, "Phone windows");
  const notesTab = page.getByRole("tab", { name: "Notes" });
  await notesTab.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Float in a Window" }).click();
  const notesWindow = page.getByRole("region", { name: "Notes" });
  await expect(notesWindow).toBeVisible();
  await settled(page);

  const toolbar = await bounds(page, ".toolbar");
  const box = (await notesWindow.boundingBox())!;
  expect(box.x).toBe(0);
  expect(box.width).toBe(PHONE.width);
  expect(box.y).toBeCloseTo(toolbar.bottom, 0);
  expect(box.y + box.height).toBeCloseTo(PHONE.height, 0);

  // Its title bar doesn't carry it about.
  await drag(page, notesWindow.getByRole("heading", { name: "Notes" }), 200, 600);
  await settled(page);
  expect(await notesWindow.boundingBox()).toEqual(box);
  await expect(notesWindow.locator(".win-resize").first()).toBeHidden();
});

test("on a phone, an open sidebar covers the screen beside its tab strip", async ({ page }) => {
  await onPhone(page, "Phone sidebars", { width: 430, height: 932 });
  const sidebar = page.getByRole("complementary", { name: "Right sidebar" });
  await page.getByRole("tab", { name: /^Chat/ }).click();
  await expect(sidebar).toHaveAttribute("data-open", "true");
  await settled(page);

  const strip = await bounds(page, '.sidebar[data-side="right"] .sidebar-rail-edge');
  const body = (await sidebar.getByRole("tabpanel").boundingBox())!;
  expect(strip.left).toBeCloseTo(0, 0);
  expect(body.x + body.width).toBeCloseTo(430, 0);
  await expect(sidebar.getByRole("separator", { name: "Resize right sidebar" })).toBeHidden();
});

test("on a phone, the toolbar keeps to Select, Pan and the tool in use, with the rest in a menu", async ({
  page,
}) => {
  await onPhone(page, "Phone toolbar");
  const tools = page.getByRole("navigation", { name: "Canvas tools" });
  const shown = () =>
    tools.evaluate(
      (el) =>
        [...el.querySelectorAll("[data-tool]")].filter((tool) => tool.checkVisibility()).length,
    );
  expect(await shown()).toBe(2);

  await page.getByRole("button", { name: "Pan (H)" }).click();
  const oneRow = await bounds(page, ".toolbar");
  expect(oneRow.height).toBeCloseTo((await tools.boundingBox())!.height, 0);

  await page.getByRole("button", { name: "More Tools" }).click();
  await page.getByRole("menu", { name: "More tools" }).getByText("Draw").click();
  await expect.poll(shown).toBe(3);
  await expect(page.locator(".toolbar-options")).toBeVisible();
  expect(await tools.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test("on a phone, what Select picks up is in the Layers panel", async ({ page }) => {
  await onPhone(page, "Phone select");
  await expect(page.getByRole("toolbar", { name: "Selects" })).toBeHidden();
  await page.getByRole("tab", { name: "Layers" }).click();
  await expect(page.getByRole("toolbar", { name: "Selects" })).toBeVisible();
});

test("on a phone, Help fills the screen, and Escape closes it", async ({ page }) => {
  await onPhone(page, "Phone help");
  await page.getByRole("button", { name: "Campaign Menu" }).click();
  await page.getByRole("menuitem", { name: /^Help/ }).click();
  const help = page.getByRole("dialog", { name: "Help" });
  await expect(help).toBeVisible();
  await settled(page);
  expect((await help.boundingBox())!.width).toBe(PHONE.width);
  await expect.poll(() => help.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(help).toBeHidden();
});

test("on a phone held sideways, an open panel is as tall as the screen", async ({ page }) => {
  await onPhone(page, "Phone sideways", { width: 812, height: 375 });
  await page.getByRole("tab", { name: "Notes" }).click();
  await settled(page);
  const panel = (await page
    .getByRole("complementary", { name: "Right sidebar" })
    .getByRole("tabpanel")
    .boundingBox())!;
  expect(panel.height).toBeCloseTo(375, 0);
  // The toolbar stops where the panel starts.
  expect((await bounds(page, ".toolbar")).right).toBeLessThanOrEqual(panel.x + 1);
});
