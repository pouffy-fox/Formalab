// Test de bout en bout du scénario de validation (cahier des charges §25), dans un vrai Chrome.
// Prérequis : npm run build. Lancement : npm run test:e2e
// Étape 5 (soustraction) : phase 2 — non testée ici tant que l'outil n'existe pas.
import { unzipStore } from '../../src/core/io/zip.ts';
import { to3MF, toOBJ } from '../../src/core/io/formats.ts';
import { extrudeShapes, groupContours } from '../../src/core/profile/extrude.ts';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { startServer } from '../../scripts/serve.mjs';
import { parseSTL } from '../../src/core/io/stl.ts';
import { analyzeTopology, bboxSize, meshBBox, weldVertices } from '../../src/core/geometry/mesh.ts';

const PORT = 4190;
const BASE = `http://localhost:${PORT}/`;
const outDir = new URL('./output/', import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const results = [];
const REQUIRE_MANIFOLD = process.env.REQUIRE_MANIFOLD === '1';
const step = async (name, fn) => {
  const t = Date.now();
  try {
    await fn();
    results.push(['OK', name, Date.now() - t]);
    console.log(`  ✔ ${name}`);
  } catch (e) {
    results.push(['ÉCHEC', name, Date.now() - t]);
    console.log(`  ✘ ${name}\n    ${e.message}`);
    throw e;
  }
};

const server = await startServer(PORT);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
let workerRequests = 0;
context.on('request', (r) => { if (/\/worker\.js$/.test(new URL(r.url()).pathname)) workerRequests++; });
let page = await context.newPage();
const errors = [];
const watch = (p) => p.on('pageerror', (e) => errors.push(e.message));
watch(page);

const field = (id) => page.locator(`[data-testid=${id}]`);
async function setField(id, value) {
  const f = field(id);
  await f.click();
  await f.fill(String(value).replace('.', ','));
  await f.press('Enter');
}
const docState = () => page.evaluate(() => window.__formalab.store.getState().doc.objects.map((o) => ({ name: o.name, shape: o.shape, params: o.params, t: o.transform })));

let failed = false;
try {
  console.log('Scénario de validation — phase 1');
  await step('1. Créer un nouveau projet', async () => {
    await page.goto(BASE);
    await page.click('[data-testid=new-project]');
    await page.fill('[data-testid=prompt-input]', 'Plaque de validation');
    await page.click('[data-testid=dialog-confirm]');
    await page.waitForSelector('[data-testid=viewport]');
    await page.waitForFunction(() => !!window.__formalab);
  });

  await step('2. Ajouter un pavé de 60 × 25 × 4 mm', async () => {
    await page.click('[data-testid=add-box]');
    await setField('param-length', 60);
    await setField('param-width', 25);
    await setField('param-height', 4);
    await assert.equal((await field('final-size').textContent()).replace(/\s/g, ''), 'Taillefinale:60×25×4mm');
    const [box] = await docState();
    assert.deepEqual([box.params.length, box.params.width, box.params.height], [60, 25, 4]);
    assert.equal(box.t.position[2], 2, 'pavé posé sur le plateau (centre à Z = 2)');
  });

  await step('3. Ajouter un cylindre de 5 mm de diamètre', async () => {
    await page.click('[data-testid=add-cylinder]');
    await setField('param-diameter', 5);
    await setField('param-height', 10);
    const objs = await docState();
    assert.equal(objs.length, 2);
    assert.equal(objs[1].params.diameter, 5);
  });

  await step('4. Positionner le cylindre pour traverser le pavé', async () => {
    await setField('pos-x', 20);
    await setField('pos-y', 0);
    await setField('pos-z', 2);
    const cyl = (await docState())[1];
    assert.deepEqual(cyl.t.position, [20, 0, 2]);
    // Le cylindre (Z -3 → 7) dépasse le pavé (Z 0 → 4) des deux côtés.
  });

  await step('6. Visualiser le résultat (capture d’écran)', async () => {
    await page.keyboard.press('Escape');
    await page.mouse.click(700, 150); // clic dans le vide : désélection
    await page.waitForTimeout(400);
    await page.screenshot({ path: outDir + 'etape6-visualisation.png' });
  });

  await step('7. Annuler puis rétablir une opération', async () => {
    const pos = async () => JSON.stringify((await docState())[1].t.position);
    const before = await pos();
    await page.click('[data-testid=undo]');
    assert.notEqual(await pos(), before, 'annuler a changé la position');
    await page.click('[data-testid=redo]');
    assert.equal(await pos(), before, 'rétablir a restauré la position');
    await page.keyboard.press('Control+z');
    assert.notEqual(await pos(), before, 'Ctrl+Z');
    await page.keyboard.press('Control+y');
    assert.equal(await pos(), before, 'Ctrl+Y');
  });

  await step('Manipulation à la souris : glisser une poignée puis annuler', async () => {
    await page.click('[data-testid=tab-objects]');
    await page.locator('.object-list .obj-main').first().click(); // le cylindre (liste inversée)
    const pivot = await page.evaluate(() => {
      const f = window.__formalab;
      f.renderer.render();
      const o = f.store.selectedObjects[0];
      const g = f.renderer.gizmo;
      const tip = [o.transform.position[0] + g.size * 0.95, o.transform.position[1], o.transform.position[2]];
      const r = f.renderer.canvas.getBoundingClientRect();
      const p = f.renderer.project(tip);
      return { x: r.left + p.x, y: r.top + p.y, x0: o.transform.position[0] };
    });
    await page.mouse.move(pivot.x, pivot.y);
    await page.mouse.down();
    await page.mouse.move(pivot.x + 40, pivot.y + 10, { steps: 6 });
    await page.mouse.move(pivot.x + 80, pivot.y + 20, { steps: 6 });
    await page.mouse.up();
    const moved = (await docState())[1].t;
    assert.ok(moved.position[0] > pivot.x0 + 1, `la flèche X a déplacé l'objet (x=${moved.position[0]})`);
    assert.equal(moved.position[1], 0, 'Y inchangé (déplacement contraint à l’axe X)');
    assert.equal(Math.round(moved.position[0]) , moved.position[0], 'magnétisme : position entière');
    await page.keyboard.press('Control+z');
    assert.equal((await docState())[1].t.position[0], pivot.x0, 'une seule entrée d’historique pour tout le glisser');
  });

  await step('Orbite, zoom et vues prédéfinies', async () => {
    const yaw0 = await page.evaluate(() => window.__formalab.renderer.camera.yaw);
    await page.mouse.move(800, 200);
    await page.mouse.down();
    await page.mouse.move(900, 230, { steps: 5 });
    await page.mouse.up();
    const yaw1 = await page.evaluate(() => window.__formalab.renderer.camera.yaw);
    assert.notEqual(yaw0, yaw1);
    const d0 = await page.evaluate(() => window.__formalab.renderer.camera.distance);
    await page.mouse.wheel(0, -400);
    const d1 = await page.evaluate(() => window.__formalab.renderer.camera.distance);
    assert.ok(d1 < d0, 'la molette rapproche la caméra');
    await page.click('.cube-face:has-text("Dessus")');
    await page.waitForTimeout(500);
    const pitch = await page.evaluate(() => window.__formalab.renderer.camera.pitch);
    assert.ok(Math.abs(pitch - Math.PI / 2) < 1e-3, 'vue de dessus');
    await page.screenshot({ path: outDir + 'vue-dessus.png' });
    await page.click('.cube-home');
  });

  await step('8. Sauvegarder le projet', async () => {
    await page.keyboard.press('Control+s');
    await page.waitForFunction(() => document.querySelector('[data-testid=save-status]')?.textContent?.startsWith('Enregistré'));
  });

  await step('9-10. Fermer, rouvrir l’application et retrouver le projet', async () => {
    await page.close();
    page = await context.newPage();
    watch(page);
    await page.goto(BASE);
    const card = page.locator('[data-testid=project-card]', { hasText: 'Plaque de validation' }).first();
    await card.waitFor();
    assert.ok(await card.locator('img').count(), 'miniature présente');
    await card.click();
    await page.waitForFunction(() => window.__formalab?.store.getState().doc.objects.length === 2);
    const [box, cyl] = await docState();
    assert.deepEqual([box.params.length, box.params.width, box.params.height], [60, 25, 4]);
    assert.equal(cyl.params.diameter, 5);
    assert.deepEqual(cyl.t.position, [20, 0, 2]);
  });

  await step('11. Modifier les dimensions du modèle', async () => {
    await page.click('[data-testid=tab-objects]');
    await page.locator('.object-list .obj-main', { hasText: 'Pavé' }).click();
    await page.click('[role=tab]:has-text("Propriétés")');
    await setField('param-length', 70);
    assert.equal((await docState())[0].params.length, 70);
  });

  let stlPath;
  await step('12. Exporter le résultat en STL (pavé sélectionné)', async () => {
    await page.click('[data-testid=export-open]');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=export-confirm]')]);
    assert.match(download.suggestedFilename(), /^Plaque_de_validation_selection\.stl$/);
    stlPath = outDir + 'plaque.stl';
    await download.saveAs(stlPath);
  });

  await step('13. Vérifier la validité géométrique et les dimensions du STL', async () => {
    const buf = readFileSync(stlPath);
    const mesh = weldVertices(parseSTL(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)));
    const topo = analyzeTopology(mesh);
    assert.ok(topo.isWatertight, 'maillage fermé, manifold, orienté');
    const size = bboxSize(meshBBox(mesh)).map((v) => Math.round(v * 1000) / 1000);
    assert.deepEqual(size, [70, 25, 4]);
    assert.ok(Math.abs(topo.volume - 70 * 25 * 4) < 0.01, `volume ${topo.volume}`);
    assert.ok(Math.abs(meshBBox(mesh).min[2]) < 1e-6, 'posé à Z = 0');
    console.log(`    STL : ${topo.triangles} triangles, ${size.join(' × ')} mm, volume ${topo.volume.toFixed(2)} mm³`);
  });

  await step('Export du projet complet en STL ASCII', async () => {
    await page.keyboard.press('Escape');
    await page.mouse.click(700, 150);
    await page.click('[data-testid=export-open]');
    await page.click('text=STL ASCII');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=export-confirm]')]);
    const text = readFileSync(await download.path(), 'utf8');
    assert.ok(text.startsWith('solid '));
    const shells = weldVertices(parseSTL(new TextEncoder().encode(text).buffer));
    assert.ok(analyzeTopology(shells).isWatertight, 'deux coques fermées');
  });

  console.log('Phase 2 — organiser');
  await step('Phase 2 : aligner deux objets puis annuler', async () => {
    await page.mouse.click(700, 150);
    await page.keyboard.press('Control+a');
    await page.click('[data-testid=align-x-min]');
    const r = await page.evaluate(() => {
      const st = window.__formalab.store.getState();
      const mins = st.doc.objects.map((o) => {
        const half = o.shape === 'box' ? o.params.length / 2 : o.params.diameter / 2; // rotation nulle, échelle 1
        return o.transform.position[0] - half * Math.abs(o.transform.scale[0]);
      });
      return { label: st.past.at(-1).label, mins };
    });
    assert.equal(r.label, 'Alignement à gauche');
    assert.ok(Math.abs(r.mins[0] - r.mins[1]) < 1e-6, 'bords gauches alignés : ' + r.mins);
    await page.keyboard.press('Control+z');
  });

  await step('Phase 2 : symétrie selon X (objet asymétrique conservé valide)', async () => {
    await page.mouse.click(700, 150);
    await page.evaluate(() => { const { store } = window.__formalab; store.select([store.getState().doc.objects[0].id]); });
    const before = await page.evaluate(() => window.__formalab.store.getState().doc.objects[0].transform.scale[0]);
    await page.click('[data-testid=mirror-x]');
    const after = await page.evaluate(() => window.__formalab.store.getState().doc.objects[0].transform.scale[0]);
    assert.equal(Math.sign(after), -Math.sign(before), 'échelle X inversée');
    await page.keyboard.press('Control+z');
    const back = await page.evaluate(() => window.__formalab.store.getState().doc.objects[0].transform.scale[0]);
    assert.equal(back, before);
  });

  await step('Mes projets : renommer, dupliquer, corbeille, restaurer', async () => {
    await page.goto(BASE + '#/projets');
    await page.locator('[data-testid=project-row]').first().waitFor();
    const row = page.locator('[data-testid=project-row]', { hasText: 'Plaque de validation' }).first();
    await row.locator('button[title=Dupliquer]').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=project-row]').length === 2);
    await page.locator('[data-testid=project-row]', { hasText: '(copie)' }).locator('button[title="Mettre à la corbeille"]').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=project-row]').length === 1);
    await page.click('text=Corbeille (1)');
    await page.locator('[data-testid=project-row] button', { hasText: 'Restaurer' }).click();
    await page.click('text=Tous les projets');
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=project-row]').length === 2);
    await page.fill('input[type=search]', 'copie');
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=project-row]').length === 1);
  });

  await step('Thème sombre et niveau', async () => {
    await page.goto(BASE + '#/parametres');
    await page.click('[role=radio]:has-text("Sombre")');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
    await page.click('[role=radio]:has-text("Intermédiaire")');
    await page.waitForTimeout(300); // laisse IndexedDB valider l'écriture avant un rechargement brutal
    await page.goto(BASE);
    await page.locator('[data-testid=project-card]').first().click();
    await page.waitForFunction(() => window.__formalab?.store.getState().doc.objects.length === 2);
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', 'thème conservé après rechargement');
    assert.equal(await page.locator('.level-select').inputValue(), 'intermediaire', 'niveau conservé après rechargement');
    await page.screenshot({ path: outDir + 'editeur-sombre.png' });
  });

  await step('Mobile (390 × 844) : panneaux escamotables', async () => {
    const m = await context.newPage();
    watch(m);
    await m.setViewportSize({ width: 390, height: 844 });
    await m.goto(BASE);
    await m.locator('[data-testid=project-card]').first().click();
    await m.waitForSelector('[data-testid=viewport]');
    await m.waitForTimeout(500);
    const scrollW = await m.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(scrollW <= 390, 'pas de défilement horizontal');
    await m.screenshot({ path: outDir + 'mobile.png' });
    await m.click('.panel-toggle.right');
    await m.waitForTimeout(300);
    await m.screenshot({ path: outDir + 'mobile-proprietes.png' });
    await m.close();
  });

  assert.deepEqual(errors, [], 'aucune erreur JavaScript');
  console.log('Phase 2 — booléens (Manifold)');
  {
    const t0 = Date.now();
    const name = 'Phase 2 : soustraction réelle (plaque 60×25×4 percée d’un cylindre Ø5), export STL, rechargement';
    await page.goto(BASE);
    await page.click('[data-testid=new-project]');
    await page.fill('[data-testid=prompt-input]', 'Plaque percée');
    await page.click('[data-testid=dialog-confirm]');
    await page.waitForFunction(() => !!window.__formalab);
    const ids = await page.evaluate(() => {
      const { store } = window.__formalab;
      const a = store.addShape('box', { params: { length: 60, width: 25, height: 4 } });
      store.updateTransform(a, { position: [0, 0, 2] });
      const c = store.addShape('cylinder', { params: { diameter: 5, height: 10, segments: 64 } });
      store.updateTransform(c, { position: [0, 0, 2] });
      store.select([a, c]);
      return [a, c];
    });
    await page.waitForSelector('[data-testid=boolean-tools]:not([data-status=loading])', { timeout: 30000 });
    const status = await page.getAttribute('[data-testid=boolean-tools]', 'data-status');
    if (process.env.SKIP_BOOLEAN_E2E === '1') {
      // Tâche « verifier » de la CI : les booléens sont jugés par la tâche séparée « validation-manifold » (visible, jamais masquée).
      results.push(['IGNORÉ', name, Date.now() - t0]);
      console.log(`  ○ ${name}\n    NON EXÉCUTÉ ICI : jugé par la tâche « validation-manifold » (SKIP_BOOLEAN_E2E=1)`);
    } else if (status !== 'ready') {
      const reason = (await page.locator('[data-testid=boolean-tools] .warn-text').textContent().catch(() => '')) ?? '';
      assert.ok(!REQUIRE_MANIFOLD, 'REQUIRE_MANIFOLD=1 mais les booléens sont indisponibles : ' + reason);
      assert.equal(await page.locator('[data-testid=bool-subtract]').isDisabled(), true, 'boutons grisés quand indisponible');
      results.push(['IGNORÉ', name, Date.now() - t0]);
      console.log(`  ○ ${name}\n    NON EXÉCUTÉ : ${reason.trim()}`);
    } else {
      await step(name, async () => {
        // Diagnostic : si une attente échoue, on indique QUELLE étape et ce que voit l'interface (jamais de message muet).
        const consoleLines = [];
        const onConsole = (m) => { if (['error', 'warning'].includes(m.type())) consoleLines.push(`[${m.type()}] ${m.text()}`.slice(0, 300)); };
        const onPageError = (e) => consoleLines.push('[exception] ' + String(e).slice(0, 300));
        page.on('console', onConsole); page.on('pageerror', onPageError);
        const diag = async (etape) => {
          const toasts = await page.locator('.toast').allTextContents().catch(() => []);
          const objs = await page.evaluate(() => window.__formalab?.store.getState().doc.objects.map((o) => `${o.kind}:${o.name}`)).catch(() => null);
          const panel = (await page.locator('[data-testid=boolean-tools]').textContent().catch(() => '')) ?? '';
          return `ÉCHEC À L’ÉTAPE « ${etape} »\n  messages affichés : ${JSON.stringify(toasts)}\n  objets du projet : ${JSON.stringify(objs)}\n  panneau booléen : ${panel.trim().slice(0, 300)}\n  console : ${JSON.stringify(consoleLines.slice(0, 8))}`;
        };
        await page.click('[data-testid=bool-subtract]');
        try {
          await page.waitForFunction(() => window.__formalab.store.getState().doc.objects.length === 1 && window.__formalab.store.getState().doc.objects[0].kind === 'mesh', null, { timeout: 30000 });
        } catch { throw new Error(await diag('calcul de la soustraction')); }
        // Annuler / rétablir AVANT le rechargement (l'historique n'est conservé que pendant la session).
        await page.mouse.click(700, 150);
        await page.keyboard.press('Control+z');
        try {
          await page.waitForFunction(() => window.__formalab.store.getState().doc.objects.length === 2, null, { timeout: 10000 });
        } catch { throw new Error(await diag('annuler la soustraction (doit rendre les deux objets)')); }
        await page.keyboard.press('Control+y');
        try {
          await page.waitForFunction(() => window.__formalab.store.getState().doc.objects.length === 1, null, { timeout: 10000 });
        } catch { throw new Error(await diag('rétablir la soustraction')); }
        await page.click('[data-testid=save]');
        await page.waitForTimeout(400);
        await page.reload();
        try {
          await page.waitForFunction(() => window.__formalab?.store.getState().doc.objects.length === 1, null, { timeout: 30000 });
        } catch { throw new Error(await diag('rechargement du projet enregistré')); }
        page.off('console', onConsole); page.off('pageerror', onPageError);
        await page.click('[data-testid=export-open]');
        const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=export-confirm]')]);
        const b = readFileSync(await download.path());
        const m = weldVertices(parseSTL(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
        const r = analyzeTopology(m);
        assert.ok(r.isWatertight && r.nonManifoldEdges === 0, 'solide fermé');
        assert.equal(r.eulerCharacteristic, 0, 'trou traversant (genre 1)');
        const expected = 6000 - 32 * 2.5 * 2.5 * Math.sin((2 * Math.PI) / 64) * 4;
        assert.ok(Math.abs(r.volume - expected) < expected * 1e-4, `volume ${r.volume} ≠ ${expected}`);
        assert.deepEqual(bboxSize(meshBBox(m)).map((v) => +v.toFixed(3)), [60, 25, 4]);
        await page.screenshot({ path: outDir + 'plaque-percee.png' });
      });
    }
  }

  console.log('Phase 3 — apprentissage');
  await step('Phase 3 : glossaire (accueil, recherche sans accents, renvois, lien depuis l’aide)', async () => {
    await page.goto(BASE);
    await page.click('[data-testid=glossary]');
    await page.waitForSelector('[data-testid=glossary-list]');
    const total = await page.locator('[data-testid=glossary-entry]').count();
    assert.ok(total >= 40, total + ' définitions');
    await page.fill('[data-testid=glossary-search]', 'echelle');
    await page.locator('[data-testid=glossary-entry]').first().locator('h2', { hasText: 'Échelle' }).waitFor();
    await page.fill('[data-testid=glossary-search]', 'surplomb');
    await page.locator('[data-testid=glossary-entry]').first().locator('button', { hasText: 'Support' }).click();
    await page.locator('[data-testid=glossary-entry]').first().locator('h2', { hasText: 'Support' }).waitFor();
    await page.click('button.chip:has-text("Impression 3D")');
    await page.fill('[data-testid=glossary-search]', '');
    const imp = await page.locator('[data-testid=glossary-entry] .chip').allTextContents();
    assert.ok(imp.length > 5 && imp.every((t) => t === 'Impression 3D'));
    await page.screenshot({ path: outDir + 'glossaire.png' });
    await page.goto(BASE);
    await page.locator('[data-testid=project-card]').first().click();
    await page.waitForSelector('[data-testid=help-glossary]');
    await page.click('[data-testid=help-glossary]');
    await page.waitForSelector('[data-testid=glossary-list]');
  });

  console.log('Phase 3 — tutoriels interactifs');
  await step('Phase 3 : tutoriel « Ma première forme » joué au clavier/souris, validation auto, progression sauvegardée', async () => {
    await page.goto(BASE);
    await page.click('[data-testid=tutorials]');
    await page.waitForSelector('[data-testid=tutorial-list]');
    // Le tutoriel nécessitant les booléens est clairement identifié quand le moteur n'est pas actif.
    const boolStatus = await page.evaluate(() => document.querySelector('[data-testid=tutorial-percer-trou] [data-testid=tutorial-unavailable]') !== null);
    const boolDisabled = await page.locator('[data-testid=start-percer-trou]').isDisabled();
    assert.equal(boolStatus, boolDisabled, 'tutoriel booléen : message et bouton cohérents');
    await page.click('[data-testid=start-premiere-forme]');
    await page.waitForSelector('[data-testid=tutorial-panel]');
    const step = () => page.getAttribute('[data-testid=tutorial-panel]', 'data-step');
    assert.equal(await step(), '0');
    // La mise en évidence cible le bon bouton.
    await page.waitForSelector('[data-testid=add-cube].tuto-target');
    // Un indice sur demande.
    await page.click('[data-testid=tutorial-hint-btn]');
    await page.waitForSelector('[data-testid=tutorial-hint]');
    await page.click('[data-testid=add-cube]');
    await page.waitForFunction(() => document.querySelector('[data-testid=tutorial-panel]')?.getAttribute('data-step') === '1');
    await page.waitForSelector('[data-testid=pos-x].tuto-target');
    await page.fill('[data-testid=pos-x]', '30');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('[data-testid=tutorial-panel]')?.getAttribute('data-step') === '2');
    await page.screenshot({ path: outDir + 'tutoriel.png' });
    // Quitter puis reprendre : la progression (étape 3/6) est conservée.
    await page.waitForFunction(() => document.querySelector('[data-testid=save-status]')?.className.includes('saved'), null, { timeout: 8000 }); // enregistrement automatique
    await page.click('[data-testid=tutorial-quit]');
    await page.waitForSelector('[data-testid=tutorial-panel]', { state: 'detached' });
    await page.goto(BASE + '#/tutoriels');
    await page.reload();
    await page.waitForSelector('[data-testid=tutorial-list]');
    assert.match(await page.locator('[data-testid=tutorial-premiere-forme]').innerText(), /étape 3\/6/);
    await page.click('[data-testid=start-premiere-forme]');
    await page.waitForSelector('[data-testid=tutorial-panel][data-step="2"]');
    // Passer l'étape, puis annuler/rétablir/enregistrer jusqu'à la fin.
    await page.click('[data-testid=tutorial-skip]');
    await page.waitForSelector('[data-testid=tutorial-panel][data-step="3"]');
    // L'historique n'est pas conservé après rechargement : on fait d'abord une vraie modification.
    await page.evaluate(() => { const { store } = window.__formalab; const o = store.getState().doc.objects[0]; store.updateTransform(o.id, { position: [40, 0, o.transform.position[2]] }); });
    await page.click('[data-testid=undo]');
    await page.waitForSelector('[data-testid=tutorial-panel][data-step="4"]');
    await page.click('[data-testid=redo]');
    await page.waitForSelector('[data-testid=tutorial-panel][data-step="5"]');
    await page.click('[data-testid=save]');
    await page.waitForSelector('[data-testid=tutorial-done]');
  });

  console.log('Phase 3 — création guidée');
  await step('Phase 3 : création guidée d’une boîte, dimensions annoncées = dimensions exportées', async () => {
    await page.goto(BASE);
    await page.click('[data-testid=guided]');
    await page.click('[data-testid=guided-boite]');
    await page.waitForSelector('[data-testid=guided-form]');
    await page.fill('[data-testid=guided-q-length]', '80');
    await page.keyboard.press('Enter');
    await page.fill('[data-testid=guided-q-lid]', '0');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /80,0 × 40,0 × 30,0 mm — 5 pièces/.test(document.querySelector('[data-testid=guided-summary]')?.textContent ?? ''));
    await page.click('[data-testid=guided-create]');
    await page.waitForFunction(() => window.__formalab?.store.getState().doc.objects.length === 5);
    await page.screenshot({ path: outDir + 'creation-guidee.png' });
    await page.click('[data-testid=export-open]');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=export-confirm]')]);
    const b = readFileSync(await download.path());
    const m = weldVertices(parseSTL(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
    assert.deepEqual(bboxSize(meshBBox(m)).map((v) => +v.toFixed(2)), [80, 40, 30]);
    // Les 5 pièces sont des formes modifiables : on change la hauteur du fond.
    const ok = await page.evaluate(() => window.__formalab.store.getState().doc.objects.every((o) => o.kind === 'primitive'));
    assert.ok(ok);
  });

  console.log('Phase 4 — vérification avant impression');
  await step('Phase 4 : onglet Vérifier, constats, mise en avant 3D, avertissement, correction annulable', async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.click('[data-testid=tab-check]');
    await page.click('[data-testid=run-check]');
    await page.waitForSelector('[data-testid=check-summary]', { state: 'attached' });
    await page.waitForSelector('[data-testid=check-summary]');
    assert.ok(await page.isVisible('[data-testid=check-disclaimer]'));
    assert.match(await page.textContent('[data-testid=check-disclaimer]'), /garantissent jamais|ne garantit/);
    // Les pièces de l'assistant se chevauchent : jamais présentées comme fusionnées.
    const overlap = await page.$('[data-testid=issue-overlap]');
    if (overlap) assert.match(await overlap.textContent(), /pas des solides fusionnés/);
    // Déplace un objet sous le plateau : l'erreur « sous le plateau » apparaît, la correction l'annule proprement.
    await page.evaluate(() => { const st = window.__formalab.store; const o = st.getState().doc.objects[0]; st.select([o.id]); });
    await page.evaluate(() => { const st = window.__formalab.store; const d = st.getState().doc; const o = d.objects[0];
      st.commit('test', { ...d, objects: d.objects.map((x) => x.id === o.id ? { ...x, transform: { ...x.transform, position: [x.transform.position[0], x.transform.position[1], x.transform.position[2] - 50] } } : x) }); });
    await page.click('[data-testid=run-check]');
    await page.waitForSelector('[data-testid=issue-below-plate]');
    await page.click('[data-testid=issue-below-plate] .issue-head');
    await page.screenshot({ path: outDir + 'verification.png' });
    const before = await page.evaluate(() => window.__formalab.store.getState().doc.objects.length);
    await page.click('[data-testid=issue-below-plate] [data-testid=fix-dropGroup]');
    await page.waitForFunction(() => !document.querySelector('[data-testid=issue-below-plate]'));
    await page.keyboard.press('Control+z');
    await page.click('[data-testid=run-check]');
    await page.waitForSelector('[data-testid=issue-below-plate]');
    assert.equal(await page.evaluate(() => window.__formalab.store.getState().doc.objects.length), before);
  });

  await step('Phase 4 : rouvrir l’assistant, conflit signalé, régénération, annulation, persistance après rechargement', async () => {
    await page.click('[data-testid=tab-objects]');
    await page.evaluate(() => { const st = window.__formalab.store; st.select([st.getState().doc.objects[1].id]); });
    await page.waitForSelector('[data-testid=guided-reopen]');
    const sizeX = () => page.evaluate(() => { const o = window.__formalab.store.getState().doc.objects; return o.length; });
    const n = await sizeX();
    await page.click('[data-testid=guided-reopen]');
    await page.fill('[data-testid=guided-edit-q-length]', '100');
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-testid=guided-conflicts]'); // « Fond » a été déplacé à la main plus haut
    await page.click('[data-testid=guided-mode-overwrite]');
    await page.screenshot({ path: outDir + 'assistant-regeneration.png' });
    await page.click('[data-testid=guided-regenerate]');
    const lenOf = () => page.evaluate(() => window.__formalab.store.getState().doc.guided[0].values.length);
    await page.waitForFunction(() => window.__formalab.store.getState().doc.guided[0].values.length === 100);
    assert.equal(await sizeX(), n);
    const minZ = await page.evaluate(() => Math.min(...window.__formalab.store.getState().doc.objects.map((o) => o.transform.position[2] - 0)));
    assert.ok(minZ > -1, 'les pièces sont de nouveau sur le plateau');
    await page.keyboard.press('Control+z');
    assert.equal(await lenOf(), 80);
    await page.keyboard.press('Control+y');
    assert.equal(await lenOf(), 100);
    // Sauvegarde, rechargement : les réponses reviennent.
    await page.click('[data-testid=save]');
    await page.waitForTimeout(600);
    await page.reload();
    await page.waitForFunction(() => !!window.__formalab?.store.getState().doc.guided);
    assert.equal(await lenOf(), 100);
  });

  console.log('Phase 5 — texte, SVG, formats');
  await step('Phase 5 : texte en relief créé, modifié (transformation conservée), annulable, enregistré', async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.click('[data-testid=add-text]');
    await page.fill('[data-testid=text-input]', 'Salut');
    await page.waitForFunction(() => /Dimensions finales/.test(document.querySelector('[data-testid=gen-preview]')?.textContent ?? ''));
    await page.click('[data-testid=text-confirm]');
    await page.waitForFunction(() => window.__formalab.store.getState().doc.objects.some((o) => o.recipe?.type === 'text'));
    await page.screenshot({ path: outDir + 'texte-relief.png' });
    const get = () => page.evaluate(() => { const o = window.__formalab.store.getState().doc.objects.find((x) => x.recipe?.type === 'text'); return { text: o.recipe.text, pos: o.transform.position, tri: o.mesh.indices.length / 3, id: o.id }; });
    const first = await get();
    assert.equal(first.text, 'Salut');
    await page.evaluate((id) => window.__formalab.store.nudgeSelected([15, 0, 0]), first.id);
    const moved = await get();
    await page.click('[data-testid=edit-recipe]');
    await page.fill('[data-testid=text-input]', 'Salut !!');
    await page.waitForFunction((n) => /triangles/.test(document.querySelector('[data-testid=gen-preview]')?.textContent ?? ''), 0);
    await page.waitForTimeout(500);
    await page.click('[data-testid=text-confirm]');
    await page.waitForFunction(() => window.__formalab.store.getState().doc.objects.some((o) => o.recipe?.text === 'Salut !!'));
    const after = await get();
    assert.deepEqual(after.pos, moved.pos, 'la position est conservée');
    assert.ok(after.tri > first.tri);
    await page.keyboard.press('Control+z');
    assert.equal((await get()).text, 'Salut');
  });
  await step('Phase 5 : import SVG (trou conservé), extrusion modifiable, 3MF et OBJ exportés et relus', async () => {
    await page.click('[data-testid=add-svg]');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60"><rect x="0" y="0" width="100" height="60"/><circle cx="50" cy="30" r="15"/><rect x="5" y="5" width="5" height="5" fill="none" stroke="red"/></svg>';
    await page.setInputFiles('[data-testid=svg-input]', { name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
    await page.waitForFunction(() => /Dimensions finales : 50,0 × 30,0 × 3,0 mm/.test(document.querySelector('[data-testid=gen-preview]')?.textContent ?? ''));
    assert.match(await page.textContent('[data-testid=gen-preview]'), /sans remplissage/);
    await page.click('[data-testid=svg-confirm]');
    await page.waitForFunction(() => window.__formalab.store.getState().doc.objects.some((o) => o.recipe?.type === 'svg'));
    const nObjs = await page.evaluate(() => window.__formalab.store.getState().doc.objects.filter((o) => o.visible).length);
    for (const [fmtId, ext] of [['fmt-3mf', '3mf'], ['fmt-obj', 'obj']]) {
      await page.click('[data-testid=export-open]');
      await page.getByLabel('Tout le projet (objets visibles)').check();
      await page.click(`[data-testid=${fmtId}]`);
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=export-confirm]')]);
      assert.ok(dl.suggestedFilename().endsWith('.' + ext));
      const buf = readFileSync(await dl.path());
      if (ext === '3mf') {
        const files = unzipStore(new Uint8Array(buf));
        assert.ok(files.length === 3 && files.every((f) => f.crcOk));
        const xml = new TextDecoder().decode(files.find((f) => f.name.endsWith('.model')).data);
        assert.equal((xml.match(/<object /g) ?? []).length, nObjs);
      } else {
        const t = buf.toString('utf8');
        assert.equal((t.match(/^o /gm) ?? []).length, nObjs);
      }
    }
    // Rechargement : la recette SVG survit (compatibilité des projets).
    await page.click('[data-testid=save]');
    await page.waitForTimeout(600);
    await page.reload();
    await page.waitForFunction(() => window.__formalab?.store.getState().doc.objects.some((o) => o.recipe?.type === 'svg' && o.recipe.svg.includes('circle')));
  });

  await step('Phase 5 : élément technique (rondelle) créé avec jeu, modifié, annulé, enregistré et rouvert', async () => {
    await page.click('[data-testid=add-tech]');
    await page.selectOption('[data-testid=tech-select]', 'rondelle');
    await page.waitForFunction(() => /Dimensions finales : 12,0 × 12,0 × 2,0 mm/.test(document.querySelector('[data-testid=gen-preview]')?.textContent ?? ''));
    await page.click('[data-testid=tech-confirm]');
    await page.waitForFunction(() => window.__formalab.store.getState().doc.objects.some((o) => o.recipe?.type === 'technical'));
    const rec = () => page.evaluate(() => { const o = window.__formalab.store.getState().doc.objects.find((x) => x.recipe?.type === 'technical'); return o.recipe.values; });
    assert.equal((await rec()).clearance, 0.2, 'le jeu par défaut vient du profil d’imprimante');
    await page.click('[data-testid=edit-recipe]');
    await page.fill('[data-testid=tech-q-outer]', '20');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /20,0 × 20,0 × 2,0 mm/.test(document.querySelector('[data-testid=gen-preview]')?.textContent ?? ''));
    await page.click('[data-testid=tech-confirm]');
    await page.waitForFunction(() => window.__formalab.store.getState().doc.objects.some((o) => o.recipe?.values?.outer === 20));
    await page.keyboard.press('Control+z');
    assert.equal((await rec()).outer, 12);
    await page.keyboard.press('Control+y');
    await page.click('[data-testid=save]');
    await page.waitForTimeout(600);
    await page.reload();
    await page.waitForFunction(() => window.__formalab?.store.getState().doc.objects.some((o) => o.recipe?.type === 'technical' && o.recipe.values.outer === 20));
  });

  await step('Phase 6 : import OBJ et 3MF (dimensions, fermeture du maillage, objets multiples)', async () => {
    const cube = extrudeShapes(groupContours([[[0, 0], [12, 0], [12, 12], [0, 12]]]), 7);
    const before = await page.evaluate(() => window.__formalab.store.getState().doc.objects.length);
    await page.setInputFiles('[data-testid=import-input]', [
      { name: 'cube-test.obj', mimeType: 'model/obj', buffer: Buffer.from(toOBJ([{ name: 'c', mesh: cube }])) },
      { name: 'deux.3mf', mimeType: 'model/3mf', buffer: Buffer.from(to3MF([{ name: 'P1', mesh: cube }, { name: 'P2', mesh: cube }])) },
    ]);
    await page.waitForFunction((n) => window.__formalab.store.getState().doc.objects.length === n + 3, before);
    const added = await page.evaluate((n) => window.__formalab.store.getState().doc.objects.slice(n).map((o) => ({ name: o.name, tri: o.mesh.indices.length / 3, w: o.source.watertight })), before);
    assert.deepEqual(added.map((o) => o.name), ['cube-test', 'P1', 'P2']);
    assert.ok(added.every((o) => o.w && o.tri === 12));
  });

  await step('Phase 6 : la carte « Vérification avant impression » de l’accueil ouvre l’onglet Vérifier', async () => {
    await page.click('[data-testid=save]');
    await page.waitForTimeout(400);
    await page.goto(BASE);
    await page.waitForSelector('[data-testid=check-print]');
    await page.click('[data-testid=check-print]');
    await page.waitForSelector('[data-testid=tab-check][aria-selected=true]');
  });

  console.log('Phase 2 — import STL');
  await step('Phase 2 : « Modifier un modèle existant » importe le STL exporté', async () => {
    await page.goto(BASE);
    await page.click('[data-testid=import-model]');
    await page.waitForSelector('[data-testid=import-prompt]');
    await page.setInputFiles('[data-testid=import-input]', stlPath);
    await page.waitForFunction(() => window.__formalab?.store.getState().doc.objects.length === 1);
    const o = await page.evaluate(() => { const o = window.__formalab.store.getState().doc.objects[0]; return { kind: o.kind, tri: o.source.triangles, wt: o.source.watertight }; });
    assert.deepEqual([o.kind, o.wt], ['mesh', true]);
    assert.equal(o.tri, 12, 'pavé : 12 triangles');
    await page.locator('[data-testid=properties]', { hasText: 'Modèle importé' }).waitFor();
    await page.screenshot({ path: outDir + 'import-stl.png' });
  });

  await step('Phase 2 : redimensionner le modèle importé, enregistrer, rouvrir', async () => {
    await setField('msize-x', 140); // STL exporté : 70 × 25 × 4 mm → échelle 2
    const sc = await page.evaluate(() => window.__formalab.store.getState().doc.objects[0].transform.scale);
    assert.ok(Math.abs(sc[0] - 2) < 1e-6 && Math.abs(sc[1] - 2) < 1e-6, 'proportions gardées : ' + sc);
    await page.click('[data-testid=save]');
    await page.waitForTimeout(300);
    await page.reload();
    await page.waitForFunction(() => window.__formalab?.store.getState().doc.objects.length === 1);
    const o = await page.evaluate(() => { const o = window.__formalab.store.getState().doc.objects[0]; return { kind: o.kind, n: o.mesh.indices.length, s: o.transform.scale[0] }; });
    assert.deepEqual(o, { kind: 'mesh', n: 36, s: 2 });
  });

  await step('Phase 2 : export du modèle importé redimensionné', async () => {
    await page.click('[data-testid=export-open]');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=export-confirm]')]);
    const b = readFileSync(await download.path());
    const m = weldVertices(parseSTL(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
    const r = analyzeTopology(m);
    assert.ok(r.isWatertight, 'fermé');
    assert.deepEqual(bboxSize(meshBBox(m)).map((v) => +v.toFixed(3)), [140, 50, 8]);
  });

  await step('Optimisation : l’import STL et la vérification passent par le Web Worker (script chargé, barre de progression disponible)', async () => {
    assert.ok(workerRequests >= 1, 'worker.js n’a jamais été demandé : le repli sur le fil principal a été utilisé');
  });
  await step('Phase 2 : fichier d’un format non pris en charge refusé avec un message', async () => {
    await page.setInputFiles('[data-testid=import-input]', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('bonjour') });
    await page.locator('.toast.error', { hasText: 'n’est pas un format pris en charge' }).waitFor();
    assert.equal(await page.evaluate(() => window.__formalab.store.getState().doc.objects.length), 1);
  });

} catch (e) {
  failed = true;
  await page.screenshot({ path: outDir + 'echec.png' }).catch(() => {});
} finally {
  await browser.close();
  server.close();
}

// Hors ligne (PWA) : contexte séparé, service worker forcé en local avec ?sw
{
  const server2 = await startServer(PORT + 1);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext();
  const p = await ctx.newPage();
  try {
    await step('PWA : fonctionnement hors connexion après mise en cache', async () => {
      await p.goto(`http://localhost:${PORT + 1}/?sw`);
      await p.waitForFunction(async () => (await navigator.serviceWorker.ready).active?.state === 'activated', null, { timeout: 15000 });
      await p.reload();
      await p.waitForFunction(() => !!navigator.serviceWorker.controller);
      await ctx.setOffline(true);
      server2.close();
      await p.reload();
      await p.waitForSelector('[data-testid=new-project]', { timeout: 10000 });
      // Ressources WebAssembly de Manifold : doivent être servies depuis le cache hors connexion.
      const mdir = new URL('../../dist/manifold/', import.meta.url).pathname;
      if (existsSync(mdir)) {
        for (const f of readdirSync(mdir).filter((n) => n.endsWith('.wasm') || n.endsWith('.js'))) {
          const ok = await p.evaluate(async (u) => { const r = await fetch(u); return r.ok ? (await r.arrayBuffer()).byteLength : -1; }, `./manifold/${f}`);
          assert.ok(ok > 0, `${f} indisponible hors connexion`);
        }
      } else assert.ok(!REQUIRE_MANIFOLD, 'dist/manifold/ absent alors que REQUIRE_MANIFOLD=1');
    });
  } catch {
    failed = true;
  } finally {
    await b.close();
    server2.close();
  }
}

const skipped = results.filter((r) => r[0] === 'IGNORÉ').length;
console.log(`\n${results.filter((r) => r[0] === 'OK').length}/${results.length - skipped} étapes réussies` + (skipped ? `, ${skipped} NON EXÉCUTÉE(S) (Manifold indisponible).` : '.'));
if (failed) process.exit(1);
