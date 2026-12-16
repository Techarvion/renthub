// Accessibility audit for the public site.
//
//   python3 -m http.server 3301 --directory site &
//   node scripts/a11y.mjs
//
// Fails when any page reports a serious or critical WCAG violation.
import fs from "node:fs";
import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";

const BASE = (process.env.BASE_URL || "http://127.0.0.1:3301").replace(/\/+$/, "");
const pages = [
  ["/", "landing"],
  ["/privacy.html", "privacy"],
  ["/terms.html", "terms"],
  ["/support.html", "support"],
  ["/startup.html", "startup"],
];
const interactive = [];

const localChromium = process.env.CHROMIUM || (fs.existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : null);
const browser = await chromium.launch(localChromium ? { executablePath: localChromium } : {});
const results = [];

async function scan(path, label, prepare) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(600);
  if (prepare) await prepare(page);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const blocking = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  results.push({
    page: label,
    violations: violations.length,
    blocking: blocking.length,
    details: violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.length,
      help: v.help,
      samples: v.nodes.slice(0, 3).map((n) => ({ target: n.target.join(" "), summary: n.failureSummary })),
    })),
  });
  await context.close();
}

for (const [path, label, prepare] of [...pages, ...interactive]) await scan(path, label, prepare);
await browser.close();

for (const r of results) {
  console.log(`${r.blocking === 0 ? "PASS" : "FAIL"} ${r.page}: ${r.violations} violation(s), ${r.blocking} serious/critical`);
  for (const d of r.details) {
    console.log(`   - [${d.impact}] ${d.id} (${d.nodes} node${d.nodes === 1 ? "" : "s"}): ${d.help}`);
    for (const s of d.samples) console.log(`       ${s.target}\n       ${String(s.summary).replace(/\n/g, " ")}`);
  }
}
const blocking = results.reduce((n, r) => n + r.blocking, 0);
if (blocking > 0) process.exitCode = 1;
