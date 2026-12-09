import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EditorStore } from '../../src/core/editor/store';
import { emptyDoc } from '../../src/core/project/model';
import type { BooleanEngine } from '../../src/core/geometry/boolean';
import { BooleanError, runBoolean } from '../../src/core/geometry/boolean';
import type { Mesh } from '../../src/core/geometry/mesh';
import { analyzeTopology, bboxSize, concatMeshes, meshBBox, weldVertices } from '../../src/core/geometry/mesh';
import { box } from '../../src/core/geometry/generators';
import { exportMesh, objectWorldBBox } from '../../src/core/project/scene';
import { parseSTL, toBinarySTL } from '../../src/core/io/stl';

const near = (a: number, b: number, rel = 1e-3) => assert.ok(Math.abs(a - b) <= Math.abs(b) * rel + 1e-6, `${a} ≉ ${b}`);

// ───────── Partie A : logique d'intégration (toujours exécutée, moteur factice) ─────────
const concatEngine: BooleanEngine = { name: 'factice', compute: async (_op, ms) => concatMeshes(ms) };
const emptyEngine: BooleanEngine = { name: 'vide', compute: async () => ({ positions: new Float32Array(0), indices: new Uint32Array(0) }) };
const openEngine: BooleanEngine = { name: 'ouvert', compute: async (_o, ms) => ({ positions: ms[0].positions, indices: ms[0].indices.slice(0, 30) }) };

test('booléens (logique) : opérandes invalides, résultat vide ou non fermé refusés', async () => {
  const b = box(10, 10, 10);
  const open: Mesh = { positions: b.positions, indices: b.indices.slice(0, 30) };
  await assert.rejects(runBoolean(concatEngine, 'union', [b]), BooleanError);
  await assert.rejects(runBoolean(concatEngine, 'union', [b, open]), /pas un solide fermé/);
  await assert.rejects(runBoolean(emptyEngine, 'intersect', [b, b]), /intersection est vide/);
  await assert.rejects(runBoolean(emptyEngine, 'subtract', [b, b]), /résultat est vide/);
  await assert.rejects(runBoolean(openEngine, 'union', [b, b]), /pas un solide valide/);
  const ok = await runBoolean(concatEngine, 'union', [b, box(5, 5, 5)]);
  assert.ok(ok.report.isWatertight);
});

test('booléens (store) : remplace les opérandes, un objet maillage, une seule annulation', async () => {
  const s = new EditorStore(emptyDoc());
  const a = s.addShape('box', { params: { length: 60, width: 25, height: 4 } });
  const c = s.addShape('cylinder', { params: { diameter: 5, height: 10 } });
  s.updateTransform(c, { position: [10, 0, 2] });
  s.select([a, c]);
  const before = s.getState().past.length;
  const id = await s.booleanSelected('subtract', concatEngine);
  const st = s.getState();
  assert.equal(st.doc.objects.length, 1);
  assert.equal(st.doc.objects[0].id, id);
  assert.equal(st.doc.objects[0].kind, 'mesh');
  assert.equal(st.past.length, before + 1);
  assert.deepEqual(st.selection, [id]);
  // La position monde du résultat est conservée (boîte englobante des deux opérandes).
  const bb = objectWorldBBox(st.doc.objects[0]);
  assert.ok(Math.abs(bb.min[0] + 30) < 1e-4 && Math.abs(bb.max[0] - 30) < 1e-4);
  s.undo();
  assert.equal(s.getState().doc.objects.length, 2);
  s.select([a]);
  await assert.rejects(s.booleanSelected('union', concatEngine), /au moins deux/);
});

// ───────── Partie B : vrais calculs Manifold (exécutés seulement si la bibliothèque est installée) ─────────
let engine: BooleanEngine | null = null;
let loadError = '';
try {
  const { loadManifoldEngine } = await import('../../src/core/geometry/manifoldEngine');
  engine = await loadManifoldEngine();
} catch (e) {
  loadError = String((e as Error).message ?? e);
}
const REQUIRED = process.env.REQUIRE_MANIFOLD === '1';
const mtest = (name: string, fn: (e: BooleanEngine) => Promise<void>) =>
  test(`Manifold : ${name}`, { skip: !engine && !REQUIRED ? `manifold-3d indisponible (${loadError}) — NON EXÉCUTÉ` : false }, async () => {
    assert.ok(engine, `REQUIRE_MANIFOLD=1 mais Manifold n'a pas pu être chargé : ${loadError}`);
    await fn(engine!);
  });

const polyArea = (r: number, n: number) => (n / 2) * r * r * Math.sin((2 * Math.PI) / n);

mtest('plaque 60×25×4 percée d’un cylindre Ø5 : solide valide, volume et dimensions exacts', async (e) => {
  const s = new EditorStore(emptyDoc());
  const plate = s.addShape('box', { params: { length: 60, width: 25, height: 4 } });
  s.updateTransform(plate, { position: [0, 0, 2] });
  const cyl = s.addShape('cylinder', { params: { diameter: 5, height: 10, segments: 64 } });
  s.updateTransform(cyl, { position: [0, 0, 2] });
  s.select([plate, cyl]);
  await s.booleanSelected('subtract', e);
  const o = s.getState().doc.objects[0];
  const m = weldVertices(exportMesh([o]));
  const r = analyzeTopology(m);
  assert.ok(r.isWatertight, 'étanche');
  assert.equal(r.nonManifoldEdges, 0);
  assert.equal(r.inconsistentEdges, 0);
  assert.equal(r.eulerCharacteristic, 0, 'un trou traversant : genre 1');
  near(r.volume, 6000 - polyArea(2.5, 64) * 4, 1e-4);
  assert.deepEqual(bboxSize(meshBBox(m)).map((v) => +v.toFixed(3)), [60, 25, 4]);
  // Exportation STL puis relecture : mêmes propriétés.
  const back = weldVertices(parseSTL(toBinarySTL(exportMesh([o]))));
  const rb = analyzeTopology(back);
  assert.ok(rb.isWatertight);
  near(rb.volume, r.volume, 1e-5);
});

mtest('union de deux pavés qui se chevauchent : volume = somme − recouvrement', async (e) => {
  const res = await runBoolean(e, 'union', [box(20, 10, 10), (await import('../../src/core/geometry/mesh')).translateMesh(box(20, 10, 10), [10, 0, 0])]);
  assert.ok(res.report.isWatertight);
  near(res.report.volume, 3000, 1e-5); // 2000 + 2000 − 1000
  assert.deepEqual(bboxSize(meshBBox(res.mesh)).map((v) => +v.toFixed(3)), [30, 10, 10]);
});

mtest('intersection : volume de la partie commune ; intersection vide refusée', async (e) => {
  const { translateMesh } = await import('../../src/core/geometry/mesh');
  const res = await runBoolean(e, 'intersect', [box(20, 10, 10), translateMesh(box(20, 10, 10), [10, 0, 0])]);
  near(res.report.volume, 1000, 1e-5);
  assert.deepEqual(bboxSize(meshBBox(res.mesh)).map((v) => +v.toFixed(3)), [10, 10, 10]);
  await assert.rejects(runBoolean(e, 'intersect', [box(5, 5, 5), translateMesh(box(5, 5, 5), [50, 0, 0])]), /intersection est vide/);
});

mtest('soustraction sans recouvrement : la base est inchangée ; soustraire plusieurs objets', async (e) => {
  const { translateMesh } = await import('../../src/core/geometry/mesh');
  const away = await runBoolean(e, 'subtract', [box(20, 10, 10), translateMesh(box(5, 5, 5), [50, 0, 0])]);
  near(away.report.volume, 2000, 1e-6);
  const two = await runBoolean(e, 'subtract', [box(20, 10, 10), translateMesh(box(2, 20, 20), [-5, 0, 0]), translateMesh(box(2, 20, 20), [5, 0, 0])]);
  near(two.report.volume, 2000 - 2 * 2 * 10 * 10, 1e-5);
  assert.ok(two.report.isWatertight);
});

mtest('opérande non fermé refusé avant tout calcul', async (e) => {
  const b = box(10, 10, 10);
  await assert.rejects(runBoolean(e, 'union', [b, { positions: b.positions, indices: b.indices.slice(0, 30) }]), /pas un solide fermé/);
});
