import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EditorStore } from '../../src/core/editor/store';
import { emptyDoc } from '../../src/core/project/model';
import { checkPrint } from '../../src/core/print/checks';
import type { PrintReport } from '../../src/core/print/checks';
import { NEPTUNE_4_PRO } from '../../src/core/printers/profiles';
import { flipMesh } from '../../src/core/print/fixes';
import { box } from '../../src/core/geometry/generators';
import { GUIDED_TEMPLATES, buildTemplate } from '../../src/core/guided/templates';
import { objectWorldBBox } from '../../src/core/project/scene';

const run = (s: EditorStore): PrintReport => checkPrint(s.getState().doc.objects, { printer: NEPTUNE_4_PRO });
const codes = (r: PrintReport) => r.issues.map((i) => i.code);
const find = (r: PrintReport, c: string) => r.issues.find((i) => i.code === c);

test('vérification : un cube posé sur le plateau n’a aucun problème certain', () => {
  const s = new EditorStore(emptyDoc());
  s.addShape('cube');
  const r = run(s);
  assert.equal(r.summary.errors, 0);
  assert.equal(r.issues.filter((i) => i.certainty === 'certain').length, 0, codes(r).join());
  assert.match(r.disclaimer, /ne garantissent jamais/);
});

test('vérification : volume d’impression (trop grand, dépasse, trop haut) et correction « ramener »', () => {
  const s = new EditorStore(emptyDoc());
  const id = s.addShape('box', { params: { length: 40, width: 40, height: 10 } });
  s.updateTransform(id, { position: [100, 0, 5] }); // bord à 120 > 112,5
  let r = run(s);
  const out = find(r, 'outside-bed')!;
  assert.ok(out && out.severity === 'error' && out.certainty === 'certain');
  assert.ok(out.lines.length > 0 && out.steps.length >= 2 && out.why.length > 20);
  assert.ok(s.applyFix(out.fix!, NEPTUNE_4_PRO));
  const b = objectWorldBBox(s.getObject(id)!);
  assert.ok(Math.abs(b.max[0] - 112.5) < 1e-3);
  assert.equal(codes(run(s)).includes('outside-bed'), false);
  s.undo();
  assert.ok(Math.abs(objectWorldBBox(s.getObject(id)!).max[0] - 120) < 1e-3, 'annulable');

  s.updateParams(id, { length: 300 });
  r = run(s);
  assert.ok(find(r, 'too-big'));
  assert.equal(find(r, 'too-big')!.fix, undefined, 'pas de correction automatique d’un objet trop grand');
  const t = new EditorStore(emptyDoc());
  const h = t.addShape('box', { params: { length: 10, width: 10, height: 280 } });
  assert.ok(find(run(t), 'too-big'));
  void h;
});

test('vérification : objet sous le plateau et objet flottant, correction par groupe', () => {
  const s = new EditorStore(emptyDoc());
  const a = s.addShape('cube');
  s.updateTransform(a, { position: [0, 0, 5] });
  const b = s.addShape('cube');
  s.updateTransform(b, { position: [50, 0, 30] }); // flotte, 20 mm au-dessus
  s.updateTransform(a, { position: [0, 0, -3] }); // enfoncé
  const r = run(s);
  const below = find(r, 'below-plate')!, fl = find(r, 'floating')!;
  assert.ok(below && fl);
  assert.equal(below.certainty, 'certain');
  assert.deepEqual(fl.objectIds, [b]);
  s.applyFix(below.fix!, NEPTUNE_4_PRO);
  s.applyFix(fl.fix!, NEPTUNE_4_PRO);
  const r2 = run(s);
  assert.equal(r2.summary.errors, 0, codes(r2).join());
  assert.equal(s.getState().past.at(-1)!.label.startsWith('Correction'), true);
});

test('vérification : un objet posé sur un autre n’est pas « flottant » (information seulement)', () => {
  const s = new EditorStore(emptyDoc());
  const a = s.addShape('box', { params: { length: 40, width: 40, height: 10 } });
  s.updateTransform(a, { position: [0, 0, 5] });
  const b = s.addShape('cube', { params: { size: 10 } });
  s.updateTransform(b, { position: [0, 0, 15] });
  const r = run(s);
  assert.equal(find(r, 'floating'), undefined);
  assert.ok(find(r, 'stacked') || find(r, 'touching'));
});

test('vérification : parois minces (estimation) ; épaisseurs correctes non signalées', () => {
  const s = new EditorStore(emptyDoc());
  s.addShape('box', { params: { length: 60, width: 25, height: 0.5 } });
  const w = find(run(s), 'thin-wall')!;
  assert.ok(w, 'plaque de 0,5 mm détectée');
  assert.equal(w.certainty, 'estimation');
  assert.equal(w.severity, 'warning', '0,5 mm ≥ buse de 0,4 mm');
  assert.ok(w.lines.length > 0, 'localisation');
  const f = new EditorStore(emptyDoc());
  f.addShape('box', { params: { length: 60, width: 25, height: 0.3 } });
  assert.equal(find(run(f), 'thin-wall')!.severity, 'error', 'plus fin que la buse');
  const ok = new EditorStore(emptyDoc());
  ok.addShape('box', { params: { length: 60, width: 25, height: 4 } });
  ok.addShape('tube', { params: { diameter: 40, wall: 2, height: 30, segments: 64 } });
  ok.addShape('sphere');
  assert.equal(find(run(ok), 'thin-wall'), undefined, codes(run(ok)).join());
});

test('vérification : surplombs et faible contact avec le plateau', () => {
  const s = new EditorStore(emptyDoc());
  s.addShape('sphere');
  const r = run(s);
  const ov = find(r, 'overhang')!;
  assert.ok(ov && ov.certainty === 'estimation' && ov.lines.length > 0);
  assert.ok(find(r, 'small-contact'), 'une sphère ne touche le plateau qu’en un point');
  const c = new EditorStore(emptyDoc());
  c.addShape('box');
  assert.equal(find(run(c), 'overhang'), undefined, 'un pavé n’a pas de surplomb');
  assert.equal(find(run(c), 'small-contact'), undefined);
  // Un T retourné : le dessous de la barre horizontale est un surplomb franc.
  const t = new EditorStore(emptyDoc());
  const stem = t.addShape('box', { params: { length: 10, width: 10, height: 30 } });
  const bar = t.addShape('box', { params: { length: 60, width: 10, height: 6 } });
  t.updateTransform(stem, { position: [0, 0, 15] });
  t.updateTransform(bar, { position: [0, 0, 33] });
  assert.ok(find(run(t), 'overhang'));
});

test('vérification : maillage ouvert, retourné, corrigé par retournement des faces', () => {
  const s = new EditorStore(emptyDoc());
  const b = box(20, 20, 20);
  const open = { positions: b.positions, indices: b.indices.slice(0, 30) };
  const id = s.addMesh(open, { name: 'ouvert', fileName: 'o.stl', watertight: false });
  const r = run(s);
  const o = find(r, 'open-mesh')!;
  assert.ok(o && o.severity === 'error' && o.certainty === 'certain' && o.lines.length >= 6);
  assert.equal(o.fix, undefined, 'pas de réparation automatique fiable d’un trou');
  assert.ok(o.steps.length >= 3);
  s.select([id]); s.deleteSelected();

  const inv = new EditorStore(emptyDoc());
  const iid = inv.addMesh(flipMesh(b), { name: 'retourné', fileName: 'r.stl', watertight: true });
  const ri = run(inv);
  const iv = find(ri, 'inverted')!;
  assert.ok(iv && iv.fix?.kind === 'flipNormals');
  assert.ok(inv.applyFix(iv.fix!, NEPTUNE_4_PRO));
  assert.equal(find(run(inv), 'inverted'), undefined);
  assert.equal(run(inv).summary.errors, 0);
  inv.undo();
  assert.ok(find(run(inv), 'inverted'), 'annulable');
  void iid;
});

test('vérification : chevauchement (non fusionné), inclusion, contact simple', () => {
  const s = new EditorStore(emptyDoc());
  const a = s.addShape('box', { params: { length: 20, width: 20, height: 20 } });
  const b = s.addShape('box', { params: { length: 20, width: 20, height: 20 } });
  s.updateTransform(a, { position: [0, 0, 10] });
  s.updateTransform(b, { position: [10, 0, 10] });
  let r = run(s);
  const ov = find(r, 'overlap')!;
  assert.ok(ov && ov.certainty === 'certain' && ov.severity === 'warning');
  assert.match(ov.title, /pas des solides fusionnés/);
  assert.match(ov.why, /pas validé/);
  assert.ok(ov.lines.length >= 6, 'croix de localisation');
  assert.equal(ov.fix!.requiresBoolean, true);
  assert.match(ov.fix!.label, /non validé/);

  s.updateTransform(b, { position: [20, 0, 10] });
  r = run(s);
  assert.equal(find(r, 'overlap'), undefined);
  assert.ok(find(r, 'touching'), 'face contre face');

  const c = new EditorStore(emptyDoc());
  const big = c.addShape('box', { params: { length: 40, width: 40, height: 40 } });
  const small = c.addShape('cube', { params: { size: 10 } });
  c.updateTransform(big, { position: [0, 0, 20] });
  c.updateTransform(small, { position: [0, 0, 20] });
  assert.ok(find(run(c), 'inside'));
});

test('vérification : les assemblages de la création guidée sont signalés comme non fusionnés, jamais comme validés', () => {
  const t = GUIDED_TEMPLATES.find((x) => x.id === 'porte-cles')!;
  const s = new EditorStore(emptyDoc());
  s.addParts(buildTemplate(t, {}), 'pk');
  const r = run(s);
  assert.ok(find(r, 'overlap'), 'l’anneau chevauche la plaquette');
  assert.equal(r.summary.errors, 0, codes(r).join());
  const box2 = new EditorStore(emptyDoc());
  box2.addParts(buildTemplate(GUIDED_TEMPLATES.find((x) => x.id === 'boite')!, {}), 'b');
  const rb = run(box2);
  assert.ok(find(rb, 'touching') || find(rb, 'overlap'));
  assert.equal(rb.summary.errors, 0, codes(rb).join());
});

test('vérification : objets masqués ignorés, rapport trié (erreurs d’abord) et identifiants stables', () => {
  const s = new EditorStore(emptyDoc());
  const a = s.addShape('cube');
  s.updateTransform(a, { position: [0, 0, 40] });
  const b = s.addShape('sphere');
  const hid = s.addShape('cube');
  s.setVisible([hid], false);
  const r = run(s);
  assert.equal(r.objectCount, 2);
  assert.ok(r.notes.some((n) => /masqué/.test(n)));
  const sev = r.issues.map((i) => i.severity);
  assert.deepEqual(sev, [...sev].sort((x, y) => ({ error: 0, warning: 1, info: 2 } as Record<string, number>)[x] - ({ error: 0, warning: 1, info: 2 } as Record<string, number>)[y]));
  assert.equal(new Set(r.issues.map((i) => i.id)).size, r.issues.length);
  void b;
});

test('gros modèles : les analyses non réalisées sont listées dans `skipped`, pas seulement en note', async () => {
  const { checkPrint: cp } = await import('../../src/core/print/checks');
  const { EditorStore: ES } = await import('../../src/core/editor/store');
  const { emptyDoc: ed } = await import('../../src/core/project/model');
  const { weldVertices: weld } = await import('../../src/core/geometry/mesh');
  const { NEPTUNE_4_PRO: P } = await import('../../src/core/printers/profiles');
  // Cube de 20 mm dont chaque face est découpée en 2·n² triangles (n = 160 → 307 200 triangles).
  const n = 160, pos: number[] = [], idx: number[] = [];
  const face = (o: number[], u: number[], v: number[]) => {
    const base = pos.length / 3;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pos.push(o[0] + (u[0] * i + v[0] * j) / n, o[1] + (u[1] * i + v[1] * j) / n, o[2] + (u[2] * i + v[2] * j) / n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = base + j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
  };
  const S = 20;
  face([0, 0, 0], [0, S, 0], [S, 0, 0]); face([0, 0, S], [S, 0, 0], [0, S, 0]);
  face([0, 0, 0], [S, 0, 0], [0, 0, S]); face([0, S, 0], [0, 0, S], [S, 0, 0]);
  face([0, 0, 0], [0, 0, S], [0, S, 0]); face([S, 0, 0], [0, S, 0], [0, 0, S]);
  const mesh = weld({ positions: new Float32Array(pos), indices: new Uint32Array(idx) }, 1e-5);
  assert.ok(mesh.indices.length / 3 > 300_000);
  const s = new ES(ed());
  s.addMesh(mesh, { name: 'Gros', fileName: 'gros.stl', watertight: true });
  const seen: number[] = [];
  const r = cp(s.getState().doc.objects, { printer: P, onProgress: (d, t) => seen.push(d / t) });
  assert.equal(r.skipped.length, 1);
  assert.match(r.skipped[0], /NON analysés/);
  assert.equal(seen[seen.length - 1], 1);
  assert.ok(r.issues.every((i) => i.code !== 'thin-wall'), 'aucune paroi mince inventée');
});
