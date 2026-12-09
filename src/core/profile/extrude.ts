/**
 * Extrusion de profils 2D (phase 5) : contours extérieurs + trous → solide fermé (maillage indexé, mm, Z vers le haut).
 * Triangulation par découpage d'oreilles après « pont » vers chaque trou. Résultat soudé et vérifiable avec analyzeTopology.
 */
import type { Mesh } from '../geometry/mesh';
import { weldVertices } from '../geometry/mesh';
import type { Vec2 } from '../geometry/triangulate';
import { cleanPolygon, signedArea2D } from '../geometry/triangulate';

export interface Shape2D { outer: Vec2[]; holes: Vec2[][] }

export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/**
 * Regroupe des contours fermés en formes avec trous selon la PROFONDEUR D'IMBRICATION (règle pair-impair) :
 * profondeur paire = contour extérieur, impaire = trou du plus petit contour qui l'englobe.
 */
export function groupContours(contours: Vec2[][]): Shape2D[] {
  const polys = contours.map((c) => cleanPolygon(c, 1e-9)).filter((c) => c.length >= 3 && Math.abs(signedArea2D(c)) > 1e-9);
  const areas = polys.map((p) => Math.abs(signedArea2D(p)));
  const parent = polys.map((p, i) => {
    let best = -1;
    for (let j = 0; j < polys.length; j++) {
      if (i === j || areas[j] <= areas[i]) continue;
      if (pointInPolygon(p[0], polys[j]) && (best < 0 || areas[j] < areas[best])) best = j;
    }
    return best;
  });
  const depth = (i: number): number => (parent[i] < 0 ? 0 : 1 + depth(parent[i]));
  const shapes = new Map<number, Shape2D>();
  polys.forEach((p, i) => { if (depth(i) % 2 === 0) shapes.set(i, { outer: p, holes: [] }); });
  polys.forEach((p, i) => { if (depth(i) % 2 === 1) shapes.get(parent[i])?.holes.push(p); });
  return [...shapes.values()];
}

const cross2 = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
function segIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const d1 = cross2(a, b, c), d2 = cross2(a, b, d), d3 = cross2(c, d, a), d4 = cross2(c, d, b);
  return ((d1 > 1e-12 && d2 < -1e-12) || (d1 < -1e-12 && d2 > 1e-12)) && ((d3 > 1e-12 && d4 < -1e-12) || (d3 < -1e-12 && d4 > 1e-12));
}

/** Fusionne les trous dans le contour extérieur par des « ponts » (polygone simple CCW avec sommets dupliqués). */
function bridge(outer: Vec2[], holes: Vec2[][]): Vec2[] {
  let poly = outer.slice();
  const hs = holes.map((h) => ({ h, mx: Math.max(...h.map((p) => p[0])) })).sort((a, b) => b.mx - a.mx);
  for (const { h } of hs) {
    // sommet du trou le plus à droite
    let hi = 0;
    for (let i = 1; i < h.length; i++) if (h[i][0] > h[hi][0]) hi = i;
    const hp = h[hi];
    // candidats : sommets du polygone courant triés par distance, premier pont qui ne coupe aucune arête
    const cand = poly.map((p, i) => ({ i, d: Math.hypot(p[0] - hp[0], p[1] - hp[1]) })).sort((a, b) => a.d - b.d);
    let chosen = -1;
    for (const c of cand) {
      const q = poly[c.i];
      let ok = true;
      // le pont doit partir à l'intérieur de l'angle du sommet (important quand le sommet est dupliqué par un pont précédent)
      const pa = poly[(c.i - 1 + poly.length) % poly.length], pc = poly[(c.i + 1) % poly.length];
      const convex = cross2(pa, q, pc) >= 0;
      const inCone = convex ? cross2(pa, q, hp) > 0 && cross2(q, pc, hp) > 0 : !(cross2(pa, q, hp) <= 0 && cross2(q, pc, hp) <= 0);
      if (!inCone) continue;
      for (let k = 0; k < poly.length && ok; k++) if (segIntersect(hp, q, poly[k], poly[(k + 1) % poly.length])) ok = false;
      for (const other of holes) {
        for (let k = 0; k < other.length && ok; k++) if (segIntersect(hp, q, other[k], other[(k + 1) % other.length])) ok = false;
      }
      // le milieu du pont doit être dans la matière
      const mid: Vec2 = [(hp[0] + q[0]) / 2, (hp[1] + q[1]) / 2];
      if (ok && (!pointInPolygon(mid, outer) || holes.some((o) => pointInPolygon(mid, o)))) ok = false;
      if (ok) { chosen = c.i; break; }
    }
    if (chosen < 0) throw new Error('Profil invalide : un trou ne peut pas être relié au contour (contours qui se croisent ?).');
    const hr = [...h.slice(hi), ...h.slice(0, hi)]; // trou parcouru à partir de son sommet de pont (sens horaire)
    poly = [...poly.slice(0, chosen + 1), ...hr, hp, poly[chosen], ...poly.slice(chosen + 1)];
  }
  return poly;
}

const same = (a: Vec2, b: Vec2) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;
function inTri(p: Vec2, a: Vec2, b: Vec2, c: Vec2): boolean {
  if (same(p, a) || same(p, b) || same(p, c)) return false; // sommets dupliqués par les ponts
  return cross2(a, b, p) >= -1e-12 && cross2(b, c, p) >= -1e-12 && cross2(c, a, p) >= -1e-12;
}

function earClipTolerant(poly: Vec2[]): number[] {
  const rem = poly.map((_, i) => i);
  const out: number[] = [];
  let guard = 0;
  while (rem.length > 3 && guard++ < poly.length * poly.length) {
    let clipped = false;
    for (let k = 0; k < rem.length; k++) {
      const ia = rem[(k - 1 + rem.length) % rem.length], ib = rem[k], ic = rem[(k + 1) % rem.length];
      const a = poly[ia], b = poly[ib], c = poly[ic];
      if (cross2(a, b, c) <= 1e-12) continue;
      if (rem.some((j) => j !== ia && j !== ib && j !== ic && inTri(poly[j], a, b, c))) continue;
      out.push(ia, ib, ic);
      rem.splice(k, 1);
      clipped = true;
      break;
    }
    if (!clipped) {
      // dernier recours : retirer un sommet quasi aligné
      const k = rem.findIndex((_, i) => Math.abs(cross2(poly[rem[(i + rem.length - 1) % rem.length]], poly[rem[i]], poly[rem[(i + 1) % rem.length]])) <= 1e-9);
      if (k < 0) throw new Error('Triangulation impossible : le contour se recoupe ou est dégénéré.');
      rem.splice(k, 1);
    }
  }
  if (rem.length === 3) out.push(rem[0], rem[1], rem[2]);
  return out;
}

/** Extrude des formes (z de 0 à `height`). Les contours sont normalisés (extérieur CCW, trous CW). */
export function extrudeShapes(shapes: Shape2D[], height: number): Mesh {
  if (!(height > 0)) throw new Error('La hauteur d’extrusion doit être positive.');
  const pos: number[] = [];
  const idx: number[] = [];
  const v = (p: Vec2, z: number) => { pos.push(p[0], p[1], z); return pos.length / 3 - 1; };
  for (const s of shapes) {
    const outer = signedArea2D(s.outer) < 0 ? s.outer.slice().reverse() : s.outer;
    const holes = s.holes.map((h) => (signedArea2D(h) > 0 ? h.slice().reverse() : h)); // CW
    const poly = bridge(outer, holes);
    const tris = earClipTolerant(poly);
    const top = poly.map((p) => v(p, height));
    const bot = poly.map((p) => v(p, 0));
    for (let i = 0; i < tris.length; i += 3) {
      idx.push(top[tris[i]], top[tris[i + 1]], top[tris[i + 2]]);
      idx.push(bot[tris[i]], bot[tris[i + 2]], bot[tris[i + 1]]);
    }
    for (const c of [outer, ...holes]) {
      for (let i = 0; i < c.length; i++) {
        const a = c[i], b = c[(i + 1) % c.length];
        const a0 = v(a, 0), b0 = v(b, 0), b1 = v(b, height), a1 = v(a, height);
        idx.push(a0, b0, b1, a0, b1, a1);
      }
    }
  }
  const welded = weldVertices({ positions: new Float32Array(pos), indices: new Uint32Array(idx) }, 1e-4);
  // retire les triangles devenus dégénérés après soudure
  const keep: number[] = [];
  for (let i = 0; i < welded.indices.length; i += 3) {
    const a = welded.indices[i], b = welded.indices[i + 1], c = welded.indices[i + 2];
    if (a !== b && b !== c && a !== c) keep.push(a, b, c);
  }
  return { positions: welded.positions, indices: new Uint32Array(keep) };
}

/** Centre le maillage en X/Y et pose sa base à z = 0. */
export function centerXY(m: Mesh): Mesh {
  const p = m.positions;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) { out[i] = p[i] - cx; out[i + 1] = p[i + 1] - cy; out[i + 2] = p[i + 2]; }
  return { positions: out, indices: m.indices };
}
