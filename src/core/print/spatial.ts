/** Outils géométriques pour la vérification avant impression : BVH de triangles, rayons, intersections. */
import type { Mesh } from '../geometry/mesh';

export type V3 = [number, number, number];

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);

export function vertex(m: Mesh, i: number): V3 {
  return [m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]];
}
export function triVerts(m: Mesh, t: number): [V3, V3, V3] {
  return [vertex(m, m.indices[t * 3]), vertex(m, m.indices[t * 3 + 1]), vertex(m, m.indices[t * 3 + 2])];
}
/** Normale non normalisée (longueur = 2 × aire) d'un triangle. */
export function triNormalRaw(a: V3, b: V3, c: V3): V3 {
  return cross(sub(b, a), sub(c, a));
}

/** Möller–Trumbore. Renvoie t (distance le long de d) ou -1. */
export function rayTri(o: V3, d: V3, a: V3, b: V3, c: V3, tMax = Infinity): number {
  const e1 = sub(b, a), e2 = sub(c, a);
  const p = cross(d, e2);
  const det = dot(e1, p);
  if (Math.abs(det) < 1e-14) return -1;
  const inv = 1 / det;
  const s = sub(o, a);
  const u = dot(s, p) * inv;
  if (u < 0 || u > 1) return -1;
  const q = cross(s, e1);
  const v = dot(d, q) * inv;
  if (v < 0 || u + v > 1) return -1;
  const t = dot(e2, q) * inv;
  return t > 1e-9 && t <= tMax ? t : -1;
}

interface Node { min: V3; max: V3; left: Node | null; right: Node | null; tris: number[] | null }

export class TriBVH {
  readonly root: Node | null;
  private triMin: Float64Array;
  private triMax: Float64Array;
  constructor(readonly mesh: Mesh) {
    const n = mesh.indices.length / 3;
    this.triMin = new Float64Array(n * 3);
    this.triMax = new Float64Array(n * 3);
    const cen = new Float64Array(n * 3);
    for (let t = 0; t < n; t++) {
      const [a, b, c] = triVerts(mesh, t);
      for (let k = 0; k < 3; k++) {
        this.triMin[t * 3 + k] = Math.min(a[k], b[k], c[k]);
        this.triMax[t * 3 + k] = Math.max(a[k], b[k], c[k]);
        cen[t * 3 + k] = (a[k] + b[k] + c[k]) / 3;
      }
    }
    const ids = Array.from({ length: n }, (_, i) => i);
    const build = (list: number[]): Node => {
      const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
      for (const t of list) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], this.triMin[t * 3 + k]); max[k] = Math.max(max[k], this.triMax[t * 3 + k]); }
      if (list.length <= 4) return { min, max, left: null, right: null, tris: list };
      const ext = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
      const axis = ext[0] >= ext[1] && ext[0] >= ext[2] ? 0 : ext[1] >= ext[2] ? 1 : 2;
      list.sort((x, y) => cen[x * 3 + axis] - cen[y * 3 + axis]);
      const mid = list.length >> 1;
      return { min, max, left: build(list.slice(0, mid)), right: build(list.slice(mid)), tris: null };
    };
    this.root = n ? build(ids) : null;
  }

  /** Premier triangle touché par le rayon (hors `skip`), avec sa distance. */
  raycast(o: V3, d: V3, tMax: number, skip = -1): { t: number; tri: number } | null {
    if (!this.root) return null;
    const inv: V3 = [1 / (d[0] || 1e-300), 1 / (d[1] || 1e-300), 1 / (d[2] || 1e-300)];
    let best: { t: number; tri: number } | null = null;
    let limit = tMax;
    const stack: Node[] = [this.root];
    while (stack.length) {
      const nd = stack.pop()!;
      if (!hitBox(o, inv, nd.min, nd.max, limit)) continue;
      if (nd.tris) {
        for (const t of nd.tris) {
          if (t === skip) continue;
          const [a, b, c] = triVerts(this.mesh, t);
          const h = rayTri(o, d, a, b, c, limit);
          if (h > 0) { limit = h; best = { t: h, tri: t }; }
        }
      } else { stack.push(nd.left!, nd.right!); }
    }
    return best;
  }

  /** Nombre de triangles touchés par le rayon (pour le test « point à l'intérieur »). */
  countHits(o: V3, d: V3, tMax = Infinity): number {
    if (!this.root) return 0;
    const inv: V3 = [1 / (d[0] || 1e-300), 1 / (d[1] || 1e-300), 1 / (d[2] || 1e-300)];
    let n = 0;
    const stack: Node[] = [this.root];
    while (stack.length) {
      const nd = stack.pop()!;
      if (!hitBox(o, inv, nd.min, nd.max, tMax)) continue;
      if (nd.tris) {
        for (const t of nd.tris) { const [a, b, c] = triVerts(this.mesh, t); if (rayTri(o, d, a, b, c, tMax) > 0) n++; }
      } else stack.push(nd.left!, nd.right!);
    }
    return n;
  }

  /** Appelle `fn` pour chaque triangle dont la boîte recoupe [min, max]. */
  queryBox(min: V3, max: V3, fn: (tri: number) => void) {
    if (!this.root) return;
    const stack: Node[] = [this.root];
    while (stack.length) {
      const nd = stack.pop()!;
      if (nd.min[0] > max[0] || nd.max[0] < min[0] || nd.min[1] > max[1] || nd.max[1] < min[1] || nd.min[2] > max[2] || nd.max[2] < min[2]) continue;
      if (nd.tris) {
        for (const t of nd.tris) {
          const i = t * 3;
          if (this.triMin[i] > max[0] || this.triMax[i] < min[0] || this.triMin[i + 1] > max[1] || this.triMax[i + 1] < min[1] || this.triMin[i + 2] > max[2] || this.triMax[i + 2] < min[2]) continue;
          fn(t);
        }
      } else stack.push(nd.left!, nd.right!);
    }
  }
}

function hitBox(o: V3, inv: V3, min: V3, max: V3, tMax: number): boolean {
  let t0 = 0, t1 = tMax;
  for (let k = 0; k < 3; k++) {
    let a = (min[k] - o[k]) * inv[k], b = (max[k] - o[k]) * inv[k];
    if (a > b) { const x = a; a = b; b = x; }
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    if (t0 > t1) return false;
  }
  return true;
}

/** Points où les arêtes de A traversent les triangles de B, et inversement. S'arrête à `maxPoints`. */
export function surfaceCrossings(A: TriBVH, B: TriBVH, maxPoints = 400, budget = 6_000_000): { points: V3[]; truncated: boolean } {
  const points: V3[] = [];
  let work = 0, truncated = false;
  const run = (X: TriBVH, Y: TriBVH) => {
    const nX = X.mesh.indices.length / 3;
    for (let t = 0; t < nX && points.length < maxPoints; t++) {
      const [a, b, c] = triVerts(X.mesh, t);
      const mn: V3 = [Math.min(a[0], b[0], c[0]), Math.min(a[1], b[1], c[1]), Math.min(a[2], b[2], c[2])];
      const mx: V3 = [Math.max(a[0], b[0], c[0]), Math.max(a[1], b[1], c[1]), Math.max(a[2], b[2], c[2])];
      Y.queryBox(mn, mx, (u) => {
        if (points.length >= maxPoints) return;
        if (++work > budget) { truncated = true; return; }
        const [p, q, r] = triVerts(Y.mesh, u);
        for (const [s, e] of [[a, b], [b, c], [c, a]] as [V3, V3][]) {
          const d = sub(e, s);
          // Croisement franc seulement : un bord qui ne fait qu'effleurer une face (contact face contre face) n'est pas un chevauchement.
          const h = rayTri(s, d, p, q, r, 1);
          if (h > 1e-4 && h < 1 - 1e-4) points.push([s[0] + d[0] * h, s[1] + d[1] * h, s[2] + d[2] * h]);
        }
      });
      if (work > budget) { truncated = true; break; }
    }
  };
  run(A, B);
  if (points.length < maxPoints && !truncated) run(B, A);
  return { points, truncated };
}

/** Le point est-il à l'intérieur du maillage fermé ? (parité des intersections d'un rayon, direction peu régulière) */
export function pointInside(B: TriBVH, p: V3): boolean {
  const dirs: V3[] = [[0.5773, 0.5774, 0.5771], [0.3, -0.8, 0.52], [-0.61, 0.23, 0.76]];
  let votes = 0;
  for (const d of dirs) if (B.countHits(p, d) % 2 === 1) votes++;
  return votes >= 2;
}
