import {expect, test} from "@playwright/test";

test.setTimeout(120_000);

test("autonomous recovery visibly fails, replans, verifies, and stores memory", async ({page}) => {
  await page.goto("/");
  await expect(page.getByText("No active incident", {exact: true}).first()).toBeVisible();
  const scenarioButton = page.getByRole("button", {name: "RUN DEMO SCENARIO", exact: true});
  await scenarioButton.click();
  await expect(page.getByRole("dialog", {name: "Inject operating conditions"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", {name: "Inject operating conditions"})).toBeHidden();
  await expect(scenarioButton).toBeFocused();
  await scenarioButton.click();
  await page.getByRole("button", {name: "Start scenario"}).click();
  await expect(page.getByText("Recorded fixture · retrieved before investigation", {exact: true})).toBeVisible({timeout: 25_000});
  await expect(page.getByText("RECOVERY NOT VERIFIED", {exact: false}).first()).toBeVisible({timeout: 25_000});
  await expect(page.getByText(/PLANNER DECISION · ATTEMPT 2/)).toBeVisible({timeout: 25_000});
  await expect(page.getByText("RECOVERY VERIFIED", {exact: false}).first()).toBeVisible({timeout: 25_000});
  await expect(page.getByText("Verified learning promoted", {exact: true})).toBeVisible();
  await expect(page.getByText(/Local manifest · not Agent Registry/)).toBeVisible();
});

test("judge composes an unfamiliar flow-restriction incident from raw controls", async ({page}) => {
  await page.goto("/");
  await page.getByRole("button", {name: "RUN DEMO SCENARIO", exact: true}).click();
  await page.getByRole("combobox", {name: "Operating condition"}).selectOption("CUSTOM_COMPOSITE");
  await page.getByRole("slider", {name: /^Cooling efficiency loss/}).fill("0");
  await page.getByRole("slider", {name: /^Flow restriction/}).fill("35");
  await page.getByRole("slider", {name: /^Pump leakage/}).fill("0");
  await page.getByRole("slider", {name: /^Valve response lag/}).fill("0");
  await page.getByRole("slider", {name: /^Production-load increase/}).fill("5");
  await page.getByRole("button", {name: "Start scenario"}).click();
  await expect(page.getByText(/Supported hypothesis: Coolant-flow restriction/).first()).toBeVisible({timeout: 25_000});
  await expect(page.getByText("STABILIZED — NOT RECOVERED", {exact: false}).first()).toBeVisible({timeout: 25_000});
  await expect(page.getByText("Verified learning promoted", {exact: true})).toBeVisible({timeout: 25_000});
});

test("severe pump leakage pauses for a real human decision before shutdown", async ({page}) => {
  await page.goto("/");
  await page.getByRole("button", {name: "RUN DEMO SCENARIO", exact: true}).click();
  await page.getByRole("combobox", {name: "Operating condition"}).selectOption("PUMP_LEAKAGE");
  await page.getByRole("button", {name: "Start scenario"}).click();
  await expect(page.getByText("Human authorization required", {exact: true})).toBeVisible({timeout: 25_000});
  await expect(page.getByText("Awaiting human approval", {exact: true})).toBeVisible();
  await page.getByRole("button", {name: "Approve action"}).click();
  await expect(page.getByText("RECOVERY VERIFIED", {exact: true}).first()).toBeVisible({timeout: 25_000});
  await expect(page.getByText("Verified learning promoted", {exact: true})).toBeVisible({timeout: 25_000});
});

test("conflicting sensor evidence produces a clear safe abstention", async ({page}) => {
  await page.goto("/");
  await page.getByRole("button", {name: "RUN DEMO SCENARIO", exact: true}).click();
  await page.getByRole("combobox", {name: "Operating condition"}).selectOption("SENSOR_CONFLICT");
  await page.getByRole("button", {name: "Start scenario"}).click();

  await expect(page.getByText("SAFE ABSTENTION", {exact: true})).toBeVisible({timeout: 25_000});
  await expect(page.getByText("PRODUCTION ACTION WITHHELD", {exact: true})).toBeVisible();
  await expect(page.getByText("Conflicting evidence", {exact: true})).toBeVisible();
  await expect(page.getByText("Production action withheld", {exact: true})).toBeVisible();
  await expect(page.getByText("Calibration work order created", {exact: true})).toBeVisible();
  await expect(page.locator(".plannerCard").getByText("Not invoked", {exact: true})).toBeVisible();
  await expect(page.locator(".policyCard").getByText("Authorization not requested", {exact: true})).toBeVisible();
  await expect(page.locator(".executionCard").getByText("Production unchanged", {exact: true})).toBeVisible();
  await expect(page.getByText("34m", {exact: true})).toHaveCount(0);
  await expect(page.getByText("No change", {exact: true})).toHaveCount(2);
  await expect(page.getByText("Human sensor inspection required", {exact: true})).toBeVisible();
  await expect(page.getByText(/Production flow unchanged · inspect M-04 sensor/)).toBeVisible();
});
