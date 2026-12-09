import type { Mesh } from '../core/geometry/mesh';

/** Données prêtes pour le GPU (non indexées) : purement visuelles, jamais exportées. */
export interface RenderData {
  positions: Float32Array; // 3 sommets par triangle
  normals: Float32Array;
  /** Arêtes vives (angle > seuil) : contour façon CAO. */
  featureEdges: Float32Array;
  /** Toutes les arêtes : mode filaire. */
  wireEdges: Float32Array;
}

/**
 * Normales lissées par sommet, avec rupture au-delà de l'angle de pli (30° par défaut) :
 * une sphère paraît lisse, un cube garde des arêtes nettes.
 */
export function buildRenderData(mesh: Mesh, creaseDeg = 30): RenderData {
  const p = mesh.positions, idx = mesh.indices;
  const triCount = idx.length / 3;
  const fn = new Float32Array(triCount * 3); // normales de faces pondérées par l'aire
  const fnUnit = new Float32Array(triCount * 3);
  const vertFaces: number[][] = Array.from({ length: p.length / 3 }, () => []);
  for (let t = 0; t < triCount; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    fn.set([nx, ny, nz], t * 3);
    fnUnit.set([nx / l, ny / l, nz / l], t * 3);
    vertFaces[idx[t * 3]].push(t);
    vertFaces[idx[t * 3 + 1]].push(t);
    vertFaces[idx[t * 3 + 2]].push(t);
  }
  const cosCrease = Math.cos((creaseDeg * Math.PI) / 180);
  const positions = new Float32Array(triCount * 9);
  const normals = new Float32Array(triCount * 9);
  for (let t = 0; t < triCount; t++) {
    const tnx = fnUnit[t * 3], tny = fnUnit[t * 3 + 1], tnz = fnUnit[t * 3 + 2];
    for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k];
      positions.set([p[v * 3], p[v * 3 + 1], p[v * 3 + 2]], t * 9 + k * 3);
      let sx = 0, sy = 0, sz = 0;
      for (const f of vertFaces[v]) {
        if (fnUnit[f * 3] * tnx + fnUnit[f * 3 + 1] * tny + fnUnit[f * 3 + 2] * tnz >= cosCrease) {
          sx += fn[f * 3]; sy += fn[f * 3 + 1]; sz += fn[f * 3 + 2];
        }
      }
      const l = Math.hypot(sx, sy, sz) || 1;
      normals.set([sx / l, sy / l, sz / l], t * 9 + k * 3);
    }
  }
  // Arêtes
  const edgeFaces = new Map<string, number[]>();
  for (let t = 0; t < triCount; t++) {
    for (let k = 0; k < 3; k++) {
      const i = idx[t * 3 + k], j = idx[t * 3 + ((k + 1) % 3)];
      const key = i < j ? i + '_' + j : j + '_' + i;
      const list = edgeFaces.get(key);
      if (list) list.push(t); else edgeFaces.set(key, [t]);
    }
  }
  const feat: number[] = [], wire: number[] = [];
  const cosFeature = Math.cos((creaseDeg * Math.PI) / 180);
  for (const [key, faces] of edgeFaces) {
    const [i, j] = key.split('_').map(Number);
    const seg = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2], p[j * 3], p[j * 3 + 1], p[j * 3 + 2]];
    wire.push(...seg);
    let sharp = faces.length !== 2;
    if (!sharp) {
      const [f, g] = faces;
      const d = fnUnit[f * 3] * fnUnit[g * 3] + fnUnit[f * 3 + 1] * fnUnit[g * 3 + 1] + fnUnit[f * 3 + 2] * fnUnit[g * 3 + 2];
      sharp = d < cosFeature;
    }
    if (sharp) feat.push(...seg);
  }
  return { positions, normals, featureEdges: new Float32Array(feat), wireEdges: new Float32Array(wire) };
}
