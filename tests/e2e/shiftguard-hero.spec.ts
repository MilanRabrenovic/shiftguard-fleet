import {expect, test} from "@playwright/test";

test("autonomous recovery visibly fails, replans, verifies, and stores memory", async ({page}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", {name: /When a process drifts/})).toBeVisible();
  await page.getByRole("button", {name: "Start autonomous run"}).click();
  await expect(page.getByText("First intervention failed", {exact: true})).toBeVisible({timeout: 25_000});
  await expect(page.getByText("Recovery verified", {exact: true}).first()).toBeVisible({timeout: 25_000});
  await expect(page.getByRole("heading", {name: "Verified learning promoted"})).toBeVisible();
  await expect(page.getByText(/Local manifest · not Agent Registry/)).toBeVisible();
});
