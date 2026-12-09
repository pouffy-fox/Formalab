import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EditorStore } from '../../src/core/editor/store';
import { emptyDoc, migrateDoc } from '../../src/core/project/model';
import { objectWorldBBox, exportMesh } from '../../src/core/project/scene';
import { analyzeTopology, bboxSize, meshBBox, weldVertices } from '../../src/core/geometry/mesh';
import { MemoryBackend } from '../../src/core/storage/backend';
import { ProjectRepository, TRASH_RETENTION_MS } from '../../src/core/storage/projects';
import { loadSettings, saveSettings, DEFAULT_SETTINGS, sanitizeSettings } from '../../src/core/storage/settings';
import { toBinarySTL, parseSTL } from '../../src/core/io/stl';

const prm = (o: unknown) => (o as { params: Record<string, number> }).params;
const near = (a: number, b: number, t = 1e-6) => assert.ok(Math.abs(a - b) <= t, `${a} ≠ ${b}`);

test('ajout d’une forme : posée sur le plateau et sélectionnée', () => {
  const s = new EditorStore(emptyDoc());
  const id = s.addShape('box', { params: { length: 60, width: 25, height: 4 } });
  const o = s.getObject(id)!;
  near(objectWorldBBox(o).min[2], 0);
  assert.deepEqual(s.getState().selection, [id]);
});

test('deux formes ajoutées ne se superposent pas', () => {
  const s = new EditorStore(emptyDoc());
  const a = s.addShape('cube'), b = s.addShape('cube');
  const ba = objectWorldBBox(s.getObject(a)!), bb = objectWorldBBox(s.getObject(b)!);
  const overlapX = ba.min[0] < bb.max[0] && ba.max[0] > bb.min[0];
  const overlapY = ba.min[1] < bb.max[1] && ba.max[1] > bb.min[1];
  assert.ok(!(overlapX && overlapY));
});

test('annuler / rétablir / historique', () => {
  const s = new EditorStore(emptyDoc());
  const id = s.addShape('cylinder');
  s.updateParams(id, { diameter: 5 });
  s.updateTransform(id, { position: [1, 2, 3] });
  assert.equal(s.getState().past.length, 3);
  s.undo();
  assert.deepEqual(s.getObject(id)!.transform.position.slice(0, 2), [0, 0]);
  s.undo();
  assert.equal(prm(s.getObject(id)!).diameter, 20);
  s.redo();
  assert.equal(prm(s.getObject(id)!).diameter, 5);
  assert.ok(s.getState().canRedo);
  s.jumpTo(-1);
  assert.equal(s.getState().doc.objects.length, 0);
  s.redoTo(3);
  assert.deepEqual(s.getObject(id)!.transform.position, [1, 2, 3]);
  // Une nouvelle action efface le futur.
  s.undo();
  s.updateTransform(id, { rotation: [0, 0, 45] });
  assert.equal(s.getState().canRedo, false);
});

test('interaction continue = une seule entrée d’historique', () => {
  const s = new EditorStore(emptyDoc());
  const id = s.addShape('cube');
  const before = s.getState().past.length;
  s.beginInteraction('Déplacement');
  for (let i = 1; i <= 10; i++) {
    const o = s.getObject(id)!;
    s.previewDoc(s.withTransforms(s.getState().doc, new Map([[id, { ...o.transform, position: [i, 0, 10] as [number, number, number] }]])));
  }
  s.endInteraction();
  assert.equal(s.getState().past.length, before + 1);
  assert.equal(s.getObject(id)!.transform.position[0], 10);
  s.undo();
  assert.equal(s.getObject(id)!.transform.position[0], 0);
});

test('modifier la hauteur garde la base sur le plateau', () => {
  const s = new EditorStore(emptyDoc());
  const id = s.addShape('box');
  s.updateParams(id, { height: 50 });
  near(objectWorldBBox(s.getObject(id)!).min[2], 0, 1e-4);
});

test('duplication, copier-coller, suppression, verrouillage', () => {
  const s = new EditorStore(emptyDoc());
  const id = s.addShape('sphere');
  s.duplicateSelected();
  assert.equal(s.getState().doc.objects.length, 2);
  assert.match(s.getState().doc.objects[1].name, /\(copie\)$/);
  s.select([id]);
  s.copy();
  s.paste();
  s.paste();
  assert.equal(s.getState().doc.objects.length, 4);
  s.select([id]);
  s.setLocked([id], true);
  s.deleteSelected();
  assert.equal(s.getState().doc.objects.length, 4, 'objet verrouillé non supprimé');
  s.setLocked([id], false);
  s.select([id]);
  s.deleteSelected();
  assert.equal(s.getState().doc.objects.length, 3);
});

test('poser sur le plateau après rotation', () => {
  const s = new EditorStore(emptyDoc());
  const id = s.addShape('box', { params: { length: 40, width: 10, height: 10 } });
  s.updateTransform(id, { rotation: [0, 45, 0], position: [0, 0, 50] });
  s.dropSelectedToPlate();
  near(objectWorldBBox(s.getObject(id)!).min[2], 0, 1e-3);
});

test('export du scénario de validation (phase 1) : dimensions respectées', () => {
  const s = new EditorStore(emptyDoc());
  const plate = s.addShape('box', { params: { length: 60, width: 25, height: 4 } });
  s.updateTransform(plate, { position: [0, 0, 2] });
  const stl = toBinarySTL(exportMesh([s.getObject(plate)!]));
  const m = weldVertices(parseSTL(stl));
  const r = analyzeTopology(m);
  assert.ok(r.isWatertight);
  near(r.volume, 6000, 1e-2);
  assert.deepEqual(bboxSize(meshBBox(m)).map((v) => +v.toFixed(4)), [60, 25, 4]);
});

test('migration : document corrompu ou incomplet', () => {
  const { doc, warnings } = migrateDoc({ objects: [
    { kind: 'primitive', shape: 'box', params: { length: 'x' }, transform: { position: [1, 2] } },
    { kind: 'alien' },
  ] });
  assert.equal(doc.objects.length, 1);
  assert.equal((doc.objects[0] as { params: Record<string, number> }).params.length, 40);
  assert.deepEqual(doc.objects[0].transform.position, [0, 0, 0]);
  assert.equal(warnings.length, 1);
});

test('dépôt de projets : cycle complet', async () => {
  const repo = new ProjectRepository(new MemoryBackend());
  const p = await repo.create('Porte-clés');
  const s = new EditorStore(emptyDoc());
  const id = s.addShape('box', { params: { length: 60, width: 25, height: 4 } });
  await repo.saveDoc(p.id, s.getState().doc, 'data:image/png;base64,AAA');

  const loaded = (await repo.get(p.id))!;
  assert.equal(loaded.record.doc.objects[0].id, id);
  assert.equal(prm(loaded.record.doc.objects[0]).length, 60);
  assert.equal(loaded.record.objectCount, 1);

  await repo.updateMeta(p.id, { name: '  Mon porte-clés  ', favorite: true });
  const dup = (await repo.duplicate(p.id))!;
  let list = await repo.list();
  assert.equal(list.length, 2);
  assert.equal(list.find((x) => x.id === p.id)!.name, 'Mon porte-clés');
  assert.equal(dup.favorite, false);

  await repo.moveToTrash(p.id);
  list = await repo.list();
  assert.ok(list.find((x) => x.id === p.id)!.deletedAt);
  await repo.restore(p.id);
  assert.equal((await repo.list()).find((x) => x.id === p.id)!.deletedAt, null);

  await repo.moveToTrash(dup.id);
  assert.equal(await repo.purgeExpiredTrash(Date.now() + TRASH_RETENTION_MS + 1000), 1);
  assert.equal((await repo.list()).length, 1);

  const json = await repo.exportProject(p.id);
  const imported = await repo.importProject(json);
  assert.notEqual(imported.record.id, p.id, 'un import ne remplace jamais un projet');
  assert.equal(prm(imported.record.doc.objects[0]).width, 25);
  await assert.rejects(repo.importProject('{"foo":1}'));
  await assert.rejects(repo.importProject('pas du json'));
});

test('paramètres : valeurs par défaut, bornes, Neptune 4 Pro toujours présente', async () => {
  const b = new MemoryBackend();
  const s = await loadSettings(b);
  assert.equal(s.printers[0].name, 'Elegoo Neptune 4 Pro');
  assert.deepEqual([s.printers[0].bedX, s.printers[0].bedY, s.printers[0].maxZ], [225, 225, 265]);
  await saveSettings(b, { ...DEFAULT_SETTINGS, textScale: 9, theme: 'dark' });
  const s2 = await loadSettings(b);
  assert.equal(s2.textScale, 1.5);
  assert.equal(s2.theme, 'dark');
  const s3 = sanitizeSettings({ printers: [], activePrinterId: 'inconnu' } as never);
  assert.equal(s3.activePrinterId, 'elegoo-neptune-4-pro');
});

test('sauvegarde générale : restauration non destructive', async () => {
  const { createBackup, restoreBackup } = await import('../../src/core/storage/backup');
  const b = new MemoryBackend();
  const repo = new ProjectRepository(b);
  const p = await repo.create('A');
  await repo.create('B');
  const backup = JSON.stringify(await createBackup(b));
  // Restauration sur la même base : rien ne change
  let r = await restoreBackup(b, backup, false);
  assert.deepEqual([r.added, r.copies, r.identical], [0, 0, 2]);
  // Le projet A a été modifié depuis : la version sauvegardée revient en copie, l'actuelle est intacte
  const s = new EditorStore(emptyDoc());
  s.addShape('cube');
  await repo.saveDoc(p.id, s.getState().doc);
  r = await restoreBackup(b, backup, true);
  assert.equal(r.copies, 1);
  assert.equal((await repo.get(p.id))!.record.doc.objects.length, 1);
  assert.equal((await repo.list()).length, 3);
  // Base vide : tout est ajouté
  const fresh = new MemoryBackend();
  r = await restoreBackup(fresh, backup, true);
  assert.equal(r.added, 2);
  assert.ok(r.settingsRestored);
  await assert.rejects(restoreBackup(fresh, '{"app":"x"}', false));
});
