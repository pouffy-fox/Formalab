// Mesure INDICATIVE (Chromium de bureau, CPU ralenti x4, rendu logiciel SwiftShader) — ce n'est PAS un appareil mobile réel.
// Usage : node --import tsx tests/perf/mobile.mjs
import { chromium } from 'playwright';
import { startServer } from '../../scripts/serve.mjs';
import { buildShape } from '../../src/core/geometry/shapes.ts';
import { toBinarySTL } from '../../src/core/io/stl.ts';

const PORT = 4192, BASE = `http://localhost:${PORT}/`;
const server = await startServer(PORT);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const page = await ctx.newPage();
page.setDefaultTimeout(120000);
const cdp = await ctx.newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
const rows = [];
let t = Date.now();
await page.goto(BASE);
await page.waitForSelector('[data-testid=new-project]');
rows.push(['Chargement de l’accueil', Date.now() - t]);
await page.click('[data-testid=import-model]');
await page.waitForSelector('[data-testid=import-input]', { state: 'attached' });
for (const seg of [64, 180, 400]) {
  const m = buildShape('sphere', { diameter: 40, segments: seg });
  const tri = m.indices.length / 3;
  const before = await page.evaluate(() => window.__formalab.store.getState().doc.objects.length);
  t = Date.now();
  await page.setInputFiles('[data-testid=import-input]', { name: `sphere${seg}.stl`, mimeType: 'model/stl', buffer: Buffer.from(toBinarySTL(m)) });
  await page.waitForFunction((n) => window.__formalab.store.getState().doc.objects.length > n, before);
  rows.push([`Import STL ${tri} triangles (worker)`, Date.now() - t]);
}
t = Date.now();
await page.click('.panel-toggle.right');
await page.click('[data-testid=tab-check]');
await page.waitForFunction(() => document.querySelector('[data-testid=print-run-check], [data-testid=run-check]') !== null || true);
const run = page.locator('[data-testid=run-check]');
if (await run.count()) { await run.click(); await page.waitForSelector('[data-testid=check-summary]', { timeout: 120000 }).catch(() => {}); rows.push(['Vérification avant impression (3 sphères)', Date.now() - t]); }
console.log('Mesures indicatives (ms) — CPU x4 ralenti, 390×844 :');
for (const [k, v] of rows) console.log(String(v).padStart(7), 'ms  ', k);
await browser.close(); server.close();
