// Génère les modèles de test pour slicers dans docs/modeles-de-test/ (STL binaire, OBJ, 3MF) + attendus.json.
// Usage : node --import tsx scripts/make-test-models.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildShape } from '../src/core/geometry/shapes.ts';
import { buildElement } from '../src/core/technical/elements.ts';
import { buildText } from '../src/core/text/text.ts';
import { extrudeShapes } from '../src/core/profile/extrude.ts';
import { toBinarySTL } from '../src/core/io/stl.ts';
import { toOBJ, to3MF } from '../src/core/io/formats.ts';
import { meshBBox, signedVolume, analyzeTopology, transformMesh } from '../src/core/geometry/mesh.ts';
import { compose } from '../src/core/math/mat4.ts';

const out = new URL('../docs/modeles-de-test/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });

const circle = (r, n, cx = 0, cy = 0) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos((2 * Math.PI * i) / n), cy + r * Math.sin((2 * Math.PI * i) / n)]);
const sitOnBed = (m) => { const b = meshBBox(m); return transformMesh(m, compose([-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2, -b.min[2]], [0, 0, 0], [1, 1, 1])); };

const models = [];
const add = (id, titre, mesh, note) => models.push({ id, titre, mesh: sitOnBed(mesh), note });

add('01-cube-20', 'Cube de calibration 20 mm', buildShape('cube', { size: 20 }), 'Test le plus simple : 20 × 20 × 20 mm.');
add('02-plaque-trou-5', 'Plaque 60×25×4 avec un trou de 5 mm',
  extrudeShapes([{ outer: [[-30, -12.5], [30, -12.5], [30, 12.5], [-30, 12.5]], holes: [circle(2.5, 64)] }], 4),
  'Scénario de validation du cahier des charges. Le trou est réel (profil extrudé), sans calcul booléen.');
add('03-rondelle', 'Rondelle (valeurs par défaut)', buildElement('rondelle', {}), 'Un seul solide percé.');
add('04-ecrou', 'Écrou hexagonal sans filetage (valeurs par défaut)', buildElement('ecrou', {}), 'Six pans ; pas de filetage.');
add('05-plaque-fixation', 'Plaque de fixation à trous (valeurs par défaut)', buildElement('plaque-trous', {}), 'Plusieurs trous traversants.');
add('06-test-tolerance', 'Test de tolérance (valeurs par défaut)', buildElement('test-tolerance', {}), 'Calibrer le jeu des trous de TON imprimante.');
add('07-texte-relief', 'Texte « FormaLab » en relief', buildText({ text: 'FormaLab', size: 12, depth: 2 }).mesh, 'Contrôle des petits détails (lettres de 12 mm, relief de 2 mm).');

const round = (n, d = 3) => Math.round(n * 10 ** d) / 10 ** d;
const attendus = [];
for (const m of models) {
  const bb = meshBBox(m.mesh), topo = analyzeTopology(m.mesh);
  const dims = [0, 1, 2].map((i) => round(bb.max[i] - bb.min[i]));
  const vol = round(signedVolume(m.mesh), 2);
  writeFileSync(out + m.id + '.stl', Buffer.from(toBinarySTL(m.mesh)));
  writeFileSync(out + m.id + '.obj', toOBJ([{ name: m.id, mesh: m.mesh }]));
  writeFileSync(out + m.id + '.3mf', to3MF([{ name: m.id, mesh: m.mesh }]));
  attendus.push({ id: m.id, titre: m.titre, note: m.note, dimensions_mm: dims, volume_mm3: vol, volume_cm3: round(vol / 1000, 3), triangles: m.mesh.indices.length / 3, ferme_sans_arete_ouverte: topo.isWatertight });
}
// 3MF à deux objets séparés (test d'import de plusieurs objets)
const a = sitOnBed(buildShape('cube', { size: 15 })), b = sitOnBed(buildShape('cylinder', { diameter: 15, height: 15, segments: 48 }));
writeFileSync(out + '08-deux-objets.3mf', to3MF([{ name: 'cube', mesh: a }, { name: 'cylindre', mesh: b }]));
attendus.push({ id: '08-deux-objets (3MF seulement)', titre: 'Cube 15 mm + cylindre Ø15×15 (deux objets distincts)', note: 'Le slicer doit montrer DEUX objets.', dimensions_mm: 'cube 15×15×15 ; cylindre 15×15×15', volume_mm3: round(signedVolume(a) + signedVolume(b), 2) });
writeFileSync(out + 'attendus.json', JSON.stringify(attendus, null, 2) + '\n');
console.log(attendus.map((x) => `${x.id}  ${JSON.stringify(x.dimensions_mm)}  ${x.volume_mm3} mm³  fermé=${x.ferme_sans_arete_ouverte}`).join('\n'));
