import {chromium} from "playwright";
import {writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";

const baseUrl = process.env.SHIFTGUARD_SCREENSHOT_URL ?? "http://127.0.0.1:3000";
const screenshotPath = (name) => fileURLToPath(new URL(`../docs/screenshots/${name}`, import.meta.url));
const browser = await chromium.launch({channel: "chrome", headless: true});
const context = await browser.newContext({
  viewport: {width: 1440, height: 900},
  deviceScaleFactor: 1,
  reducedMotion: "reduce",
});
const page = await context.newPage();

try {
  await page.goto(baseUrl, {waitUntil: "networkidle"});
  await page.screenshot({path: screenshotPath("shiftguard-ui-idle-1440x900.png")});

  const devtools = await context.newCDPSession(page);
  await devtools.send("Debugger.enable");
  const paused = new Promise((resolve) => devtools.once("Debugger.paused", resolve));
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const text = document.body.innerText;
      if (text.includes("Recovery not verified") && !text.includes("Recovery verified")) {
        observer.disconnect();
        setTimeout(() => {
          debugger;
        }, 0);
      }
    });
    observer.observe(document.body, {subtree: true, childList: true, characterData: true});
  });

  await page.getByRole("button", {name: "RUN DEMO SCENARIO", exact: true}).click();
  await page.getByLabel("Simulation speed").selectOption("NORMAL");
  await page.getByRole("button", {name: "Start scenario"}).click();

  let pauseTimeout;
  await Promise.race([
    paused,
    new Promise((_, reject) => {
      pauseTimeout = setTimeout(() => reject(new Error("Failed-state debugger pause timed out.")), 90_000);
    }),
  ]);
  clearTimeout(pauseTimeout);
  const failedCapture = await devtools.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
  });
  await writeFile(screenshotPath("shiftguard-ui-failed-1440x900.png"), Buffer.from(failedCapture.data, "base64"));
  await devtools.send("Debugger.resume");

  await page.getByText("Recovery verified", {exact: true}).first().waitFor({state: "visible", timeout: 90_000});
  await page.screenshot({path: screenshotPath("shiftguard-ui-recovered-1440x900.png")});

  const audit = await page.evaluate(() => ({
    viewport: {width: innerWidth, height: innerHeight},
    document: {
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    },
    visibleTextBelow12px: [...document.querySelectorAll("body *")]
      .filter((element) => {
        const style = getComputedStyle(element);
        const size = Number.parseFloat(style.fontSize);
        return size > 0 && size < 12 && style.visibility !== "hidden" && element.getClientRects().length > 0;
      })
      .map((element) => ({
        tag: element.tagName,
        className: typeof element.className === "string" ? element.className : "",
        size: getComputedStyle(element).fontSize,
        text: (element.textContent ?? "").trim().slice(0, 80),
      })),
  }));
  await page.setViewportSize({width: 1280, height: 720});
  audit.fallback1280x720 = await page.evaluate(() => ({
    viewport: {width: innerWidth, height: innerHeight},
    documentWidth: document.documentElement.scrollWidth,
    hasPageHorizontalOverflow: document.documentElement.scrollWidth > innerWidth,
    visibleTextBelow12px: [...document.querySelectorAll("body *")].filter((element) => {
      const style = getComputedStyle(element);
      const size = Number.parseFloat(style.fontSize);
      return size > 0 && size < 12 && style.visibility !== "hidden" && element.getClientRects().length > 0;
    }).length,
  }));
  console.log(JSON.stringify(audit, null, 2));
} finally {
  await browser.close();
}
