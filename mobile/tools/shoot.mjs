// Robust screenshot helper for the Flutter web build (390x844 by default).
// Waits for the canvas to paint, retries blank frames, and can scroll before
// capture. Usage:
//   node tools/shoot.mjs <url> <out.png> [width] [height] [scrollY]
import { chromium } from 'playwright';
import { statSync } from 'node:fs';

const [url, out, w = '390', h = '844', scrollY = '0'] = process.argv.slice(2);
if (!url || !out) {
  console.error('usage: node tools/shoot.mjs URL OUT [w] [h] [scrollY]');
  process.exit(1);
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' }).catch(async () => chromium.launch());
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(url, { waitUntil: 'load', timeout: 60000 }).catch((e) => console.error('goto:', e.message));
await page.waitForSelector('flt-glass-pane, flutter-view, canvas', { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(9000);
if (+scrollY > 0) {
  await page.mouse.move(+w / 2, +h / 2);
  const steps = Math.ceil(+scrollY / 240);
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, 240);
    await page.waitForTimeout(45);
  }
  await page.waitForTimeout(1500);
}
let size = 0;
for (let attempt = 0; attempt < 3; attempt++) {
  await page.screenshot({ path: out, fullPage: false });
  size = statSync(out).size;
  if (size > 25000) break;
  await page.waitForTimeout(2500);
}
console.log('saved', out, 'bytes:', size, 'errors:', errors.slice(0, 4));
await browser.close();
