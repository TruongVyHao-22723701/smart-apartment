// Render SVG/HTML figures to PNG for the thesis build (called by build_docx.py).
// Usage: node scripts/thesis/render.mjs jobs.json   where jobs.json = [{ "src": "...svg|html", "out": "...png" }]
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const jobs = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 2 });
for (const job of jobs) {
  await page.goto(pathToFileURL(job.src).href, { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  if (job.src.toLowerCase().endsWith('.svg')) {
    await page.locator('svg').first().screenshot({ path: job.out, omitBackground: false });
  } else {
    // architecture figures: capture the main figure (svg or figure element) when present, else the full page
    const target = page.locator('figure, svg').first();
    if ((await target.count()) > 0) {
      await target.screenshot({ path: job.out });
    } else {
      await page.screenshot({ path: job.out, fullPage: true });
    }
  }
  console.log('rendered', job.out);
}
await browser.close();
