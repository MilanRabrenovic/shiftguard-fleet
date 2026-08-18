import {expect, test} from "@playwright/test";

test("unfamiliar evidence reaches deterministic finding and human closure", async ({page}) => {
  await page.goto("/");

  await expect(page.getByText("RECORDED DEMO MODE", {exact: true})).toBeVisible();
  await page.getByLabel("Paste evidence").fill(
    "During the night shift, duty pump P18 was exchanged for staged spare P31. LIC204 was adjusted from 82 to 94."
  );
  await page.getByRole("button", {name: "Investigate evidence"}).click();

  const metrics = page.locator("section.metrics");
  await expect(metrics.getByText("Critical evidence gap", {exact: true})).toBeVisible();
  await expect(page.getByRole("heading", {name: "Approved before → Current reality"})).toBeVisible();
  await expect(page.locator(".configurationRow").filter({hasText: "installedPumpId"})).toContainText("P-31");
  await expect(page.locator(".configurationRow").filter({hasText: "setpoint"})).toContainText("94");
  await expect(page.getByText("Judge supplied", {exact: true})).toBeVisible();

  const graph = page.locator("article.graphPanel");
  await expect(graph.getByText("Changes", {exact: true})).toBeVisible();
  await expect(graph.getByText("Reviewed in", {exact: true})).toBeVisible();
  await expect(graph.getByText("Approved for", {exact: true})).toBeVisible();
  const graphTransform = await graph.locator(".react-flow__viewport").getAttribute("style");
  await page.waitForTimeout(1_100);
  await expect(graph.locator(".react-flow__viewport")).toHaveAttribute("style", graphTransform ?? "");

  const reviewCase = page.locator("article.casePanel");
  await expect(reviewCase.getByText("Evidence requested", {exact: true})).toBeVisible();
  await reviewCase.getByRole("button", {name: "Upload and recompute"}).click();
  await expect(reviewCase.getByText("Awaiting human approval", {exact: true})).toBeVisible();
  await reviewCase.getByRole("button", {name: "Approve case closure"}).click();

  await expect(reviewCase.getByText("Closed", {exact: true})).toBeVisible();
  await expect(reviewCase.getByText("Closed by Judge / Process Safety Lead.", {exact: true})).toBeVisible();
});
