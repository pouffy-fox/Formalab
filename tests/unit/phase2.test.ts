import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EditorStore } from '../../src/core/editor/store';
import { emptyDoc, fromProjectFile, migrateDoc, toProjectFile, newProjectRecord } from '../../src/core/project/model';
import type { MeshObject } from '../../src/core/project/model';
import { exportMesh, objectWorldBBox } from '../../src/core/project/scene';
import { analyzeTopology, bboxCenter, meshBBox, signedVolume, transformMesh, weldVertices } from '../../src/core/geometry/mesh';
import { buildShape } from '../../src/core/geometry/shapes';
import { toAsciiSTL, toBinarySTL, parseSTL } from '../../src/core/io/stl';
import { importSTL } from '../../src/core/io/importStl';
import { compose } from '../../src/core/math/mat4';
import { MemoryBackend } from '../../src/core/storage/backend';
import { ProjectRepository } from '../../src/core/storage/projects';
import { createBackup, restoreBackup } from '../../src/core/storage/backup';

const near = (a: number, b: number, t = 1e-4, m = '') => assert.ok(Math.abs(a - b) <= t, `${m} ${a} ≠ ${b}`);
const buf = (u: ArrayBuffer | Uint8Array) => (u instanceof Uint8Array ? u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) : u) as ArrayBuffer;

test('symétrie : géométrie réellement miroir, export étanche et bien orienté', () => {
  const s = new EditorStore(emptyDoc());
  // Flèche pointant vers +X, tournée de 30° autour de Z : la symétrie X doit la faire pointer vers -X.
  const id = s.addShape('arrow');
  s.updateTransform(id, { position: [40, 10, 2.5], rotation: [0, 0, 30] });
  const before = exportMesh([s.getObject(id)!]);
  s.mirrorSelected(0);
  const o = s.getObject(id)!;
  const after = exportMesh([o]);
  // Chaque sommet x est l'opposé (par rapport au centre de la sélection, qui ne bouge pas).
  const cb = bboxCenter(meshBBox(before)), ca = bboxCenter(meshBBox(after));
  near(ca[0], cb[0], 1e-3, 'centre conservé');
  const mirroredPts = new Set<string>();
  for (let i = 0; i < before.positions.length; i += 3) mirroredPts.add([(2 * cb[0] - before.positions[i]).toFixed(2), before.positions[i + 1].toFixed(2), before.positions[i + 2].toFixed(2)].join());
  for (let i = 0; i < after.positions.length; i += 3) {
    assert.ok(mirroredPts.has([after.positions[i].toFixed(2), after.positions[i + 1].toFixed(2), after.positions[i + 2].toFixed(2)].join()), 'sommet miroir');
  }
  const r = analyzeTopology(weldVertices(parseSTL(toBinarySTL(after))));
  assert.ok(r.isWatertight);
  assert.ok(r.volume > 0, 'normales sortantes après miroir');
  near(r.volume, signedVolume(before), 0.05);
  s.undo();
  assert.deepEqual(s.getObject(id)!.transform.scale, [1, 1, 1]);
});

test('symétrie de deux objets : positions échangées autour du centre commun', () => {
  const s = new EditorStore(emptyDoc());
  const a = s.addShape('cube', { transform: { position: [-30, 0, 10], rotation: [0, 0, 0], scale: [1, 1, 1] } });
  const b = s.addShape('cube', { transform: { position: [50, 0, 10], rotation: [0, 0, 0], scale: [1, 1, 1] } });
  s.select([a, b]);
  s.mirrorSelected(0);
  assert.equal(s.getObject(a)!.transform.position[0], 50);
  assert.equal(s.getObject(b)!.transform.position[0], -30);
});

test('alignement et répartition', () => {
  const s = new EditorStore(emptyDoc());
  const ids = [
    s.addShape('cube', { params: { size: 10 }, transform: { position: [0, 0, 5], rotation: [0, 0, 0], scale: [1, 1, 1] } }),
    s.addShape('cube', { params: { size: 20 }, transform: { position: [30, 15, 10], rotation: [0, 0, 0], scale: [1, 1, 1] } }),
    s.addShape('cube', { params: { size: 10 }, transform: { position: [100, -20, 5], rotation: [0, 0, 0], scale: [1, 1, 1] } }),
  ];
  s.select(ids);
  s.alignSelected(1, 'min');
  for (const id of ids) near(objectWorldBBox(s.getObject(id)!).min[1], -25);
  s.alignSelected(2, 'max');
  for (const id of ids) near(objectWorldBBox(s.getObject(id)!).max[2], 20);
  s.distributeSelected(0);
  assert.deepEqual(ids.map((id) => s.getObject(id)!.transform.position[0]), [0, 50, 100]);
  s.alignSelected(0, 'center');
  for (const id of ids) near(s.getObject(id)!.transform.position[0], 50);
  assert.equal(s.getState().past.length, 3 + 4);
});

test('import STL : maillage soudé, centré, étanche, dimensions conservées', () => {
  const src = transformMesh(buildShape('torus', { diameter: 40, thickness: 8, segments: 48, tubeSegments: 16 }), compose([120, -40, 300], [20, 0, 0], [1, 1, 1]));
  for (const data of [toBinarySTL(src), buf(new TextEncoder().encode(toAsciiSTL(src)))]) {
    const res = importSTL(data);
    assert.ok(res.report.isWatertight, 'étanche');
    assert.equal(res.warnings.length, 0);
    const c = bboxCenter(meshBBox(res.mesh));
    for (const v of c) near(v, 0, 1e-3);
    near(res.report.volume, signedVolume(src), Math.abs(signedVolume(src)) * 1e-4);
  }
});

test('import STL : maillage ouvert signalé, fichier vide refusé, unité suspecte', () => {
  const cube = buildShape('box', { length: 10, width: 10, height: 10 });
  const open = { positions: cube.positions, indices: cube.indices.slice(0, 30) };
  const r = importSTL(toBinarySTL(open));
  assert.equal(r.report.isWatertight, false);
  assert.ok(r.warnings.some((w) => w.includes('ouvert')));
  assert.throws(() => importSTL(toBinarySTL({ positions: new Float32Array(), indices: new Uint32Array() })));
  const tiny = importSTL(toBinarySTL(buildShape('box', { length: 0.06, width: 0.025, height: 0.004 })));
  assert.ok(tiny.warnings.some((w) => w.includes('mètres')));
});

test('objet importé : édition, duplication partagée, export, sauvegarde et fichier projet', async () => {
  const s = new EditorStore(emptyDoc());
  const res = importSTL(toBinarySTL(buildShape('star', { diameter: 40, innerDiameter: 18, height: 5, points: 5 })));
  const id = s.addMesh(res.mesh, { name: 'Étoile importée', fileName: 'etoile.stl', watertight: true });
  near(objectWorldBBox(s.getObject(id)!).min[2], 0);
  s.updateParams(id, { size: 3 }); // sans effet : pas de paramètres
  s.updateTransform(id, { scale: [2, 2, 1] });
  s.duplicateSelected();
  const [a, b] = s.getState().doc.objects as MeshObject[];
  assert.equal(a.mesh, b.mesh, 'copie : maillage partagé, non dupliqué en mémoire');
  const exported = weldVertices(parseSTL(toBinarySTL(exportMesh([a]))));
  near(analyzeTopology(exported).volume, signedVolume(res.mesh) * 4, 0.5);

  // IndexedDB (backend mémoire = clonage structuré, comme IndexedDB)
  const repo = new ProjectRepository(new MemoryBackend());
  const p = await repo.create('Import');
  await repo.saveDoc(p.id, s.getState().doc);
  const loaded = (await repo.get(p.id))!.record.doc.objects[0] as MeshObject;
  assert.ok(loaded.mesh.positions instanceof Float32Array);
  assert.equal(loaded.mesh.indices.length, a.mesh.indices.length);

  // Fichier projet JSON (base64)
  const json = JSON.stringify(toProjectFile({ ...newProjectRecord('x'), doc: s.getState().doc }));
  assert.ok(json.length < (a.mesh.positions.byteLength + a.mesh.indices.byteLength) * 2 * 1.4 + 5000, 'encodage base64 compact (2 objets)');
  const back = fromProjectFile(JSON.parse(json)).record.doc.objects[0] as MeshObject;
  assert.deepEqual(Array.from(back.mesh.positions), Array.from(a.mesh.positions));
  assert.deepEqual(back.transform.scale, [2, 2, 1]);

  // Sauvegarde générale
  const b2 = new MemoryBackend();
  const repo2 = new ProjectRepository(b2);
  const p2 = await repo2.create('Avec maillage');
  await repo2.saveDoc(p2.id, s.getState().doc);
  const backup = JSON.stringify(await createBackup(b2));
  const fresh = new MemoryBackend();
  const rep = await restoreBackup(fresh, backup, false);
  assert.equal(rep.added, 1);
  const restored = (await new ProjectRepository(fresh).get(p2.id))!.record.doc.objects[0] as MeshObject;
  assert.equal(restored.mesh.indices.length, a.mesh.indices.length);
  assert.equal((await restoreBackup(b2, backup, false)).identical, 1, 'reconnu comme identique');
});

test('migration : maillage corrompu ignoré avec avertissement', () => {
  const { doc, warnings } = migrateDoc({ objects: [{ kind: 'mesh', name: 'cassé', mesh: { positions: 'pas du base64 !', indices: [0, 1, 99] } }] });
  assert.equal(doc.objects.length, 0);
  assert.equal(warnings.length, 1);
});
