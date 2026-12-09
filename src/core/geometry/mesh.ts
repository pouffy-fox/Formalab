import type { Mat4 } from '../math/mat4';
import { det3 } from '../math/mat4';
import type { Vec3 } from '../math/vec3';

/**
 * Maillage triangulaire indexé — la géométrie RÉELLE exportable.
 * Convention : triangles orientés dans le sens trigonométrique vus de l'extérieur
 * (normale sortante, règle de la main droite). Unité : mm.
 */
export interface Mesh {
  positions: Float32Array; // x,y,z par sommet
  indices: Uint32Array; // 3 indices par triangle
}

export interface BBox {
  min: Vec3;
  max: Vec3;
}

export const vertexCount = (m: Mesh) => m.positions.length / 3;
export const triangleCount = (m: Mesh) => m.indices.length / 3;

export function emptyBBox(): BBox {
  return { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
}

export function isEmptyBBox(b: BBox): boolean {
  return !(b.min[0] <= b.max[0]);
}

export function expandBBox(b: BBox, p: Vec3 | ArrayLike<number>): void {
  for (let i = 0; i < 3; i++) {
    if (p[i] < b.min[i]) b.min[i] = p[i];
    if (p[i] > b.max[i]) b.max[i] = p[i];
  }
}

export function unionBBox(a: BBox, b: BBox): BBox {
  const o = emptyBBox();
  if (!isEmptyBBox(a)) { expandBBox(o, a.min); expandBBox(o, a.max); }
  if (!isEmptyBBox(b)) { expandBBox(o, b.min); expandBBox(o, b.max); }
  return o;
}

export function translateMesh(m: Mesh, d: [number, number, number]): Mesh {
  const positions = new Float32Array(m.positions.length);
  for (let i = 0; i < positions.length; i += 3) { positions[i] = m.positions[i] + d[0]; positions[i + 1] = m.positions[i + 1] + d[1]; positions[i + 2] = m.positions[i + 2] + d[2]; }
  return { positions, indices: m.indices };
}

export function meshBBox(m: Mesh): BBox {
  const b = emptyBBox();
  const p = m.positions;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    if (x < b.min[0]) b.min[0] = x; if (x > b.max[0]) b.max[0] = x;
    if (y < b.min[1]) b.min[1] = y; if (y > b.max[1]) b.max[1] = y;
    if (z < b.min[2]) b.min[2] = z; if (z > b.max[2]) b.max[2] = z;
  }
  return b;
}

export const bboxSize = (b: BBox): Vec3 =>
  isEmptyBBox(b) ? [0, 0, 0] : [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];

export const bboxCenter = (b: BBox): Vec3 => [
  (b.min[0] + b.max[0]) / 2,
  (b.min[1] + b.max[1]) / 2,
  (b.min[2] + b.max[2]) / 2,
];

/** Boîte englobante d'un maillage après transformation (calcul exact sur les sommets). */
export function transformedBBox(m: Mesh, mat: Mat4): BBox {
  const b = emptyBBox();
  const p = m.positions;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    const tx = mat[0] * x + mat[4] * y + mat[8] * z + mat[12];
    const ty = mat[1] * x + mat[5] * y + mat[9] * z + mat[13];
    const tz = mat[2] * x + mat[6] * y + mat[10] * z + mat[14];
    if (tx < b.min[0]) b.min[0] = tx; if (tx > b.max[0]) b.max[0] = tx;
    if (ty < b.min[1]) b.min[1] = ty; if (ty > b.max[1]) b.max[1] = ty;
    if (tz < b.min[2]) b.min[2] = tz; if (tz > b.max[2]) b.max[2] = tz;
  }
  return b;
}

/**
 * Applique une transformation affine au maillage. Si la transformation est un
 * miroir (déterminant négatif), l'ordre des triangles est inversé pour conserver
 * des normales sortantes — indispensable pour un STL valide.
 */
export function transformMesh(m: Mesh, mat: Mat4): Mesh {
  const src = m.positions;
  const out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i += 3) {
    const x = src[i], y = src[i + 1], z = src[i + 2];
    out[i] = mat[0] * x + mat[4] * y + mat[8] * z + mat[12];
    out[i + 1] = mat[1] * x + mat[5] * y + mat[9] * z + mat[13];
    out[i + 2] = mat[2] * x + mat[6] * y + mat[10] * z + mat[14];
  }
  let indices = m.indices;
  if (det3(mat) < 0) {
    indices = new Uint32Array(m.indices.length);
    for (let t = 0; t < m.indices.length; t += 3) {
      indices[t] = m.indices[t];
      indices[t + 1] = m.indices[t + 2];
      indices[t + 2] = m.indices[t + 1];
    }
  }
  return { positions: out, indices };
}

/** Concatène plusieurs maillages (sans fusion géométrique : simple juxtaposition). */
export function concatMeshes(meshes: Mesh[]): Mesh {
  let vCount = 0, iCount = 0;
  for (const m of meshes) { vCount += m.positions.length; iCount += m.indices.length; }
  const positions = new Float32Array(vCount);
  const indices = new Uint32Array(iCount);
  let vo = 0, io = 0;
  for (const m of meshes) {
    positions.set(m.positions, vo);
    const base = vo / 3;
    for (let i = 0; i < m.indices.length; i++) indices[io + i] = m.indices[i] + base;
    vo += m.positions.length;
    io += m.indices.length;
  }
  return { positions, indices };
}

/** Volume signé (mm³) — positif pour un solide fermé correctement orienté. */
export function signedVolume(m: Mesh): number {
  const p = m.positions, idx = m.indices;
  let v = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    v +=
      p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) -
      p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) +
      p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

export function surfaceArea(m: Mesh): number {
  const p = m.positions, idx = m.indices;
  let s = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    s += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return s;
}

export interface TopologyReport {
  vertices: number;
  triangles: number;
  edges: number;
  /** Arêtes utilisées par un seul triangle (maillage ouvert). */
  boundaryEdges: number;
  /** Arêtes partagées par plus de deux triangles. */
  nonManifoldEdges: number;
  /** Arêtes dont les deux triangles ont la même orientation (normales incohérentes). */
  inconsistentEdges: number;
  /** Triangles d'aire quasi nulle ou à indices répétés. */
  degenerateTriangles: number;
  eulerCharacteristic: number;
  /** Fermé, 2-variété, orientation cohérente, sans triangle dégénéré. */
  isWatertight: boolean;
  volume: number;
}

/**
 * Analyse topologique sur la connectivité indexée.
 * (Les sommets doivent être partagés — les générateurs de FormaLab le garantissent.)
 */
export function analyzeTopology(m: Mesh, areaEpsilon = 1e-10): TopologyReport {
  const idx = m.indices;
  const p = m.positions;
  const directed = new Map<string, number>();
  const undirected = new Map<string, number>();
  let degenerate = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const tri = [idx[t], idx[t + 1], idx[t + 2]];
    if (tri[0] === tri[1] || tri[1] === tri[2] || tri[0] === tri[2]) {
      degenerate++;
      continue;
    }
    const a = tri[0] * 3, b = tri[1] * 3, c = tri[2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const area2 = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    if (area2 / 2 < areaEpsilon) degenerate++;
    for (let e = 0; e < 3; e++) {
      const i = tri[e], j = tri[(e + 1) % 3];
      const dk = i + '_' + j;
      directed.set(dk, (directed.get(dk) ?? 0) + 1);
      const uk = i < j ? i + '_' + j : j + '_' + i;
      undirected.set(uk, (undirected.get(uk) ?? 0) + 1);
    }
  }
  let boundary = 0, nonManifold = 0, inconsistent = 0;
  for (const [k, n] of undirected) {
    if (n === 1) boundary++;
    else if (n > 2) nonManifold++;
    else {
      const [i, j] = k.split('_');
      // Correctement orientée : une fois i→j et une fois j→i.
      if ((directed.get(i + '_' + j) ?? 0) !== 1 || (directed.get(j + '_' + i) ?? 0) !== 1) inconsistent++;
    }
  }
  const used = new Set<number>(idx);
  const V = used.size, E = undirected.size, F = idx.length / 3;
  return {
    vertices: V,
    triangles: F,
    edges: E,
    boundaryEdges: boundary,
    nonManifoldEdges: nonManifold,
    inconsistentEdges: inconsistent,
    degenerateTriangles: degenerate,
    eulerCharacteristic: V - E + F,
    isWatertight: boundary === 0 && nonManifold === 0 && inconsistent === 0 && degenerate === 0 && F > 0,
    volume: signedVolume(m),
  };
}

/**
 * Soude les sommets confondus (tolérance en mm). Utile après import STL
 * (où chaque triangle possède ses propres sommets) avant une analyse topologique.
 */
export function weldVertices(m: Mesh, tolerance = 1e-4): Mesh {
  const map = new Map<string, number>();
  const remap = new Uint32Array(m.positions.length / 3);
  const out: number[] = [];
  const q = 1 / tolerance;
  for (let i = 0; i < m.positions.length / 3; i++) {
    const x = m.positions[i * 3], y = m.positions[i * 3 + 1], z = m.positions[i * 3 + 2];
    const key = Math.round(x * q) + ',' + Math.round(y * q) + ',' + Math.round(z * q);
    let id = map.get(key);
    if (id === undefined) {
      id = out.length / 3;
      map.set(key, id);
      out.push(x, y, z);
    }
    remap[i] = id;
  }
  const indices = new Uint32Array(m.indices.length);
  for (let i = 0; i < indices.length; i++) indices[i] = remap[m.indices[i]];
  return { positions: new Float32Array(out), indices };
}
