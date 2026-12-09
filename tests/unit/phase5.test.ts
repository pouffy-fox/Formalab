import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeTopology, bboxSize, meshBBox, signedVolume } from '../../src/core/geometry/mesh';
import { centerXY, extrudeShapes, groupContours } from '../../src/core/profile/extrude';
import { buildText, missingChars } from '../../src/core/text/text';
import { importSvg, parsePathData } from '../../src/core/profile/svg';
import { crc32, unzipStore } from '../../src/core/io/zip';
import { to3MF, toOBJ } from '../../src/core/io/formats';

const closed = (m: Parameters<typeof analyzeTopology>[0]) => { const t = analyzeTopology(m); return t.boundaryEdges === 0 && t.nonManifoldEdges === 0 && t.volume > 0; };

test('extrusion : carré avec trou → solide fermé, volume exact', () => {
  const sq = (s: number, o = 0): [number, number][] => [[o, o], [o + s, o], [o + s, o + s], [o, o + s]];
  const shapes = groupContours([sq(20), sq(8, 6)]);
  assert.equal(shapes.length, 1);
  assert.equal(shapes[0].holes.length, 1);
  const m = extrudeShapes(shapes, 3);
  assert.ok(closed(m));
  assert.ok(Math.abs(signedVolume(m) - (400 - 64) * 3) < 1e-3);
});

test('extrusion : contour concave et deux formes disjointes', () => {
  const L: [number, number][] = [[0, 0], [10, 0], [10, 3], [3, 3], [3, 10], [0, 10]];
  const sq: [number, number][] = [[20, 0], [25, 0], [25, 5], [20, 5]];
  const m = extrudeShapes(groupContours([L, sq]), 2);
  assert.ok(closed(m));
  assert.ok(Math.abs(signedVolume(m) - (51 + 25) * 2) < 1e-3);
});

test('extrusion : hauteur invalide refusée', () => {
  assert.throws(() => extrudeShapes(groupContours([[[0, 0], [1, 0], [1, 1]]]), 0), /positive/);
});

test('texte : « Hello » fermé, taille cohérente, centré, sur le plateau', () => {
  const r = buildText({ text: 'Hello', size: 10, depth: 2 });
  assert.ok(closed(r.mesh));
  const bb = meshBBox(r.mesh);
  const s = bboxSize(bb);
  assert.ok(Math.abs(s[2] - 2) < 1e-3);
  assert.ok(s[1] > 9.5 && s[1] < 12, 'hauteur des lettres ≈ 10 mm (avec ascendantes)');
  assert.ok(s[0] > 25 && s[0] < 50);
  assert.ok(Math.abs((bb.min[0] + bb.max[0]) / 2) < 1e-3 && bb.min[2] === 0);
});

test('texte : lettres à trous (O, B, 8, é), accents, multi-lignes, caractères absents signalés', () => {
  for (const t of ['O', 'B8', 'été', 'Ça va ?', 'A\nB']) assert.ok(closed(buildText({ text: t, size: 8, depth: 1.5 }).mesh), t);
  assert.deepEqual(missingChars('abc日本'), ['日', '本']);
  assert.throws(() => buildText({ text: '   ', size: 8, depth: 1 }), /au moins une lettre/);
  // borne : taille et épaisseur sont bornées
  const big = buildText({ text: 'A', size: 9999, depth: 9999 });
  assert.ok(bboxSize(meshBBox(big.mesh))[2] <= 50 + 1e-6);
});

test('SVG : rectangle, cercle, chemin avec courbes, trou, transformations et viewBox', () => {
  const svg = `<svg viewBox="0 0 100 50" xmlns="http://www.w3.org/2000/svg"><g transform="translate(10,5)">
    <rect x="0" y="0" width="60" height="30"/><circle cx="30" cy="15" r="8"/></g>
    <path d="M80 5 h10 v10 h-10 z"/></svg>`;
  const r = importSvg(svg, 80);
  assert.equal(r.width, 80);
  const m = centerXY(extrudeShapes(r.shapes, 2));
  assert.ok(closed(m));
  assert.ok(Math.abs(bboxSize(meshBBox(m))[0] - 80) < 0.01);
  assert.ok(r.shapes.some((s) => s.holes.length === 1), 'le cercle est un trou (pair-impair)');
});

test('SVG : arcs, courbes et chemins relatifs compacts', () => {
  const subs = parsePathData('M10,10 a5,5 0 1 1 10,0 a5,5 0 0 1-10,0z m20 0 c0 5 5 5 5 0 s-5 -5 -5 0 q2 3 4 0 t4 0z');
  assert.equal(subs.length, 2);
  assert.ok(subs[0].closed && subs[0].pts.length > 10);
  const r = importSvg('<svg><path d="M0 0 a10 10 0 1 0 20 0 a10 10 0 1 0 -20 0z"/></svg>', 30);
  assert.ok(closed(centerXY(extrudeShapes(r.shapes, 1))));
});

test('SVG : erreurs et avertissements honnêtes', () => {
  assert.throws(() => importSvg('<html></html>', 50), /pas un SVG/);
  assert.throws(() => importSvg('<svg><path d="M0 0 L"/></svg>', 50), /illisible/);
  assert.throws(() => importSvg('<svg><rect width="5" height="5" fill="none" stroke="red"/></svg>', 50), /Aucune forme remplie/);
  const r = importSvg('<svg><rect width="5" height="5"/><rect width="5" height="5" fill="none" stroke="red"/><text>a</text></svg>', 50);
  assert.ok(r.warnings.length === 2);
});

test('OBJ : sommets et faces, indices décalés entre objets', () => {
  const cube = centerXY(extrudeShapes(groupContours([[[0, 0], [1, 0], [1, 1], [0, 1]]]), 1));
  const obj = toOBJ([{ name: 'a b', mesh: cube }, { name: 'c', mesh: cube }]);
  const lines = obj.split('\n');
  assert.equal(lines.filter((l) => l.startsWith('v ')).length, 16);
  assert.equal(lines.filter((l) => l.startsWith('f ')).length, 24);
  const maxIdx = Math.max(...lines.filter((l) => l.startsWith('f ')).flatMap((l) => l.split(' ').slice(1).map(Number)));
  assert.equal(maxIdx, 16);
  assert.ok(obj.includes('o a_b'));
});

test('3MF : ZIP valide (CRC), XML cohérent, millimètres, un objet par forme', () => {
  const cube = centerXY(extrudeShapes(groupContours([[[0, 0], [2, 0], [2, 2], [0, 2]]]), 2));
  const z = to3MF([{ name: 'Cube <1>', mesh: cube }, { name: 'B', mesh: cube }]);
  const files = unzipStore(z);
  assert.deepEqual(files.map((f) => f.name), ['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model']);
  assert.ok(files.every((f) => f.crcOk));
  const xml = new TextDecoder().decode(files[2].data);
  assert.ok(xml.includes('unit="millimeter"'));
  assert.equal((xml.match(/<object /g) ?? []).length, 2);
  assert.equal((xml.match(/<item /g) ?? []).length, 2);
  assert.ok(xml.includes('Cube &lt;1&gt;'));
  const nv = (xml.match(/<vertex /g) ?? []).length, nt = (xml.match(/<triangle /g) ?? []).length;
  assert.equal(nv, 16); assert.equal(nt, 24);
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

import { FONT_DATA } from '../../src/core/text/fontData';
test('texte : chaque caractère pris en charge donne un solide fermé', () => {
  for (const ch of Object.keys(FONT_DATA.glyphs)) {
    if (!FONT_DATA.glyphs[ch].c.length) continue;
    assert.ok(closed(buildText({ text: ch, size: 10, depth: 1 }).mesh), `caractère « ${ch} »`);
  }
});

import { TECHNICAL_ELEMENTS, buildElement, defaultElementValues, ELEMENT_MAP } from '../../src/core/technical/elements';
test('éléments techniques : valeurs par défaut → solides fermés, trous réels, jeu appliqué', () => {
  for (const e of TECHNICAL_ELEMENTS) {
    const m = buildElement(e.id, defaultElementValues(e));
    const t = analyzeTopology(m);
    assert.ok(t.boundaryEdges === 0 && t.nonManifoldEdges === 0 && t.volume > 0, e.id);
    assert.equal(t.volume.toFixed(3), signedVolume(m).toFixed(3));
  }
  // rondelle Ø12, trou 5 + 0,2 de jeu, hauteur 2 : volume = π(6² − 2,6²)·2 (polygone à 64/48 côtés : tolérance de 1 %)
  const w = buildElement('rondelle', { outer: 12, hole: 5, height: 2, clearance: 0.2 });
  const exact = Math.PI * (36 - 2.6 * 2.6) * 2;
  assert.ok(Math.abs(signedVolume(w) - exact) / exact < 0.01);
  // le jeu agrandit réellement le trou : volume plus faible avec un jeu plus grand
  const w2 = buildElement('rondelle', { outer: 12, hole: 5, height: 2, clearance: 0.6 });
  assert.ok(signedVolume(w2) < signedVolume(w));
  // écrou : largeur sur plats 6,5
  const nut = buildElement('ecrou', { flats: 6.5, hole: 3, height: 2.4, clearance: 0.2 });
  const s = bboxSize(meshBBox(nut));
  assert.ok(Math.abs(s[1] - 6.5) < 0.01 && Math.abs(s[2] - 2.4) < 1e-6);
});
test('éléments techniques : combinaisons impossibles refusées avec un message clair', () => {
  assert.throws(() => buildElement('rondelle', { outer: 6, hole: 5.5, height: 2, clearance: 0.5 }), /trop grand/);
  assert.throws(() => buildElement('plaque-trous', { length: 20, width: 20, thickness: 3, hole: 10, cols: 3, rows: 3, margin: 5, clearance: 0.2 }), /trop près|trop proches/);
  assert.throws(() => buildElement('inconnu', {}), /inconnu/);
  assert.ok(ELEMENT_MAP['test-tolerance']);
});

import { EditorStore as ES5 } from '../../src/core/editor/store';
import { emptyDoc as ed5, migrateDoc as mig5, docToJSON as d2j5 } from '../../src/core/project/model';
test('partage des maillages : 4 duplicatas = un seul maillage stocké, relu avec tableaux partagés', () => {
  const s = new ES5(ed5());
  const mesh = buildText({ text: 'Partage', size: 10, depth: 2 }).mesh;
  s.addGenerated(mesh, 'T', { type: 'text', text: 'Partage', size: 10, depth: 2, spacing: 0, align: 'center' });
  const single = JSON.stringify(d2j5(s.getState().doc)).length;
  for (let i = 0; i < 3; i++) { s.selectAll(); s.duplicateSelected(); }
  assert.ok(s.getState().doc.objects.length >= 4);
  const json = JSON.stringify(d2j5(s.getState().doc));
  assert.ok(json.length < single * 1.6, `taille ${json.length} vs un seul objet ${single}`);
  const back = mig5(JSON.parse(json)).doc;
  assert.equal(back.objects.length, s.getState().doc.objects.length);
  const meshes = back.objects.map((o) => (o as any).mesh);
  assert.ok(meshes.every((m) => m.positions === meshes[0].positions), 'mémoire partagée après relecture');
  assert.deepEqual([...meshes[0].indices.slice(0, 30)], [...mesh.indices.slice(0, 30)]);
});

test('compatibilité : ancien format (maillage inline par objet) toujours relu', () => {
  const s = new ES5(ed5());
  s.addGenerated(buildText({ text: 'A', size: 10, depth: 2 }).mesh, 'A', { type: 'text', text: 'A', size: 10, depth: 2, spacing: 0, align: 'center' });
  const j = JSON.parse(JSON.stringify(d2j5(s.getState().doc)));
  assert.ok(j.objects[0].mesh.positions && !j.meshes, 'un objet seul reste au format historique (inline)');
  assert.equal(mig5(j).doc.objects.length, 1);
  assert.equal((mig5(j).doc.objects[0] as { recipe?: { type: string } }).recipe?.type, 'text');
});

import type { BooleanEngine } from '../../src/core/geometry/boolean';
test('booléen réversible (moteur SIMULÉ : teste la mécanique de recette, PAS Manifold) : séparer, recalculer, JSON, annuler', async () => {
  const stub: BooleanEngine = { name: 'faux moteur de test', compute: async () => extrudeShapes(groupContours([[[0, 0], [30, 0], [30, 30], [0, 30]]]), 10) };
  const s = new ES5(ed5());
  s.addParts([
    { name: 'A', shape: 'box', params: { length: 20, width: 20, height: 10 }, position: [0, 0, 5] },
    { name: 'B', shape: 'cylinder', params: { diameter: 8, height: 20, segments: 24 }, position: [5, 0, 10] },
  ], 'Test');
  const ids = s.getState().doc.objects.map((o) => o.id);
  s.select(ids);
  const rid = await s.booleanSelected('subtract', stub);
  const doc = s.getState().doc;
  assert.equal(doc.objects.length, 1);
  const rec = (doc.objects[0] as any).recipe;
  assert.equal(rec.type, 'boolean');
  assert.equal(rec.operands.length, 2);
  // JSON aller-retour : les objets d'origine survivent
  const back = mig5(JSON.parse(JSON.stringify(d2j5(doc)))).doc;
  assert.equal((back.objects[0] as any).recipe.operands.length, 2);
  assert.deepEqual((back.objects[0] as any).recipe.operands.map((o: any) => o.params.length ?? o.params.diameter), [20, 8]);
  // Recalcul avec une autre opération à partir des originaux
  await s.recomputeBoolean(rid, 'union', stub);
  assert.equal((s.getState().doc.objects[0] as any).recipe.op, 'union');
  assert.equal((s.getState().doc.objects[0] as any).recipe.operands.length, 2);
  // Séparation : les objets d'origine reviennent à l'identique ; une seule étape d'historique, annulable
  const h = s.getState().past.length;
  assert.ok(s.ungroupBoolean(rid));
  assert.equal(s.getState().past.length, h + 1);
  assert.deepEqual(s.getState().doc.objects.map((o) => o.id), ids);
  s.undo();
  assert.equal(s.getState().doc.objects.length, 1);
});

import { importModelFile, parseOBJ, parse3MF } from '../../src/core/io/importMesh';
import { readZip } from '../../src/core/io/zip';
const cubeMesh = () => centerXY(extrudeShapes(groupContours([[[0, 0], [10, 0], [10, 10], [0, 10]]]), 10));
test('import OBJ : aller-retour avec notre export, polygones, indices négatifs, erreurs', async () => {
  const m = cubeMesh();
  const [it] = await importModelFile('cube.obj', new TextEncoder().encode(toOBJ([{ name: 'c', mesh: m }])).buffer as ArrayBuffer);
  assert.equal(it.result.report.isWatertight, true);
  assert.ok(Math.abs(it.result.report.volume - 1000) < 1e-2);
  assert.deepEqual(it.result.size.map((v) => +v.toFixed(3)), [10, 10, 10]);
  const quad = parseOBJ('v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf 1/1/1 2/2/2 3/3/3 4/4/4\nf -4 -3 -2');
  assert.equal(quad.indices.length / 3, 3);
  assert.throws(() => parseOBJ('v 0 0 0\nf 1 2 3'), /aucune face OBJ valide/i);
  assert.throws(() => parseOBJ('# vide'), /aucune face/);
  await assert.rejects(() => importModelFile('x.dwg', new ArrayBuffer(4)), /Format non pris en charge/);
});
test('import 3MF : aller-retour avec notre export (ZIP relu), matrice, unité, composants, erreurs', async () => {
  const m = cubeMesh();
  const z = to3MF([{ name: 'A', mesh: m }, { name: 'B', mesh: m }]);
  const items = await importModelFile('deux.3mf', z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength) as ArrayBuffer);
  assert.equal(items.length, 2);
  assert.ok(items.every((i) => i.result.report.isWatertight && Math.abs(i.result.report.volume - 1000) < 1e-2));
  assert.deepEqual(items.map((i) => i.name), ['A', 'B']);
  // XML écrit à la main : unité en centimètres + matrice de translation + composant
  const { zipStore: zs } = await import('../../src/core/io/zip');
  const enc = new TextEncoder();
  const model = `<?xml version="1.0"?><model unit="centimeter" xmlns="x"><resources>
    <object id="1" type="model"><mesh><vertices>${[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]].map(([x,y,zz]) => `<vertex x="${x}" y="${y}" z="${zz}"/>`).join('')}</vertices>
    <triangles>${[[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]].map(([a,b,c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('')}</triangles></mesh></object>
    <object id="2" name="Assemblage"><components><component objectid="1"/><component objectid="1" transform="1 0 0 0 1 0 0 0 1 3 0 0"/></components></object></resources>
    <build><item objectid="2" transform="1 0 0 0 1 0 0 0 1 0 5 0"/></build></model>`;
  const zip = zs([{ name: '[Content_Types].xml', data: enc.encode('<Types/>') }, { name: '3D/3dmodel.model', data: enc.encode(model) }]);
  const parts = await parse3MF(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) as ArrayBuffer);
  assert.equal(parts.length, 1);
  const bb = meshBBox(parts[0].mesh);
  assert.deepEqual(bboxSize(bb).map((v) => +v.toFixed(3)), [40, 10, 10], '1 cm → 10 mm ; deux cubes espacés de 30 mm');
  assert.ok(Math.abs(bb.min[1] - 50) < 1e-3, 'translation de construction appliquée (5 cm)');
  await assert.rejects(() => parse3MF(new ArrayBuffer(30)), /ZIP/);
  const bad = zs([{ name: '3D/3dmodel.model', data: enc.encode('<model><resources><object id="1"><mesh><vertices><vertex x="0" y="0" z="0"/></vertices><triangles><triangle v1="0" v2="5" v3="9"/></triangles></mesh></object></resources><build><item objectid="1"/></build></model>') }]);
  await assert.rejects(() => parse3MF(bad.buffer.slice(bad.byteOffset, bad.byteOffset + bad.byteLength) as ArrayBuffer), /illisibles/);
  assert.equal((await readZip(z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength) as ArrayBuffer)).size, 3);
});
test('import 3MF : archive compressée (deflate) relue', async () => {
  const { deflateRawSync } = await import('node:zlib');
  const { crc32 } = await import('../../src/core/io/zip');
  const m = cubeMesh();
  const stored = to3MF([{ name: 'Z', mesh: m }]);
  const model = unzipStore(stored).find((f) => f.name.endsWith('.model'))!.data;
  const comp = deflateRawSync(model);
  const name = Buffer.from('3D/3dmodel.model');
  const u32 = (v: number) => Buffer.from([v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]);
  const u16 = (v: number) => Buffer.from([v & 255, (v >>> 8) & 255]);
  const local = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), u16(20), u16(0), u16(8), u16(0), u16(0), u32(crc32(model)), u32(comp.length), u32(model.length), u16(name.length), u16(0), name, comp]);
  const central = Buffer.concat([Buffer.from([0x50, 0x4b, 1, 2]), u16(20), u16(20), u16(0), u16(8), u16(0), u16(0), u32(crc32(model)), u32(comp.length), u32(model.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(0), name]);
  const end = Buffer.concat([Buffer.from([0x50, 0x4b, 5, 6]), u16(0), u16(0), u16(1), u16(1), u32(central.length), u32(local.length), u16(0)]);
  const zip = Buffer.concat([local, central, end]);
  const parts = await parse3MF(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) as ArrayBuffer);
  assert.equal(parts.length, 1);
  assert.equal(parts[0].name, 'Z');
});
