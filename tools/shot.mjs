// Screenshot helper: node tools/shot.mjs <url> <out.png> [width] [height] [fullPage]
import { chromium } from 'playwright';
const [url, out, w = '1440', h = '900', full = 'false'] = process.argv.slice(2);
if (!url || !out) { console.error('usage: node tools/shot.mjs URL OUT [w] [h] [full]'); process.exit(1); }
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' }).catch(async () => chromium.launch());
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2 });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));
await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 }).catch(e => console.error('goto:', e.message));
await page.waitForTimeout(1200);
await page.screenshot({ path: out, fullPage: full === 'true' });
console.log('saved', out, 'errors:', errors.slice(0, 5));
await browser.close();
