import { expect, test } from "./browser-test";
import {
  createCampaign,
  openCharacters,
  chooseCreationOptions,
  addRelationshipAtDepthThree,
} from "./e2e-helpers";

// Two characters made in full, then two rounds of Depth: longer than most.
test("DW2 PCs forge and advance one shared Bond at mutual Depth three", async ({ page }) => {
  await createCampaign(page, "Bond progression", "dungeon-world-2");
  for (const name of ["Ayla", "Brom"]) {
    await openCharacters(page);
    const creation = page.locator(".sheet-new");
    await expect(creation).toBeVisible();
    await creation.getByRole("textbox", { name: "Name" }).fill(name);
    await chooseCreationOptions(page, creation);
    await creation.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.locator(".sheet-name")).toHaveValue(name);
  }

  await page.getByRole("spinbutton", { name: "Depth with Ayla" }).fill("3");
  await page.locator(".relationship-name").filter({ hasText: "Ayla" }).click();
  await addRelationshipAtDepthThree(page, "Brom");

  await page.getByLabel("Bondmate").selectOption({ label: "Brom" });
  await page.getByLabel("Bond type").selectOption("champions");
  await page.getByRole("button", { name: "Forge Bond" }).click();
  await expect(page.getByText("Champions", { exact: true })).toBeVisible();
  await page.getByText("Bond rules", { exact: true }).click();
  await expect(page.getByText(/One Vision\./)).toBeVisible();
  await expect(page.getByText("One Vision: Starting move")).toBeVisible();

  await addRelationshipAtDepthThree(page, "Brom");
  await page.locator("button.relationship-name").filter({ hasText: "Brom" }).click();
  await addRelationshipAtDepthThree(page, "Ayla");
  await page.locator("button.relationship-name").filter({ hasText: "Ayla" }).click();

  await page.getByLabel("Bondmate").selectOption({ label: "Brom" });
  await page.getByLabel("Bond type").selectOption("champions");
  await page.getByLabel("Advanced move").selectOption({ label: "Return the Favor" });
  await page.getByRole("button", { name: "Reinforce Bond" }).click();
  await page.getByText("Bond rules", { exact: true }).click();
  await expect(page.getByText("Return the Favor: Unlocked")).toBeVisible();
}, 30_000);

test("DW2 character creation establishes a first Relationship", async ({ page }) => {
  await createCampaign(page, "First relationship", "dungeon-world-2");
  for (const name of ["Ayla", "Brom"]) {
    await openCharacters(page);
    const creation = page.locator(".sheet-new");
    await creation.getByRole("textbox", { name: "Name" }).fill(name);
    await chooseCreationOptions(page, creation);
    if (name === "Brom") {
      await expect(
        creation.getByText("Another PC already plays this Class", { exact: false }),
      ).toBeVisible();
      await creation.getByRole("textbox", { name: "Relationship" }).fill("Ayla rescued me");
      await creation.getByLabel("Shared history").selectOption("2");
      await creation.getByRole("combobox", { name: "PC" }).selectOption({ label: "Ayla" });
      await expect(creation.getByRole("button", { name: "Create", exact: true })).toBeEnabled();
    }
    await creation.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.locator(".sheet-name")).toHaveValue(name);
  }

  const relationships = page.getByRole("region", { name: "Relationships" });
  await expect(relationships.getByRole("button", { name: "Ayla" })).toBeVisible();
  await expect(relationships.getByRole("textbox", { name: "How Brom sees Ayla" })).toHaveValue(
    "Ayla rescued me",
  );
  await expect(relationships.getByRole("spinbutton", { name: "Depth with Ayla" })).toHaveValue("2");
});

test("DW2 creation follows the selected class stat prompt", async ({ page }) => {
  await createCampaign(page, "Class stat prompts", "dungeon-world-2");
  await openCharacters(page);
  const creation = page.locator(".sheet-new");
  await creation.getByRole("textbox", { name: "Name" }).fill("Vex");
  await creation.getByRole("textbox", { name: "Pronouns" }).fill("she/her");
  await creation.getByRole("textbox", { name: "Ancestry" }).fill("Elf");
  await creation.getByRole("button", { name: "Class: The Barbarian" }).click();
  await page
    .getByRole("dialog", { name: "Class" })
    .getByRole("option", { name: "The Bard" })
    .click();

  const ancestry = creation.getByRole("textbox", { name: "Ancestry" });
  const hintId = await ancestry.getAttribute("aria-describedby");
  expect(hintId).toBeTruthy();
  await expect(page.locator(`[id="${hintId}"]`)).toContainText(/What makes your art different/);
  await expect(creation.getByText(/Your CHA is \+2/)).toBeVisible();

  const scores = creation.locator(".creation-scores");
  await expect(scores.getByRole("combobox", { name: "CHA" })).toHaveValue("2");
  await scores.getByRole("combobox", { name: "CHA" }).selectOption("0");
  await expect(scores.getByRole("listitem")).toHaveText("CHA must be +2.");
  await expect(creation.getByRole("button", { name: "Create", exact: true })).toBeDisabled();
  await scores.getByRole("combobox", { name: "CHA" }).selectOption("2");
  await scores.getByRole("combobox", { name: "DEX" }).selectOption("-1");
  await scores.getByRole("combobox", { name: "INT" }).selectOption("1");
  await scores.getByRole("combobox", { name: "STR" }).selectOption("1");
  await scores.getByRole("combobox", { name: "WIS" }).selectOption("0");
  await expect(scores.getByRole("listitem")).toHaveCount(0);
  await chooseCreationOptions(page, creation);
  await creation.getByRole("button", { name: "Create", exact: true }).click();
  await expect(
    page
      .getByRole("region", { name: "Stats & conditions" })
      .getByRole("button", { name: "Roll +Charisma" }),
  ).toContainText("+2");
  const identity = page.getByRole("region", { name: "Origins and appearance" });
  await expect(identity.getByRole("textbox", { name: "Pronouns" })).toHaveValue("she/her");
  await expect(identity.getByRole("textbox", { name: "Ancestry" })).toHaveValue("Elf");
  await expect(page.getByRole("region", { name: "Inventory" })).toContainText("A noble's crossbow");
});

test("DW2 Class Change reassigns advancements and preserves campaign progress", async ({
  page,
}) => {
  await createCampaign(page, "Class change", "dungeon-world-2");
  await openCharacters(page);
  const creation = page.locator(".sheet-new");
  await creation.getByRole("textbox", { name: "Name" }).fill("Erinyette");
  await chooseCreationOptions(page, creation);
  await creation.getByRole("button", { name: "Create", exact: true }).click();

  const xp = page.getByRole("group", { name: "XP" });
  const increaseXp = xp.getByRole("button").nth(1);
  for (let mark = 1; mark <= 5; mark++) {
    await increaseXp.click();
    await expect(xp.getByRole("textbox")).toHaveValue(String(mark));
  }
  await page.getByRole("button", { name: "Level Up…", exact: true }).click();
  const firstAdvancement = page.getByRole("dialog", { name: "Erinyette: advancement 2" });
  await firstAdvancement.getByRole("button", { name: /^Advancement 2:/ }).click();
  await page
    .getByRole("dialog", { name: "Advancement 2" })
    .getByRole("option", { name: /Increase a Stat\s*\+1 Dexterity/ })
    .click();
  await firstAdvancement.getByRole("button", { name: "Level Up", exact: true }).click();

  for (let mark = 1; mark <= 5; mark++) await increaseXp.click();
  await page.getByRole("button", { name: "Change Class…", exact: true }).click();
  const change = page.getByRole("dialog", { name: "Erinyette: change Class" });
  await change.getByRole("button", { name: /^New Class:/ }).click();
  await page
    .getByRole("dialog", { name: "New Class" })
    .getByRole("option", { name: "The Bard" })
    .click();
  await change.getByRole("button", { name: /^Advancement 2:/ }).click();
  await page
    .getByRole("dialog", { name: "Advancement 2" })
    .getByRole("option", { name: /Increase a Stat\s*\+1 Dexterity/ })
    .click();
  await change.getByRole("button", { name: "Change Class", exact: true }).click();

  await expect(page.locator(".sheet-name")).toHaveValue("Erinyette");
  await expect(page.getByRole("button", { name: "Class: The Bard" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Level" }).getByRole("textbox")).toHaveValue("2");
  await expect(xp.getByRole("textbox")).toHaveValue("5");
  await expect(page.getByRole("group", { name: "HP" }).getByRole("textbox")).toHaveValue("9");
  await expect(page.getByRole("region", { name: "Treasure & Wealth" })).toContainText("Poor");
});

test("DW2 advancement reveals a source-backed Struggle with its track", async ({ page }) => {
  await createCampaign(page, "Struggle progression", "dungeon-world-2");
  await openCharacters(page);
  const creation = page.locator(".sheet-new");
  await creation.getByRole("textbox", { name: "Name" }).fill("Vex");
  await chooseCreationOptions(page, creation);
  await creation.getByRole("button", { name: "Create", exact: true }).click();

  const xp = page.getByRole("group", { name: "XP" });
  const increaseXp = xp.getByRole("button").nth(1);
  for (let mark = 1; mark <= 5; mark++) {
    await increaseXp.click();
    await expect(xp.getByRole("textbox")).toHaveValue(String(mark));
  }
  await page.getByRole("button", { name: "Level Up…", exact: true }).click();

  const advancement = page.getByRole("dialog", { name: "Vex: advancement 2" });
  await advancement.getByRole("button", { name: /^Advancement 2:/ }).click();
  await page
    .getByRole("dialog", { name: "Advancement 2" })
    .getByRole("option", { name: /Reveal a Struggle\s*Reformed/ })
    .click();
  await advancement.getByRole("button", { name: "Level Up", exact: true }).click();

  const struggle = page.getByRole("region", { name: "Current Struggle" });
  await expect(struggle.getByRole("heading", { name: "Reformed" })).toBeVisible();
  await expect(struggle.getByRole("spinbutton", { name: "Guilt" })).toHaveValue("2");
  await struggle.getByText("Struggle rules", { exact: true }).click();
  await expect(struggle.getByText(/Haunted \(\+-\)/)).toBeVisible();
  await struggle.getByRole("button", { name: "Resolve Struggle" }).click();
  await expect(page.getByRole("group", { name: "Level" }).getByRole("textbox")).toHaveValue("3");
  await expect(page.getByRole("group", { name: "XP" }).getByRole("textbox")).toHaveValue("0");
  await expect(page.getByRole("region", { name: "Current Struggle" })).toHaveCount(0);
});
