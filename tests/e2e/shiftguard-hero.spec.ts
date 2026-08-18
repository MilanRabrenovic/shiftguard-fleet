import {expect, test} from "@playwright/test";

test("autonomous recovery visibly fails, replans, verifies, and stores memory", async ({page}) => {
  await page.goto("/");
  await expect(page.getByText("Factory operating normally", {exact: true})).toBeVisible();
  await page.getByRole("button", {name: "DEMO CONTROLS"}).click();
  await page.getByRole("button", {name: "Start autonomous run"}).click();
  await expect(page.getByText("RECOVERY NOT VERIFIED", {exact: false}).first()).toBeVisible({timeout: 25_000});
  await expect(page.getByText("RECOVERY VERIFIED", {exact: false}).first()).toBeVisible({timeout: 25_000});
  await expect(page.getByText("Verified learning promoted", {exact: true})).toBeVisible();
  await expect(page.getByText(/Local manifest · not Agent Registry/)).toBeVisible();
});

test("judge composes an unfamiliar flow-restriction incident from raw controls", async ({page}) => {
  await page.goto("/");
  await page.getByRole("button", {name: "DEMO CONTROLS"}).click();
  await page.getByLabel("Scenario").selectOption("CUSTOM_COMPOSITE");
  await page.getByRole("slider", {name: /^Cooling efficiency loss/}).fill("0");
  await page.getByRole("slider", {name: /^Flow restriction/}).fill("35");
  await page.getByRole("slider", {name: /^Pump leakage/}).fill("0");
  await page.getByRole("slider", {name: /^Valve response lag/}).fill("0");
  await page.getByRole("slider", {name: /^Production-load increase/}).fill("5");
  await page.getByRole("button", {name: "Start autonomous run"}).click();
  await expect(page.getByText("Coolant-flow restriction", {exact: true}).first()).toBeVisible({timeout: 25_000});
  await expect(page.getByText("STABILIZED — NOT RECOVERED", {exact: false}).first()).toBeVisible({timeout: 25_000});
  await expect(page.getByText("Verified learning promoted", {exact: true})).toBeVisible({timeout: 25_000});
});

test("severe pump leakage pauses for a real human decision before shutdown", async ({page}) => {
  await page.goto("/");
  await page.getByRole("button", {name: "DEMO CONTROLS"}).click();
  await page.getByLabel("Scenario").selectOption("PUMP_LEAKAGE");
  await page.getByRole("button", {name: "Start autonomous run"}).click();
  await expect(page.getByText("Human authorization required", {exact: true})).toBeVisible({timeout: 25_000});
  await expect(page.getByText("Awaiting human approval", {exact: true})).toBeVisible();
  await page.getByRole("button", {name: "Approve action"}).click();
  await expect(page.getByText("RECOVERY VERIFIED", {exact: true}).first()).toBeVisible({timeout: 25_000});
  await expect(page.getByText("Verified learning promoted", {exact: true})).toBeVisible({timeout: 25_000});
});
