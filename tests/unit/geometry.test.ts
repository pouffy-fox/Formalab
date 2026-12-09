import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHAPES, buildShape, defaultParams, sanitizeParams } from '../../src/core/geometry/shapes';
import { analyzeTopology, bboxSize, meshBBox, signedVolume, transformMesh, weldVertices } from '../../src/core/geometry/mesh';
import { compose, eulerDegFromRotation, rotationEulerDeg, scaling, invert, multiply, identity } from '../../src/core/math/mat4';
import { toBinarySTL, toAsciiSTL, parseSTL } from '../../src/core/io/stl';
import { earClip, signedArea2D } from '../../src/core/geometry/triangulate';

const close = (a: number, b: number, tol: number, msg = '') =>
  assert.ok(Math.abs(a - b) <= tol, `${msg} attendu ${b}, obtenu ${a} (tolérance ${tol})`);

test('toutes les formes produisent un solide fermé, 2-variété, bien orienté', () => {
  for (const s of SHAPES) {
    const m = buildShape(s.type, defaultParams(s.type));
    const r = analyzeTopology(m);
    assert.equal(r.boundaryEdges, 0, `${s.type}: arêtes ouvertes`);
    assert.equal(r.nonManifoldEdges, 0, `${s.type}: arêtes non manifold`);
    assert.equal(r.inconsistentEdges, 0, `${s.type}: orientation incohérente`);
    assert.equal(r.degenerateTriangles, 0, `${s.type}: triangles dégénérés`);
    assert.ok(r.volume > 0, `${s.type}: volume positif (normales sortantes)`);
    const genus0 = ['torus', 'tube', 'ring'].includes(s.type) ? 0 : 2; // tore/tube : un trou traversant
    assert.equal(r.eulerCharacteristic, genus0, `${s.type}: caractéristique d'Euler`);
  }
});

test('formes aux paramètres extrêmes restent valides', () => {
  for (const s of SHAPES) {
    for (const pick of ['min', 'max'] as const) {
      const p = Object.fromEntries(s.params.map((d) => [d.key, d[pick]]));
      const m = buildShape(s.type, sanitizeParams(s.type, p));
      const r = analyzeTopology(m, 0);
      assert.ok(r.isWatertight, `${s.type} ${pick}: étanche`);
      assert.ok(r.volume > 0, `${s.type} ${pick}: volume`);
    }
  }
});

test('dimensions et volumes exacts', () => {
  const b = buildShape('box', { length: 60, width: 25, height: 4 });
  assert.deepEqual(bboxSize(meshBBox(b)).map((v) => +v.toFixed(6)), [60, 25, 4]);
  close(signedVolume(b), 6000, 1e-6, 'volume pavé');

  const cyl = buildShape('cylinder', { diameter: 20, height: 10, segments: 256 });
  close(signedVolume(cyl), Math.PI * 100 * 10, Math.PI * 1000 * 0.001, 'volume cylindre');
  const cs = bboxSize(meshBBox(cyl));
  close(cs[0], 20, 1e-4); close(cs[2], 10, 1e-6);

  const sph = buildShape('sphere', { diameter: 20, segments: 256 });
  close(signedVolume(sph), (4 / 3) * Math.PI * 1000, (4 / 3) * Math.PI * 1000 * 0.002, 'volume sphère');

  const tube = buildShape('tube', { diameter: 20, wall: 2, height: 30, segments: 256 });
  close(signedVolume(tube), Math.PI * (100 - 64) * 30, Math.PI * 36 * 30 * 0.002, 'volume tube');

  const cube = buildShape('cube', { size: 20 });
  close(signedVolume(cube), 8000, 1e-6);

  const pyr = buildShape('pyramid', { base: 30, height: 25, sides: 4 });
  close(signedVolume(pyr), (30 * 30 * 25) / 3, 1e-3, 'volume pyramide');
  const ps = bboxSize(meshBBox(pyr));
  close(ps[0], 30, 1e-4); close(ps[1], 30, 1e-4);

  const prism = buildShape('prism', { base: 30, height: 20, length: 40 });
  close(signedVolume(prism), 0.5 * 30 * 20 * 40, 1e-2);
  assert.deepEqual(bboxSize(meshBBox(prism)).map((v) => +v.toFixed(4)), [30, 40, 20]);
});

test('les maillages locaux sont centrés sur l’origine', () => {
  for (const s of SHAPES) {
    const bb = meshBBox(buildShape(s.type, defaultParams(s.type)));
    for (let i = 0; i < 3; i++) close((bb.min[i] + bb.max[i]) / 2, 0, 1e-3, `${s.type} axe ${i}`);
  }
});

test('transformation miroir : orientation conservée', () => {
  const m = transformMesh(buildShape('box', { length: 10, width: 10, height: 10 }), scaling([-1, 1, 1]));
  const r = analyzeTopology(m);
  assert.ok(r.isWatertight);
  assert.ok(r.volume > 0);
});

test('angles d’Euler : aller-retour', () => {
  const cases: [number, number, number][] = [[0, 0, 0], [30, 0, 0], [10, 20, 30], [-45, 60, 170], [0, 90, 0], [90, 0, 90]];
  for (const e of cases) {
    const back = eulerDegFromRotation(rotationEulerDeg(e));
    const m1 = rotationEulerDeg(e), m2 = rotationEulerDeg(back);
    for (let i = 0; i < 16; i++) close(m1[i], m2[i], 1e-9, `euler ${e}`);
  }
});

test('inversion de matrice', () => {
  const m = compose([10, -5, 3], [12, 34, 56], [2, 0.5, 1.5]);
  const p = multiply(m, invert(m)!);
  const id = identity();
  for (let i = 0; i < 16; i++) close(p[i], id[i], 1e-9);
});

test('triangulation d’un polygone concave (étoile)', () => {
  const star: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2, r = i % 2 ? 4 : 10;
    star.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  const tris = earClip(star);
  assert.equal(tris.length, (10 - 2) * 3);
  let area = 0;
  for (let t = 0; t < tris.length; t += 3) area += signedArea2D([star[tris[t]], star[tris[t + 1]], star[tris[t + 2]]]);
  close(area, signedArea2D(star), 1e-9);
});

test('STL binaire et ASCII : aller-retour fidèle et maillage valide', () => {
  const src = transformMesh(buildShape('cylinder', { diameter: 5, height: 4, segments: 48 }), compose([3, 4, 2], [0, 0, 15], [1, 1, 1]));
  const bin = toBinarySTL(src);
  assert.equal(bin.byteLength, 84 + (src.indices.length / 3) * 50);
  for (const parsed of [parseSTL(bin), parseSTL(new TextEncoder().encode(toAsciiSTL(src)).buffer as ArrayBuffer)]) {
    const welded = weldVertices(parsed);
    const r = analyzeTopology(welded);
    assert.ok(r.isWatertight, 'STL étanche après soudure');
    close(r.volume, signedVolume(src), Math.abs(signedVolume(src)) * 1e-5, 'volume conservé');
    const a = meshBBox(welded), b = meshBBox(src);
    for (let i = 0; i < 3; i++) { close(a.min[i], b.min[i], 1e-4); close(a.max[i], b.max[i], 1e-4); }
  }
});
