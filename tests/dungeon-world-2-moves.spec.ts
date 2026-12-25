import { expect, test } from "./browser-test";
import {
  createCampaign,
  openCharacters,
  openSheetMove,
  chooseCreationOptions,
} from "./e2e-helpers";

test("DW2 Comfort or Support disables after use for that PC this session", async ({ page }) => {
  await createCampaign(page, "Session-limited move", "dungeon-world-2");
  await openCharacters(page);
  const creation = page.locator(".sheet-new");
  await creation.getByRole("textbox", { name: "Name" }).fill("Ayla");
  await chooseCreationOptions(page, creation);
  await creation.getByRole("button", { name: "Create", exact: true }).click();

  const move = page.getByRole("button", { name: "Comfort or Support", exact: true });
  await expect(move).toHaveAttribute("aria-disabled", "false");
  await move.click();
  await expect(move).toHaveAttribute("aria-disabled", "true");
});

test("DW2 End the Session awards group XP from affirmative answers", async ({ page }) => {
  await createCampaign(page, "End the Session", "dungeon-world-2");
  await openCharacters(page);
  const creation = page.locator(".sheet-new");
  await creation.getByRole("textbox", { name: "Name" }).fill("Ayla");
  await chooseCreationOptions(page, creation);
  await creation.getByRole("button", { name: "Create", exact: true }).click();

  await openSheetMove(page, "End the Session");
  const session = page.getByRole("region", { name: "End the Session" });
  await session.getByLabel("Did anyone add Depth to their Relationship(s)?").check();
  await session
    .getByLabel("Did we learn something new and important about the world or NPCs?")
    .check();
  await session.getByRole("button", { name: "Award Group XP" }).click();
  await expect(page.getByRole("group", { name: "XP" }).getByRole("textbox")).toHaveValue("2");
  await expect(session.getByRole("button", { name: "Session Ended" })).toBeDisabled();
});

test("DW2 Make Camp restores HP and is limited to once per session", async ({ page }) => {
  await createCampaign(page, "Make Camp", "dungeon-world-2");
  await openCharacters(page);
  const creation = page.locator(".sheet-new");
  await creation.getByRole("textbox", { name: "Name" }).fill("Ayla");
  await chooseCreationOptions(page, creation);
  await creation.getByRole("button", { name: "Create", exact: true }).click();

  const hp = page.getByRole("group", { name: "HP" });
  await hp.getByRole("button", { name: "Decrease HP" }).click();
  await expect(hp.getByRole("textbox")).toHaveValue("11");
  await openSheetMove(page, "Make Camp");
  const camp = page.getByRole("region", { name: "Make Camp" });
  await camp.getByRole("button", { name: "Finish Making Camp" }).click();
  await expect(hp.getByRole("textbox")).toHaveValue("12");
  await expect(camp.getByRole("button", { name: "Camp Completed" })).toBeDisabled();
});

test("DW2 Comfort or Support applies the comforted PC's Depth choice", async ({ page }) => {
  await createCampaign(page, "Comfort or Support", "dungeon-world-2");
  for (const name of ["Ayla", "Brom"]) {
    await openCharacters(page);
    const creation = page.locator(".sheet-new");
    await creation.getByRole("textbox", { name: "Name" }).fill(name);
    await chooseCreationOptions(page, creation);
    await creation.getByRole("button", { name: "Create", exact: true }).click();
  }

  await openSheetMove(page, "Comfort or Support");
  const comfort = page.getByRole("region", { name: "Comfort or Support" });
  await comfort.getByLabel("Comforted PC").selectOption({ label: "Ayla" });
  await comfort.getByLabel("Did you explore, change, or reaffirm a Relationship or Bond?").check();
  await comfort.getByLabel("Benefit").selectOption("gain-depth");
  await comfort.getByRole("button", { name: "Resolve Comfort or Support" }).click();
  await expect(comfort.getByRole("button", { name: "Used This Session" })).toBeDisabled();
  await page
    .getByRole("region", { name: "Relationships" })
    .getByRole("button", { name: "Ayla" })
    .click();
  await expect(page.getByRole("spinbutton", { name: "Depth with Brom" })).toHaveValue("1");
});

test("DW2 Perilous Journey prepares quick pace and its roll modifier", async ({ page }) => {
  await createCampaign(page, "Perilous Journey", "dungeon-world-2");
  for (const name of ["Ayla", "Brom"]) {
    await openCharacters(page);
    const creation = page.locator(".sheet-new");
    await creation.getByRole("textbox", { name: "Name" }).fill(name);
    await chooseCreationOptions(page, creation);
    await creation.getByRole("button", { name: "Create", exact: true }).click();
  }

  await openSheetMove(page, "Undertake a Perilous Journey");
  const journey = page.getByRole("region", { name: "Undertake a Perilous Journey" });
  await journey.getByLabel("Pace").selectOption("quick");
  await journey.getByRole("button", { name: "Prepare Journey" }).click();
  const prompt = page.getByRole("dialog", { name: "Undertake a Perilous Journey (Brom)" });
  await prompt
    .getByRole("radiogroup", { name: "Stat to roll" })
    .getByRole("radio", { name: "STR" })
    .click();
  // The formula is the Roll button's tooltip; quick pace takes 1 off it.
  const roll = prompt.getByRole("button", { name: "Roll", exact: true });
  await expect(roll).toBeVisible();
  expect(await roll.getAttribute("title")).toMatch(/-1$/);
});

test("DW2 Downtime Train spends Treasure once per period", async ({ page }) => {
  await createCampaign(page, "Downtime", "dungeon-world-2");
  await openCharacters(page);
  const creation = page.locator(".sheet-new");
  await creation.getByRole("textbox", { name: "Name" }).fill("Ayla");
  await chooseCreationOptions(page, creation);
  await creation.getByRole("button", { name: "Create", exact: true }).click();

  await openSheetMove(page, "Enjoy Downtime");
  const downtime = page.getByRole("region", { name: "Enjoy Downtime" });
  await downtime.getByRole("button", { name: "Begin Downtime" }).click();
  await downtime.getByRole("button", { name: "Train (1 Treasure for 1 XP)" }).click();
  await expect(page.getByRole("group", { name: "XP" }).getByRole("textbox")).toHaveValue("1");
  await expect(downtime.getByRole("button", { name: "Trained This Downtime" })).toBeDisabled();
  await downtime.getByLabel("Shop service").selectOption("repair");
  await downtime.getByLabel("Service tier").selectOption("3");
  await downtime.getByRole("button", { name: "Shop (1 Treasure)" }).click();
  await expect(page.getByRole("group", { name: "Treasure" }).getByRole("textbox")).toHaveValue("2");
  await expect(page.getByRole("log")).toContainText("spends 1 Treasure on Repair of");
  await downtime.getByRole("button", { name: "Begin Downtime" }).click();
  await expect(downtime.getByRole("button", { name: "Train (1 Treasure for 1 XP)" })).toBeEnabled();
});

test("DW2 tracker buttons in chat change the selected character's numbers", async ({ page }) => {
  await createCampaign(page, "Chat trackers", "dungeon-world-2");
  await openCharacters(page);
  const creation = page.locator(".sheet-new");
  await creation.getByRole("textbox", { name: "Name" }).fill("Vex");
  await chooseCreationOptions(page, creation);
  await creation.getByRole("button", { name: "Create", exact: true }).click();

  const chat = page.getByRole("tab", { name: "Chat" });
  if ((await chat.getAttribute("aria-selected")) !== "true") await chat.click();
  const message = page.getByRole("textbox", { name: "Message" });
  await message.fill("Well fought [[+1 XP]]");
  await page.getByRole("button", { name: "Send" }).click();

  await page.getByRole("log").getByRole("button", { name: "+1 XP" }).click();
  const characters = page.getByRole("tab", { name: "Characters" });
  if ((await characters.getAttribute("aria-selected")) !== "true") await characters.click();
  await expect(
    page.getByRole("group", { name: "XP" }).getByRole("textbox", { name: "XP" }),
  ).toHaveValue("1");
});
