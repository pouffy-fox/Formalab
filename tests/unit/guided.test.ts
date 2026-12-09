import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EditorStore } from '../../src/core/editor/store';
import { emptyDoc } from '../../src/core/project/model';
import { GUIDED_TEMPLATES, buildTemplate, defaultValues, sanitizeValues } from '../../src/core/guided/templates';
import { exportMesh, objectWorldBBox, objectsBBox, objectWorldMesh } from '../../src/core/project/scene';
import { analyzeTopology, bboxSize, meshBBox, weldVertices } from '../../src/core/geometry/mesh';
import { parseSTL, toBinarySTL } from '../../src/core/io/stl';
import { NEPTUNE_4_PRO } from '../../src/core/printers/profiles';

const extremes = (t: (typeof GUIDED_TEMPLATES)[number]) => [
  defaultValues(t),
  Object.fromEntries(t.questions.map((x) => [x.key, x.min])),
  Object.fromEntries(t.questions.map((x) => [x.key, x.max])),
  {},
  Object.fromEntries(t.questions.map((x) => [x.key, 'n’importe quoi'])),
];

test('assistants : chaque pièce de chaque modèle est un solide fermé, aux valeurs par défaut et aux extrêmes', () => {
  for (const t of GUIDED_TEMPLATES) {
    for (const vals of extremes(t)) {
      const s = new EditorStore(emptyDoc());
      const ids = s.addParts(buildTemplate(t, vals), t.title);
      assert.ok(ids.length >= 2, t.id);
      for (const o of s.getState().doc.objects) {
        const r = analyzeTopology(weldVertices(objectWorldMesh(o)));
        assert.ok(r.isWatertight && r.volume > 0, `${t.id}/${o.name} non fermé`);
        assert.equal(r.nonManifoldEdges, 0);
      }
      // Posé sur le plateau, centré, une seule entrée d'historique, sélection = l'assemblage.
      const bb = objectsBBox(s.getState().doc.objects);
      assert.ok(Math.abs(bb.min[2]) < 1e-3, `${t.id} posé sur le plateau`);
      assert.ok(Math.abs((bb.min[0] + bb.max[0]) / 2) < 1e-3 && Math.abs((bb.min[1] + bb.max[1]) / 2) < 1e-3, `${t.id} centré`);
      assert.equal(s.getState().past.length, 1);
      assert.equal(s.getState().selection.length, ids.length);
      s.undo();
      assert.equal(s.getState().doc.objects.length, 0);
    }
  }
});

test('assistants : dimensions annoncées et export STL', () => {
  const dims = (id: string, vals: Record<string, number>) => {
    const t = GUIDED_TEMPLATES.find((x) => x.id === id)!;
    const s = new EditorStore(emptyDoc());
    s.addParts(buildTemplate(t, vals), t.title);
    const m = exportMesh(s.getState().doc.objects);
    const back = weldVertices(parseSTL(toBinarySTL(m)));
    assert.ok(back.indices.length === m.indices.length);
    return bboxSize(meshBBox(m)).map((v) => +v.toFixed(2));
  };
  assert.deepEqual(dims('pot', { diameter: 60, height: 60 }), [60, 60, 60]);
  const boite = dims('boite', { length: 60, width: 40, height: 30, lid: 0 });
  assert.deepEqual(boite, [60, 40, 30]);
  const avecCouvercle = dims('boite', { length: 60, width: 40, height: 30, lid: 1 });
  assert.equal(avecCouvercle[0], 60);
  assert.equal(avecCouvercle[2], 30);
  assert.ok(avecCouvercle[1] > 40 + 12, 'le couvercle est posé à côté');
  const pk = dims('porte-cles', { length: 50, width: 25, thickness: 4 });
  assert.equal(pk[2], 4);
  assert.ok(pk[0] > 50, 'l’anneau dépasse à gauche');
});

test('assistants : porte-clés — l’anneau est soudé à la plaquette et son trou reste libre', () => {
  const t = GUIDED_TEMPLATES.find((x) => x.id === 'porte-cles')!;
  for (const vals of extremes(t)) {
    const parts = buildTemplate(t, vals);
    const [plate, ring] = parts;
    const pb = (plate.params.length as number) / 2;
    const rx = ring.position[0], hole = ring.params.hole, D = ring.params.diameter;
    assert.ok(rx + hole / 2 <= -pb + 1e-9, 'le trou ne rencontre pas la plaquette');
    assert.ok(rx + D / 2 > -pb + 0.5, 'la couronne chevauche la plaquette');
    assert.ok((D - hole) / 2 >= 1.5 - 1e-9, 'paroi de l’anneau ≥ 1,5 mm');
  }
});

test('assistants : boîte — parois jointives et couvercle avec jeu', () => {
  const t = GUIDED_TEMPLATES.find((x) => x.id === 'boite')!;
  const s = new EditorStore(emptyDoc());
  s.addParts(buildTemplate(t, { length: 60, width: 40, height: 30, wall: 2, lid: 1 }), 'b');
  const o = (n: string) => objectWorldBBox(s.getState().doc.objects.find((x) => x.name === n)!);
  const floor = o('Fond'), front = o('Paroi avant'), left = o('Paroi gauche');
  assert.ok(Math.abs(front.min[2] - floor.max[2]) < 1e-3, 'paroi posée sur le fond');
  const back = o('Paroi arrière');
  assert.ok(Math.abs(left.min[1] - front.max[1]) < 1e-3 && Math.abs(left.max[1] - back.min[1]) < 1e-3, 'parois latérales jointives entre avant et arrière');
  const ergot = o('Ergot du couvercle'), lid = o('Couvercle');
  assert.ok(Math.abs(ergot.min[2] - lid.max[2]) < 1e-3);
  const inner = 60 - 2 * 2;
  assert.ok(ergot.max[0] - ergot.min[0] < inner, 'jeu pour que l’ergot rentre');
});

test('assistants : support — dossier incliné, soudé au socle, tient sur le volume d’impression', () => {
  const t = GUIDED_TEMPLATES.find((x) => x.id === 'support-telephone')!;
  for (const vals of extremes(t)) {
    const s = new EditorStore(emptyDoc());
    s.addParts(buildTemplate(t, vals), 's');
    const objs = s.getState().doc.objects;
    const base = objectWorldBBox(objs.find((x) => x.name === 'Socle')!);
    const back = objectWorldBBox(objs.find((x) => x.name === 'Dossier')!);
    assert.ok(back.min[2] < base.max[2] - 0.1, 'le dossier pénètre dans le socle (soudure)');
    assert.ok(back.max[2] > base.max[2], 'le dossier dépasse du socle');
  }
  // Valeurs par défaut : tient dans le volume de la Neptune 4 Pro.
  const s = new EditorStore(emptyDoc());
  s.addParts(buildTemplate(t, {}), 's');
  const size = bboxSize(objectsBBox(s.getState().doc.objects));
  assert.ok(size[0] <= NEPTUNE_4_PRO.bedX && size[1] <= NEPTUNE_4_PRO.bedY && size[2] <= NEPTUNE_4_PRO.maxZ);
});

test('assistants : réponses bornées, virgule décimale acceptée, ajout à côté d’objets existants', () => {
  const t = GUIDED_TEMPLATES.find((x) => x.id === 'pot')!;
  const v = sanitizeValues(t, { diameter: '1e9', height: '-5', wall: '2,4', base: 'abc' });
  assert.equal(v.diameter, 150);
  assert.equal(v.height, 25);
  assert.equal(v.wall, 2.4);
  assert.equal(v.base, 4);
  const s = new EditorStore(emptyDoc());
  s.addShape('cube');
  const before = objectsBBox(s.getState().doc.objects);
  s.addParts(buildTemplate(t, {}), 'pot');
  const after = s.getState().doc.objects.slice(1);
  const pb = objectsBBox(after);
  assert.ok(pb.min[0] >= before.max[0] + 9.99, 'placé à droite des objets existants');
  assert.ok(Math.abs(pb.min[2]) < 1e-3);
});

// ---- Phase 4 : persistance et régénération ----
import { EditorStore as ES2 } from '../../src/core/editor/store';
import { emptyDoc as ed2, migrateDoc as mig2, docToJSON as d2j } from '../../src/core/project/model';
import { GUIDED_TEMPLATES as TPL, buildTemplate as bt, defaultValues as dv } from '../../src/core/guided/templates';
import { objectsBBox as obb2 } from '../../src/core/project/scene';
import { bboxSize as bs2 } from '../../src/core/geometry/mesh';

const boxTpl = TPL.find((t) => t.id === 'boite')!;
function mk(values?: Record<string, number>) {
  const s = new ES2(ed2());
  const v = { ...dv(boxTpl), ...values };
  s.addParts(bt(boxTpl, v), boxTpl.title, { templateId: boxTpl.id, values: v });
  return s;
}
const size = (s: ES2) => bs2(obb2(s.getState().doc.objects)).map((x) => +x.toFixed(2));

test('guidé : réponses persistées, survivent à JSON + migration', () => {
  const s = mk({ length: 90 });
  const doc = s.getState().doc;
  assert.equal(doc.guided?.length, 1);
  const back = mig2(JSON.parse(JSON.stringify(d2j(doc)))).doc;
  assert.equal(back.guided?.[0].values.length, 90);
  assert.equal(back.guided?.[0].parts.length, doc.objects.length);
});

test('guidé : régénération sans modification manuelle, annulable en une étape', () => {
  const s = mk();
  const before = size(s);
  const inst = s.getState().doc.guided![0];
  const plan = s.planGuided(inst.id, { ...inst.values, length: 120 })!;
  assert.equal(plan.conflicts.length, 0);
  const hist = s.getState().past.length;
  s.regenerateGuided(inst.id, { ...inst.values, length: 120 }, 'preserve');
  assert.equal(size(s)[0], 120);
  assert.equal(s.getState().past.length, hist + 1);
  assert.equal(s.getState().doc.guided![0].values.length, 120);
  s.undo();
  assert.deepEqual(size(s), before);
});

test('guidé : modification manuelle = conflit ; préserver ou écraser ; apparence toujours conservée', () => {
  const s = mk();
  const inst = s.getState().doc.guided![0];
  const target = s.getState().doc.objects[1];
  s.updateParams(target.id, { height: 77 });
  s.setColor([target.id], '#123456');
  s.rename(target.id, 'Mon nom');
  const nv = { ...inst.values, length: 100 };
  const plan = s.planGuided(inst.id, nv)!;
  assert.ok(plan.conflicts.length >= 1);
  s.regenerateGuided(inst.id, nv, 'preserve');
  const kept = s.getState().doc.objects.find((o) => o.id === target.id) as any;
  assert.equal(kept.params.height, 77);
  assert.equal(kept.name, 'Mon nom');
  s.undo();
  s.regenerateGuided(inst.id, nv, 'overwrite');
  const ov = s.getState().doc.objects.find((o) => o.id === target.id) as any;
  assert.notEqual(ov.params.height, 77);
  assert.equal(ov.color, '#123456');
});

test('guidé : déplacer tout l’assemblage n’est pas un conflit ; pièce supprimée recréée', () => {
  const s = mk();
  const inst = s.getState().doc.guided![0];
  s.selectAll();
  s.nudgeSelected([30, 10, 0]);
  const nv = { ...inst.values, width: 50 };
  assert.equal(s.planGuided(inst.id, nv)!.conflicts.length, 0);
  const n = s.getState().doc.objects.length;
  s.select([s.getState().doc.objects[0].id]);
  s.deleteSelected();
  const plan = s.planGuided(inst.id, nv)!;
  assert.equal(plan.recreated.length, 1);
  s.regenerateGuided(inst.id, nv, 'preserve');
  assert.equal(s.getState().doc.objects.length, n);
});
