import type { Mesh, BBox } from '../core/geometry/mesh';
import type { Mat4 } from '../core/math/mat4';
import { invert, transformDirection, transformPoint } from '../core/math/mat4';
import type { Vec3 } from '../core/math/vec3';
import { add, dot, scale, sub, cross, length } from '../core/math/vec3';
import type { Ray } from './camera';

/** Intersection rayon / boîte (méthode des dalles). Renvoie t d'entrée ou null. */
export function rayBox(origin: Vec3, dir: Vec3, b: BBox): number | null {
  let tmin = -Infinity, tmax = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(dir[i]) < 1e-12) {
      if (origin[i] < b.min[i] || origin[i] > b.max[i]) return null;
    } else {
      let t1 = (b.min[i] - origin[i]) / dir[i], t2 = (b.max[i] - origin[i]) / dir[i];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  return tmax < 0 ? null : Math.max(tmin, 0);
}

/** Intersection rayon / maillage en repère local (Möller–Trumbore, double face). */
export function rayMeshLocal(origin: Vec3, dir: Vec3, m: Mesh): number | null {
  const p = m.positions, idx = m.indices;
  let best: number | null = null;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const e1x = p[b] - p[a], e1y = p[b + 1] - p[a + 1], e1z = p[b + 2] - p[a + 2];
    const e2x = p[c] - p[a], e2y = p[c + 1] - p[a + 1], e2z = p[c + 2] - p[a + 2];
    const px = dir[1] * e2z - dir[2] * e2y, py = dir[2] * e2x - dir[0] * e2z, pz = dir[0] * e2y - dir[1] * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-14) continue;
    const inv = 1 / det;
    const tx = origin[0] - p[a], ty = origin[1] - p[a + 1], tz = origin[2] - p[a + 2];
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (dir[0] * qx + dir[1] * qy + dir[2] * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const d = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (d > 1e-9 && (best === null || d < best)) best = d;
  }
  return best;
}

export interface Pickable {
  id: string;
  mesh: Mesh;
  matrix: Mat4;
  localBBox: BBox;
}

export interface PickHit {
  id: string;
  /** Distance le long du rayon (repère monde). */
  distance: number;
  point: Vec3;
}

/** Objet le plus proche touché par un rayon (repère monde). */
export function pick(ray: Ray, items: Pickable[]): PickHit | null {
  let best: PickHit | null = null;
  for (const it of items) {
    const inv = invert(it.matrix);
    if (!inv) continue;
    const o = transformPoint(inv, ray.origin);
    const d = transformDirection(inv, ray.dir);
    if (rayBox(o, d, it.localBBox) === null) continue;
    const t = rayMeshLocal(o, d, it.mesh);
    if (t === null) continue;
    // t est exprimé dans l'échelle locale : on revient au monde.
    const localPoint = add(o, scale(d, t));
    const world = transformPoint(it.matrix, localPoint);
    const dist = dot(sub(world, ray.origin), ray.dir);
    if (!best || dist < best.distance) best = { id: it.id, distance: dist, point: world };
  }
  return best;
}

/** Intersection rayon / plan (point + normale). */
export function rayPlane(ray: Ray, point: Vec3, normal: Vec3): Vec3 | null {
  const denom = dot(ray.dir, normal);
  if (Math.abs(denom) < 1e-9) return null;
  const t = dot(sub(point, ray.origin), normal) / denom;
  if (t < 0 && Math.abs(t) > 1e7) return null;
  return add(ray.origin, scale(ray.dir, t));
}

/**
 * Paramètre s du point de la droite (p0 + s·axis) le plus proche du rayon.
 * Sert au glisser le long d'un axe. Renvoie null si le rayon est quasi parallèle à l'axe.
 */
export function closestOnAxis(ray: Ray, p0: Vec3, axis: Vec3): number | null {
  const w = sub(p0, ray.origin);
  const b = dot(axis, ray.dir);
  const denom = 1 - b * b;
  if (denom < 1e-4) return null;
  const d = dot(axis, w), e = dot(ray.dir, w);
  return (b * e - d) / denom;
}

export const vecLen = length;
export const vecCross = cross;
