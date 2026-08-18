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
