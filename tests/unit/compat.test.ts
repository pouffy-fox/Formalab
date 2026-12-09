import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromProjectFile, migrateDoc, docToJSON } from '../../src/core/project/model';
import type { MeshObject } from '../../src/core/project/model';
import { MemoryBackend } from '../../src/core/storage/backend';
import { restoreBackup } from '../../src/core/storage/backup';
import { ProjectRepository } from '../../src/core/storage/projects';

const b64 = (a: Float32Array | Uint32Array) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');

// Fixtures écrites à la main au format des premières versions (sans guided, sans recipe, sans table de maillages partagés).
const legacyPrimitiveDoc = {
  formatVersion: 1,
  objects: [
    { id: 'a1', kind: 'primitive', name: 'Plaque', shape: 'box', params: { width: 60, depth: 25, height: 4 }, transform: { position: [0, 0, 2], rotation: [0, 0, 0], scale: [1, 1, 1] }, color: '#4f8cff', visible: true, locked: false },
    { id: 'a2', kind: 'primitive', name: 'Trou', shape: 'cylinder', params: { diameter: 5, height: 10 }, transform: { position: [0, 0, 2] } },
  ],
};
const tri = { positions: b64(new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10])), indices: b64(new Uint32Array([0, 2, 1, 0, 1, 3, 1, 2, 3, 0, 3, 2])) };

test('ancien projet (sans guided/recipe) : ouvert tel quel, rien perdu', () => {
  const { doc, warnings } = migrateDoc(legacyPrimitiveDoc);
  assert.equal(doc.objects.length, 2);
  assert.equal(doc.guided, undefined);
  assert.deepEqual(warnings, []);
  assert.equal(doc.objects[0].name, 'Plaque');
  // champs absents → valeurs par défaut sûres
  const hole = doc.objects[1];
  assert.deepEqual(hole.transform.scale, [1, 1, 1]);
  assert.equal(hole.visible, true);
});

test('ancien projet : maillage importé en ligne (sans table partagée) relu', () => {
  const raw = { formatVersion: 1, objects: [{ id: 'm1', kind: 'mesh', name: 'Import', mesh: tri, transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, color: '#888888', visible: true, locked: false }] };
  const { doc, warnings } = migrateDoc(raw);
  assert.equal(doc.objects.length, 1, warnings.join());
  const m = doc.objects[0] as MeshObject;
  assert.equal(m.kind, 'mesh');
  assert.equal(m.recipe, undefined);
});

test('projet corrompu : les objets valides sont gardés, les autres signalés', () => {
  const { doc, warnings } = migrateDoc({ formatVersion: 1, objects: [legacyPrimitiveDoc.objects[0], { kind: 'inconnu', name: 'X' }, null] });
  assert.equal(doc.objects.length, 1);
  assert.ok(warnings.length >= 1);
  assert.doesNotThrow(() => migrateDoc(undefined));
  assert.doesNotThrow(() => migrateDoc('nimporte quoi'));
});

test('format futur : avertissement, pas de perte ni de plantage', () => {
  const { doc, warnings } = migrateDoc({ ...legacyPrimitiveDoc, formatVersion: 99 });
  assert.equal(doc.objects.length, 2);
  assert.ok(warnings.some((w) => w.includes('plus récente')));
});

test('aller-retour docToJSON → migrateDoc stable (idempotent)', () => {
  const a = migrateDoc(legacyPrimitiveDoc).doc;
  const j1 = JSON.stringify(docToJSON(a));
  const b = migrateDoc(JSON.parse(j1)).doc;
  assert.equal(JSON.stringify(docToJSON(b)), j1);
});

test('fichier projet ancien : import crée un NOUVEAU projet (jamais d’écrasement)', () => {
  const file = { app: 'FormaLab 3D', type: 'project', formatVersion: 1, project: { id: 'old', name: 'Vieux', doc: legacyPrimitiveDoc } };
  const { record } = fromProjectFile(file);
  assert.notEqual(record.id, 'old');
  assert.equal(record.objectCount, 2);
  assert.throws(() => fromProjectFile({ app: 'Autre' }), /pas un projet/);
});

test('ancienne sauvegarde : restaurée, un projet existant n’est jamais écrasé', async () => {
  const b = new MemoryBackend();
  const repo = new ProjectRepository(b);
  const backup = { app: 'FormaLab 3D', type: 'backup', formatVersion: 1, exportedAt: '2026-01-01', projects: [
    { id: 'p1', name: 'Ancien', createdAt: 1, updatedAt: 2, favorite: false, folder: '', deletedAt: null, thumbnail: null, objectCount: 2, doc: legacyPrimitiveDoc },
  ] };
  const r1 = await restoreBackup(b, JSON.stringify(backup), false);
  assert.equal(r1.added, 1);
  // l'utilisateur modifie ensuite le projet ; une 2e restauration ne doit pas l'écraser
  const rec = (await repo.list()).find((p) => p.id === 'p1')!;
  await b.put('projects', 'p1', { ...rec, name: 'Modifié', updatedAt: 999 });
  const r2 = await restoreBackup(b, JSON.stringify(backup), false);
  assert.equal(r2.copies, 1);
  assert.equal(((await b.get<{ name: string }>('projects', 'p1'))!).name, 'Modifié');
});
