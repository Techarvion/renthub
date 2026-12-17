// Cross-browser smoke for the public site.
//   node tools/browser-smoke.mjs
// Uses Playwright's Chromium, Firefox and WebKit engines.
import fs from "node:fs";
import { chromium, firefox, webkit } from "playwright";

const BASE = (process.env.BASE_URL || "https://sushant-me.github.io/renthub").replace(/\/+$/, "");
const engines = { chromium, firefox, webkit };
const checks = [
  { name: "landing", path: "/", assert: async (page) => (await page.title()).includes("Rent Hub") },
];

let failures = 0;
for (const [engineName, engine] of Object.entries(engines)) {
  let browser;
  try {
    const localChromium = engineName === "chromium" && fs.existsSync("/usr/bin/chromium") ? { executablePath: "/usr/bin/chromium" } : {};
    browser = await engine.launch(localChromium);
  } catch (error) {
    console.log(`SKIP ${engineName}: ${String(error).split("\n")[0].slice(0, 120)}`);
    continue;
  }
  for (const check of checks) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    try {
      await page.goto(BASE + check.path, { waitUntil: "networkidle", timeout: 60000 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      const ok = (await check.assert(page)) && !overflow && errors.length === 0;
      console.log(`${ok ? "PASS" : "FAIL"} ${engineName} ${check.name}${overflow ? " (horizontal overflow)" : ""}${errors.length ? " " + errors[0] : ""}`);
      if (!ok) failures += 1;
    } catch (error) {
      console.log(`FAIL ${engineName} ${check.name}: ${String(error).slice(0, 120)}`);
      failures += 1;
    }
    await context.close();
  }
  await browser.close();
}
if (failures) process.exitCode = 1;
