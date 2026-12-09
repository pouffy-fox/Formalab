import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { EditorStore } from '../../src/core/editor/store';
import { emptyDoc } from '../../src/core/project/model';
import { TUTORIALS, TutorialRunner, tutorialAvailability } from '../../src/pedagogy/tutorials';
import { TOOL_HELP } from '../../src/pedagogy/help';
import { concatMeshes } from '../../src/core/geometry/mesh';
import { sanitizeSettings } from '../../src/core/storage/settings';

const drive = (id: string, startStep = 0) => {
  const store = new EditorStore(emptyDoc());
  const t = TUTORIALS.find((x) => x.id === id)!;
  const runner = new TutorialRunner(t, store.getState(), startStep);
  const progress: [number, boolean][] = [];
  runner.onProgress = (s, d) => progress.push([s, d]);
  store.subscribe(() => runner.update(store.getState()));
  return { store, runner, progress, emit: (e: string) => runner.emit(e, store.getState()) };
};

test('tutoriels : structure valide, cibles existantes dans l’interface, indices présents', () => {
  const src = (dir: string): string => readdirSync(dir).map((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? src(p) : p.endsWith('.tsx') ? readFileSync(p, 'utf8') : ''; }).join('\n');
  const ui = src('src/ui');
  const literals = new Set([...ui.matchAll(/(?:data-testid=|testId=)"([a-z0-9-]+)"/g)].map((m) => m[1]));
  const prefixes = [...ui.matchAll(/(?:data-testid=|testId=)\{`([a-z0-9-]*)\$\{/g)].map((m) => m[1]);
  for (const m of ui.matchAll(/testPrefix="([a-z]+)"/g)) for (const ax of 'xyz') literals.add(`${m[1]}-${ax}`);
  assert.equal(new Set(TUTORIALS.map((t) => t.id)).size, TUTORIALS.length);
  for (const t of TUTORIALS) {
    assert.ok(t.steps.length >= 3, t.id);
    for (const s of t.steps) {
      assert.ok(s.instruction.length > 20 && s.hint.length > 15, `${t.id}/${s.id}`);
      if (s.target) {
        const id = /data-testid=([a-z0-9-]+)/.exec(s.target)?.[1];
        assert.ok(id && (literals.has(id) || prefixes.some((p) => p && id.startsWith(p))), `${t.id}/${s.id} : cible ${s.target} introuvable dans l’interface`);
      }
    }
  }
  assert.ok(TOOL_HELP.boolean);
});

test('tutoriel « Ma première forme » : validation automatique de chaque manipulation', () => {
  const { store, runner, progress, emit } = drive('premiere-forme');
  const idx = () => runner.getView().stepIndex;
  assert.equal(idx(), 0);
  store.addShape('box'); assert.equal(idx(), 0, 'un pavé ne valide pas « ajouter un cube »');
  store.undo(); store.redo();
  const id = store.addShape('cube'); assert.equal(idx(), 1);
  store.updateTransform(id, { position: [30, 0, 0] }); assert.equal(idx(), 2);
  store.updateParams(id, { size: 30 }); assert.equal(idx(), 3);
  store.redo(); assert.equal(idx(), 3, 'rétablir sans annuler ne valide pas « annuler »');
  store.undo(); assert.equal(idx(), 4);
  store.redo(); assert.equal(idx(), 5);
  assert.equal(runner.getView().done, false);
  emit('saved');
  assert.equal(runner.getView().done, true);
  assert.deepEqual(progress.at(-1), [6, true]);
  assert.deepEqual(progress.map((p) => p[0]), [1, 2, 3, 4, 5, 6]);
});

test('tutoriel « Plaque et cylindre » : dimensions et position vérifiées', () => {
  const { store, runner, emit } = drive('plaque-cylindre');
  const idx = () => runner.getView().stepIndex;
  const a = store.addShape('box'); assert.equal(idx(), 1);
  store.updateParams(a, { length: 60, width: 25 }); assert.equal(idx(), 1, 'hauteur manquante');
  store.updateParams(a, { height: 4 }); assert.equal(idx(), 2);
  store.updateTransform(a, { position: [0, 0, 2] });
  const c = store.addShape('cylinder'); assert.equal(idx(), 3);
  store.updateParams(c, { diameter: 5 }); assert.equal(idx(), 4);
  store.updateTransform(c, { position: [0, 0, 10] }); assert.equal(idx(), 4, 'Z incorrect');
  store.updateTransform(c, { position: [0, 0, 2] }); assert.equal(idx(), 5);
  emit('exported'); assert.equal(runner.getView().done, true);
});

test('tutoriel « Symétrie et alignement » : miroir, sélection multiple, alignement', () => {
  const { store, runner } = drive('symetrie-alignement');
  const idx = () => runner.getView().stepIndex;
  const f = store.addShape('arrow'); assert.equal(idx(), 1);
  store.mirrorSelected(0); assert.equal(idx(), 2);
  const c = store.addShape('cube'); assert.equal(idx(), 3);
  store.select([c]); assert.equal(idx(), 3);
  store.select([f, c]); assert.equal(idx(), 4);
  store.alignSelected(1, 'center'); assert.equal(idx(), 5);
  assert.equal(runner.getView().done, true);
});

test('tutoriel : reprise à une étape, indice, passer une étape, tutoriel booléen indisponible', async () => {
  const { runner, store, progress } = drive('premiere-forme', 2);
  assert.equal(runner.getView().stepIndex, 2);
  store.addShape('cube'); assert.equal(runner.getView().stepIndex, 2, 'les étapes déjà faites ne se revalident pas');
  runner.showHint(); assert.equal(runner.getView().hintShown, true);
  runner.skip(store.getState()); assert.equal(runner.getView().stepIndex, 3);
  assert.equal(runner.getView().hintShown, false, 'l’indice est remis à zéro à chaque étape');
  assert.deepEqual(progress.at(-1), [3, false]);

  const boolTuto = TUTORIALS.find((t) => t.requires === 'boolean')!;
  const off = tutorialAvailability(boolTuto, { state: 'unavailable' });
  assert.equal(off.available, false);
  assert.match((off as { reason: string }).reason, /Indisponible/);
  assert.equal(tutorialAvailability(boolTuto, { state: 'loading' }).available, false);
  assert.equal(tutorialAvailability(boolTuto, { state: 'ready' }).available, true);
  assert.equal(tutorialAvailability(TUTORIALS[0], { state: 'unavailable' }).available, true);
});

test('tutoriel booléen « Percer un trou » : validé avec un moteur de test', async () => {
  const { store, runner, emit } = drive('percer-trou');
  const engine = { name: 't', compute: async (_o: string, ms: Parameters<typeof concatMeshes>[0]) => concatMeshes(ms) };
  const idx = () => runner.getView().stepIndex;
  const a = store.addShape('box', { params: { length: 60, width: 25, height: 4 } }); assert.equal(idx(), 1);
  const c = store.addShape('cylinder', { params: { diameter: 5, height: 10 } }); assert.equal(idx(), 2);
  store.select([c, a]); assert.equal(idx(), 2, 'le cylindre ne doit pas être la base');
  store.select([a, c]); assert.equal(idx(), 3);
  await store.booleanSelected('subtract', engine); assert.equal(idx(), 4);
  emit('exported'); assert.equal(runner.getView().done, true);
});

test('progression des tutoriels : sauvegardée dans les paramètres, nettoyée si corrompue', () => {
  const s = sanitizeSettings({ tutorials: { a: { step: 3, done: false, projectId: 'p', updatedAt: 5 }, b: { step: -2, done: 'oui' }, c: null } } as never);
  assert.deepEqual(s.tutorials.a, { step: 3, done: false, projectId: 'p', updatedAt: 5 });
  assert.equal(s.tutorials.b.step, 0);
  assert.equal(s.tutorials.b.done, false);
  assert.equal(s.tutorials.c, undefined);
  assert.deepEqual(sanitizeSettings(undefined).tutorials, {});
});
