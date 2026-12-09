import type { Mesh } from './mesh';
import { bboxCenter, meshBBox, transformMesh } from './mesh';
import type { Vec2 } from './triangulate';
import { cleanPolygon, earClip, ensureCCW } from './triangulate';
import { translation } from '../math/mat4';
import type { Mat4 } from '../math/mat4';

/** Pavé centré sur l'origine. */
export function box(sx: number, sy: number, sz: number): Mesh {
  const x = sx / 2, y = sy / 2, z = sz / 2;
  const positions = new Float32Array([
    -x, -y, -z, x, -y, -z, x, y, -z, -x, y, -z,
    -x, -y, z, x, -y, z, x, y, z, -x, y, z,
  ]);
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, // dessous (-Z)
    4, 5, 6, 4, 6, 7, // dessus (+Z)
    0, 1, 5, 0, 5, 4, // avant (-Y)
    2, 3, 7, 2, 7, 6, // arrière (+Y)
    1, 2, 6, 1, 6, 5, // droite (+X)
    3, 0, 4, 3, 4, 7, // gauche (-X)
  ]);
  return { positions, indices };
}

/**
 * Extrusion d'un contour 2D simple (plan XY) sur une hauteur h (de z=0 à z=h).
 * Produit un solide fermé et correctement orienté.
 */
export function extrudePolygon(polygon: Vec2[], height: number): Mesh {
  const poly = ensureCCW(cleanPolygon(polygon));
  const n = poly.length;
  if (n < 3) throw new Error('Contour trop simple pour une extrusion.');
  const tris = earClip(poly);
  const positions = new Float32Array(n * 2 * 3);
  for (let i = 0; i < n; i++) {
    positions.set([poly[i][0], poly[i][1], 0], i * 3);
    positions.set([poly[i][0], poly[i][1], height], (n + i) * 3);
  }
  const idx: number[] = [];
  for (let t = 0; t < tris.length; t += 3) {
    idx.push(n + tris[t], n + tris[t + 1], n + tris[t + 2]); // dessus
    idx.push(tris[t], tris[t + 2], tris[t + 1]); // dessous (inversé)
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    idx.push(i, j, n + j, i, n + j, n + i);
  }
  return { positions, indices: new Uint32Array(idx) };
}

/**
 * Révolution d'un profil (r, z) autour de l'axe Z.
 * - closed=false : profil ouvert dont le premier et le dernier point sont sur l'axe (r=0) → pôles.
 * - closed=true : boucle fermée ne touchant pas l'axe (tore, tube).
 * Le profil doit être orienté dans le sens trigonométrique dans le plan (r, z).
 */
export function lathe(profile: Vec2[], segments: number, closed: boolean): Mesh {
  const seg = Math.max(3, Math.floor(segments));
  const pts = profile;
  const m = pts.length;
  const ringStart: number[] = [];
  const isPole: boolean[] = [];
  const pos: number[] = [];
  for (let i = 0; i < m; i++) {
    const [r, z] = pts[i];
    const pole = !closed && Math.abs(r) < 1e-9;
    if (pole && i !== 0 && i !== m - 1) throw new Error('Un profil ne peut toucher l’axe qu’à ses extrémités.');
    isPole.push(pole);
    ringStart.push(pos.length / 3);
    if (pole) {
      pos.push(0, 0, z);
    } else {
      for (let j = 0; j < seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        pos.push(r * Math.cos(a), r * Math.sin(a), z);
      }
    }
  }
  const vid = (i: number, j: number) => (isPole[i] ? ringStart[i] : ringStart[i] + (j % seg));
  const idx: number[] = [];
  const rows = closed ? m : m - 1;
  for (let i = 0; i < rows; i++) {
    const i2 = (i + 1) % m;
    for (let j = 0; j < seg; j++) {
      const A = vid(i, j), B = vid(i, j + 1), C = vid(i2, j + 1), D = vid(i2, j);
      if (A !== B && B !== C && A !== C) idx.push(A, B, C);
      if (A !== C && C !== D && A !== D) idx.push(A, C, D);
    }
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

/** Arc de cercle (r, z) de a0 à a1 (radians), centre (cr, cz), n segments. */
export function arc(cr: number, cz: number, radius: number, a0: number, a1: number, n: number): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cr + radius * Math.cos(a), cz + radius * Math.sin(a)]);
  }
  return out;
}

/** Polygone régulier de rayon circonscrit r. */
export function regularPolygon(sides: number, r: number, startAngle = Math.PI / 2): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < sides; i++) {
    const a = startAngle + (i / sides) * Math.PI * 2;
    out.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  return out;
}

/** Rectangle aux coins arrondis, centré. */
export function roundedRect(w: number, h: number, radius: number, cornerSegments: number): Vec2[] {
  const r = Math.max(0, Math.min(radius, w / 2 - 1e-6, h / 2 - 1e-6));
  if (r <= 1e-6) return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  const out: Vec2[] = [];
  const corners: [number, number, number][] = [
    [w / 2 - r, -h / 2 + r, -Math.PI / 2],
    [w / 2 - r, h / 2 - r, 0],
    [-w / 2 + r, h / 2 - r, Math.PI / 2],
    [-w / 2 + r, -h / 2 + r, Math.PI],
  ];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= cornerSegments; i++) {
      const a = a0 + (Math.PI / 2) * (i / cornerSegments);
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  }
  return out;
}

/** Recentre un maillage sur le centre de sa boîte englobante. */
export function centerMesh(m: Mesh): Mesh {
  const c = bboxCenter(meshBBox(m));
  return transformMesh(m, translation([-c[0], -c[1], -c[2]]));
}

export function applyMatrix(m: Mesh, mat: Mat4): Mesh {
  return transformMesh(m, mat);
}
