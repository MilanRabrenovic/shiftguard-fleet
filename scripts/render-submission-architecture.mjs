import {chromium} from "playwright";
import {fileURLToPath} from "node:url";

const source = new URL("../docs/submission/shiftguard-architecture.html", import.meta.url);
const output = fileURLToPath(new URL("../docs/submission/shiftguard-architecture.png", import.meta.url));
const browser = await chromium.launch({channel: "chrome", headless: true});
const context = await browser.newContext({
  viewport: {width: 1800, height: 1125},
  deviceScaleFactor: 1,
  reducedMotion: "reduce",
});

try {
  const page = await context.newPage();
  await page.goto(source.href, {waitUntil: "load"});
  await page.screenshot({path: output});
  console.log(output);
} finally {
  await browser.close();
}
