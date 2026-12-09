// Audit d'accessibilité automatisé (sans dépendance) : noms accessibles, langue, titres, dialogues, cibles tactiles, contraste.
// Ce n'est PAS un audit WCAG complet : il détecte les défauts mécaniques les plus courants. Un test avec lecteur d'écran reste à faire.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { startServer } from '../../scripts/serve.mjs';

const PORT = 4191, BASE = `http://localhost:${PORT}/`;
const outDir = new URL('./output/', import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const server = await startServer(PORT);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const AUDIT = () => {
  const out = { noName: [], noLabel: [], touchSmall: [], contrast: [], headings: 0, main: 0, lang: document.documentElement.lang, title: document.title };
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const label = (el) => (el.getAttribute('aria-label') || '').trim() || (el.getAttribute('aria-labelledby') ? [...el.getAttribute('aria-labelledby').split(' ')].map((i) => document.getElementById(i)?.textContent ?? '').join('').trim() : '')
    || (el.textContent || '').trim() || (el.getAttribute('title') || '').trim() || (el.labels && [...el.labels].map((l) => l.textContent).join('').trim()) || (el.closest('label')?.textContent ?? '').trim();
  const desc = (el) => `${el.tagName.toLowerCase()}${el.dataset.testid ? '[' + el.dataset.testid + ']' : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''}`;
  for (const el of document.querySelectorAll('button, a[href], [role=button], [role=tab], [role=radio], summary')) {
    if (!vis(el)) continue;
    if (!label(el)) out.noName.push(desc(el));
    const r = el.getBoundingClientRect();
    if (Math.min(r.width, r.height) < 24) out.touchSmall.push(desc(el) + ` ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  for (const el of document.querySelectorAll('input:not([type=hidden]), select, textarea')) {
    if (!vis(el)) continue;
    if (!label(el) && !el.getAttribute('placeholder')) out.noLabel.push(desc(el));
  }
  out.headings = document.querySelectorAll('h1').length;
  out.main = document.querySelectorAll('main, [role=main]').length;
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(',').map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (el) => { let cur = el; let acc = { r: 255, g: 255, b: 255 }; const stack = []; while (cur) { const c = parse(getComputedStyle(cur).backgroundColor); if (c && c.a > 0) stack.push(c); if (c && c.a >= 1) break; cur = cur.parentElement; } for (const c of stack.reverse()) acc = { r: c.r * c.a + acc.r * (1 - c.a), g: c.g * c.a + acc.g * (1 - c.a), b: c.b * c.a + acc.b * (1 - c.a) }; return acc; };
  const seen = new Set();
  for (const el of document.querySelectorAll('p, span, a, button, label, h1, h2, h3, h4, li, legend, summary, td, th, small, strong, em')) {
    if (!vis(el) || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    if (el.closest('canvas')) continue;
    const cs = getComputedStyle(el);
    const fg = parse(cs.color); if (!fg) continue;
    const bg = bgOf(el);
    const fga = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) };
    const L1 = lum(fga), L2 = lum(bg);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight) >= 700;
    const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
    if (ratio < need) { const k = desc(el) + ' ' + ratio.toFixed(2); if (!seen.has(k)) { seen.add(k); out.contrast.push(`${k} (min ${need}) « ${el.textContent.trim().slice(0, 30)} »`); } }
  }
  return out;
};

const report = {};
const SCREENS = [['accueil', '#/'], ['projets', '#/projets'], ['parametres', '#/parametres'], ['glossaire', '#/glossaire'], ['tutoriels', '#/tutoriels'], ['creation-guidee', '#/creation']];
for (const theme of ['light', 'dark']) {
  for (const [vp, size] of [['bureau', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
    const ctx = await browser.newContext({ viewport: size, colorScheme: theme, hasTouch: vp === 'mobile', isMobile: vp === 'mobile' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(4000);
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(BASE);
    await page.evaluate(async (t) => { const r = indexedDB.databases ? await indexedDB.databases() : []; localStorage.setItem('x', '1'); }, theme).catch(() => {});
    const pass = async (name) => { await page.waitForTimeout(250); report[`${name} · ${theme} · ${vp}`] = await page.evaluate(AUDIT); };
    for (const [name, hash] of SCREENS) { await page.goto(BASE + hash); await pass(name); }
    // Éditeur : nouveau projet, chaque onglet, chaque dialogue
    await page.goto(BASE);
    await page.click('[data-testid=new-project]').catch(() => {});
    await page.fill('[data-testid=prompt-input]', 'Audit').catch(() => {});
    await page.click('[data-testid=dialog-confirm]').catch(() => {});
    await page.waitForSelector('[data-testid=add-cube], [data-testid=run-check]', { timeout: 8000 }).catch(() => {});
    if (await page.$('[data-testid=add-cube]')) {
      await page.click('[data-testid=add-cube]').catch(() => {});
      await pass('editeur');
      for (const t of ['tab-check', 'tab-objects', 'tab-history']) { await page.click(`[data-testid=${t}]`).catch(() => {}); await pass('editeur-' + t); }
      for (const id of ['add-text', 'add-svg', 'add-tech']) {
        await page.click(`[data-testid=${id}]`).catch(() => {});
        if (await page.$('[role=dialog]')) {
          const focusIn = await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'));
          report[`dialogue ${id} · ${theme} · ${vp}`] = { focusIn, ...(await page.evaluate(AUDIT)) };
          await page.keyboard.press('Escape');
          await page.waitForTimeout(150);
          report[`dialogue ${id} · ${theme} · ${vp}`].closedByEscape = !(await page.$('[role=dialog]'));
        }
      }
    }
    report[`erreurs JS · ${theme} · ${vp}`] = { errs };
    await ctx.close();
  }
}
await browser.close();
server.close?.();

writeFileSync(outDir + 'a11y-report.json', JSON.stringify(report, null, 1));
const agg = (key) => [...new Set(Object.values(report).flatMap((r) => r[key] ?? []))];
const hard = { 'éléments sans nom accessible': agg('noName'), 'champs sans étiquette': agg('noLabel') };
console.log('Écrans/états audités :', Object.keys(report).length);
for (const [k, v] of Object.entries({ ...hard, 'cibles < 24 px': agg('touchSmall'), 'contrastes insuffisants': agg('contrast') })) console.log(`${k} : ${v.length}`, v.slice(0, 25));
const langs = new Set(Object.values(report).map((r) => r.lang).filter((x) => x !== undefined));
console.log('lang :', [...langs], '| titres h1 manquants :', Object.entries(report).filter(([, r]) => r.headings === 0 && r.title !== undefined).map(([k]) => k).slice(0, 12));
console.log('dialogues sans focus :', Object.entries(report).filter(([, r]) => r.focusIn === false).map(([k]) => k), '| non fermés par Échap :', Object.entries(report).filter(([, r]) => r.closedByEscape === false).map(([k]) => k));
console.log('erreurs JS :', Object.entries(report).filter(([, r]) => r.errs?.length).map(([k, r]) => [k, r.errs]));
assert.equal(hard['éléments sans nom accessible'].length, 0, 'boutons sans nom accessible');
assert.equal(hard['champs sans étiquette'].length, 0, 'champs sans étiquette');
