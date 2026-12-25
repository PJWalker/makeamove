import { expect, test } from "./browser-test";
import {
  createCampaign,
  openCharacters,
  chooseCreationOptions,
  drag,
  settled,
} from "./e2e-helpers";

test("DW2 Treasure boxes advance Wealth tiers", async ({ page }) => {
  await createCampaign(page, "Wealth track", "dungeon-world-2");
  await openCharacters(page);
  const creation = page.locator(".sheet-new");
  await creation.getByRole("textbox", { name: "Name" }).fill("Slick");
  await chooseCreationOptions(page, creation);
  await creation.getByRole("button", { name: "Create", exact: true }).click();

  const wealth = page.getByRole("region", { name: "Treasure & Wealth" });
  await expect(wealth).toContainText("Poor");
  const treasure = wealth.getByRole("group", { name: "Treasure" });
  await expect(treasure.getByRole("textbox")).toHaveValue("4");
  const gain = treasure.getByRole("button").nth(1);
  for (let box = 0; box < 6; box++) await gain.click();
  await expect(wealth).toContainText("Modest");
  await expect(treasure.getByRole("textbox")).toHaveValue("10");
});

test("DW2 Library purchases spend a Treasure box for equal-Wealth gear", async ({ page }) => {
  await createCampaign(page, "Gear purchase", "dungeon-world-2");
  await openCharacters(page);
  const creation = page.locator(".sheet-new");
  await creation.getByRole("textbox", { name: "Name" }).fill("Slick");
  await chooseCreationOptions(page, creation);
  await creation.getByRole("button", { name: "Create", exact: true }).click();

  const libraries = page.getByRole("tab", { name: "Libraries" });
  if ((await libraries.getAttribute("aria-selected")) !== "true") await libraries.click();
  const search = page.getByRole("searchbox", { name: "Search the Libraries" });
  await search.fill("Shortspear");
  await page.getByText("Shortspear", { exact: true }).click();
  await page.getByRole("button", { name: "Purchase", exact: true }).click();

  await expect(
    page
      .getByRole("region", { name: "Treasure & Wealth" })
      .getByRole("group", { name: "Treasure" })
      .getByRole("textbox"),
  ).toHaveValue("3");
  await expect(page.getByRole("region", { name: "Inventory" })).toContainText("Shortspear");
});

test("DW2 magic items are available to GMs as grants, not purchases", async ({ page }) => {
  await createCampaign(page, "Magic item reference", "dungeon-world-2");
  await openCharacters(page);
  const creation = page.locator(".sheet-new");
  await creation.getByRole("textbox", { name: "Name" }).fill("Ayla");
  await chooseCreationOptions(page, creation);
  await creation.getByRole("button", { name: "Create", exact: true }).click();

  await page.getByRole("button", { name: "Find Items in the Libraries…" }).click();
  await page.getByRole("searchbox", { name: "Search the Libraries" }).fill("animated shield");
  await page.getByText("animated shield", { exact: true }).click();
  await page.getByRole("button", { name: "GM grant" }).click();
  await expect(page.getByRole("region", { name: "Inventory" })).toContainText("animated shield");
});

test("DW2 GM Reference searches source NPC guidance", async ({ page }) => {
  await createCampaign(page, "GM Reference", "dungeon-world-2");
  await openCharacters(page);
  const creation = page.locator(".sheet-new");
  await creation.getByRole("textbox", { name: "Name" }).fill("Ayla");
  await chooseCreationOptions(page, creation);
  await creation.getByRole("button", { name: "Create", exact: true }).click();

  await expect(page.getByRole("region", { name: "GM Reference" })).toHaveCount(0);
  await page.getByRole("tab", { name: "Reference" }).click();
  await page.getByRole("searchbox", { name: "Search the Reference" }).fill("Drive");
  await page.getByRole("button", { name: "Major NPCs" }).click();
  const npcs = page.locator(".reference-section").filter({ hasText: "Major NPCs" });
  await expect(npcs).toContainText("A Non-Player Character (NPC)");
  await expect(npcs.locator(".search-hit").first()).toBeVisible();
});

test("DW2 Artifact tracks unlock and expose a wielded move", async ({ page }) => {
  await createCampaign(page, "Artifact progression", "dungeon-world-2");
  await openCharacters(page);
  const creation = page.locator(".sheet-new");
  await creation.getByRole("textbox", { name: "Name" }).fill("Ayla");
  await chooseCreationOptions(page, creation);
  await creation.getByRole("button", { name: "Create", exact: true }).click();

  await page.getByRole("button", { name: "Find Items in the Libraries…" }).click();
  await page
    .getByRole("searchbox", { name: "Search the Libraries" })
    .fill("Alveric’s Soulstealer Blade");
  await page.getByText("Alveric’s Soulstealer Blade", { exact: true }).click();
  await page.getByRole("button", { name: "GM grant" }).click();

  const inventory = page.getByRole("region", { name: "Inventory" });
  const soulstealer = inventory.getByRole("button", { name: "Alveric’s Soulstealer Blade" });
  await soulstealer.click();
  const tracker = page.getByRole("region", { name: "Alveric’s Soulstealer Blade Artifact track" });
  const mark = tracker.getByRole("button", { name: "Mark Trapped Souls" });
  for (let box = 0; box < 4; box++) await mark.click();
  await tracker.getByLabel("Gravity-Defying Menace").check();
  await mark.click();
  await expect(tracker.getByLabel("Trapped Souls progress")).toHaveAttribute("value", "0");
  await expect(tracker).toContainText("Gravity-Defying Menace (unlocked)");
});

test("DW2 potion of healing applies its chosen effect and consumes a use", async ({ page }) => {
  await createCampaign(page, "Healing potion", "dungeon-world-2");
  await openCharacters(page);
  const creation = page.locator(".sheet-new");
  await creation.getByRole("textbox", { name: "Name" }).fill("Ayla");
  await chooseCreationOptions(page, creation);
  await creation.getByRole("button", { name: "Create", exact: true }).click();
  const hp = page.getByRole("group", { name: "HP" });
  const decreaseHp = hp.locator(".counter-btn").first();
  await decreaseHp.click();
  await expect(hp.getByRole("textbox")).toHaveValue("11");
  await decreaseHp.click();
  await expect(hp.getByRole("textbox")).toHaveValue("10");

  await page.getByRole("button", { name: "Find Items in the Libraries…" }).click();
  await page.getByRole("searchbox", { name: "Search the Libraries" }).fill("potion of healing");
  await page.getByText("Potion of healing", { exact: true }).click();
  await page.getByRole("button", { name: "GM grant" }).click();
  const inventory = page.getByRole("region", { name: "Inventory" });
  await inventory.getByRole("button", { name: "Potion of healing" }).click();
  // The newest window: the potion as carried, not its Libraries entry.
  const potion = page.getByRole("dialog", { name: "Potion of healing" }).last();
  await potion.getByLabel("Effect").selectOption("heal");
  await potion.getByRole("button", { name: "Use", exact: true }).click();
  await expect(hp.getByRole("textbox")).toHaveValue("11");
  await expect(inventory).toContainText("0/1 uses");
});

test("DW2 HP shows Bloodied at half or less", async ({ page }) => {
  await createCampaign(page, "Bloodied", "dungeon-world-2");
  await openCharacters(page);
  const creation = page.locator(".sheet-new");
  await creation.getByRole("textbox", { name: "Name" }).fill("Ayla");
  await chooseCreationOptions(page, creation);
  await creation.getByRole("button", { name: "Create", exact: true }).click();
  const hp = page.getByRole("group", { name: "HP" });
  await expect(hp).not.toContainText("Bloodied");
  const decreaseHp = hp.locator(".counter-btn").first();
  for (let i = 0; i < 5; i++) await decreaseHp.click();
  await expect(hp.getByRole("textbox")).toHaveValue("7");
  await expect(hp).not.toContainText("Bloodied");
  await decreaseHp.click();
  await expect(hp.getByRole("textbox")).toHaveValue("6");
  await expect(hp).toContainText("Bloodied");
  await expect(page.getByRole("region", { name: "Combat" })).not.toContainText("Bloodied");
});

test("DW2 sheets reveal a Struggle dragged in from the Libraries", async ({ page }) => {
  await createCampaign(page, "Struggle drop", "dungeon-world-2");
  await openCharacters(page);
  const creation = page.locator(".sheet-new");
  await creation.getByRole("textbox", { name: "Name" }).fill("Vex");
  await chooseCreationOptions(page, creation);
  await creation.getByRole("button", { name: "Create", exact: true }).click();

  const libraries = page.getByRole("tab", { name: "Libraries" });
  if ((await libraries.getAttribute("aria-selected")) !== "true") await libraries.click();
  // The sheet takes drops once the panel switch's transition is over.
  await settled(page);
  await page.getByRole("searchbox", { name: "Search the Libraries" }).fill("Reformed");
  const moves = await page.getByRole("region", { name: "Moves" }).boundingBox();
  if (!moves) throw new Error("The sheet's moves are not shown.");
  await drag(
    page,
    page.getByText("Reformed", { exact: true }),
    moves.x + moves.width / 2,
    moves.y + 10,
  );

  const struggle = page.getByRole("region", { name: "Current Struggle" });
  await expect(struggle.getByRole("heading", { name: "Reformed" })).toBeVisible();
  await expect(struggle.getByRole("spinbutton", { name: "Guilt" })).toHaveValue("2");
});
