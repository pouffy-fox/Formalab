/** Point 2D. */
export type Vec2 = [number, number];

/** Aire signée (positive = sens trigonométrique). */
export function signedArea2D(poly: Vec2[]): number {
  let a = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const p = poly[i], q = poly[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

/** Supprime les points consécutifs confondus ou alignés. */
export function cleanPolygon(poly: Vec2[], eps = 1e-9): Vec2[] {
  let pts = poly.slice();
  let changed = true;
  while (changed && pts.length > 3) {
    changed = false;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      const dup = Math.hypot(b[0] - a[0], b[1] - a[1]) < eps;
      if (dup || Math.abs(cross) < eps) {
        pts.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return pts;
}

/** Garantit l'orientation trigonométrique. */
export function ensureCCW(poly: Vec2[]): Vec2[] {
  return signedArea2D(poly) < 0 ? poly.slice().reverse() : poly;
}

function pointInTriangle(p: Vec2, a: Vec2, b: Vec2, c: Vec2): boolean {
  const d1 = (p[0] - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (p[1] - b[1]);
  const d2 = (p[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (p[1] - c[1]);
  const d3 = (p[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (p[1] - a[1]);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

/**
 * Triangulation par découpage d'oreilles d'un polygone simple (sans trou),
 * supposé orienté dans le sens trigonométrique. Retourne des triplets d'indices CCW.
 */
export function earClip(poly: Vec2[]): number[] {
  const n = poly.length;
  if (n < 3) return [];
  const remaining = Array.from({ length: n }, (_, i) => i);
  const out: number[] = [];
  let guard = 0;
  while (remaining.length > 3 && guard < n * n) {
    guard++;
    let clipped = false;
    for (let k = 0; k < remaining.length; k++) {
      const ia = remaining[(k - 1 + remaining.length) % remaining.length];
      const ib = remaining[k];
      const ic = remaining[(k + 1) % remaining.length];
      const a = poly[ia], b = poly[ib], c = poly[ic];
      const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (cross <= 1e-12) continue; // sommet réflexe
      let inside = false;
      for (const j of remaining) {
        if (j === ia || j === ib || j === ic) continue;
        if (pointInTriangle(poly[j], a, b, c)) { inside = true; break; }
      }
      if (inside) continue;
      out.push(ia, ib, ic);
      remaining.splice(k, 1);
      clipped = true;
      break;
    }
    if (!clipped) throw new Error('Triangulation impossible : le contour se recoupe ou est dégénéré.');
  }
  if (remaining.length === 3) out.push(remaining[0], remaining[1], remaining[2]);
  return out;
}
