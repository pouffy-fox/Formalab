import type { Mesh } from '../geometry/mesh';

/**
 * Export STL. Le format STL n'a pas d'unité : par convention (et comme l'attendent
 * OrcaSlicer, Cura, PrusaSlicer, Elegoo Cura), 1 unité = 1 mm.
 */

function triNormal(p: Float32Array, a: number, b: number, c: number): [number, number, number] {
  const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
  const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

export function toBinarySTL(mesh: Mesh, header = 'FormaLab 3D - unites : mm'): ArrayBuffer {
  const triCount = mesh.indices.length / 3;
  const buf = new ArrayBuffer(84 + triCount * 50);
  const dv = new DataView(buf);
  const h = header.slice(0, 79);
  for (let i = 0; i < 80; i++) dv.setUint8(i, i < h.length ? h.charCodeAt(i) & 0x7f : 0);
  dv.setUint32(80, triCount, true);
  const p = mesh.positions, idx = mesh.indices;
  let o = 84;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const n = triNormal(p, a, b, c);
    dv.setFloat32(o, n[0], true); dv.setFloat32(o + 4, n[1], true); dv.setFloat32(o + 8, n[2], true);
    o += 12;
    for (const v of [a, b, c]) {
      dv.setFloat32(o, p[v], true); dv.setFloat32(o + 4, p[v + 1], true); dv.setFloat32(o + 8, p[v + 2], true);
      o += 12;
    }
    dv.setUint16(o, 0, true);
    o += 2;
  }
  return buf;
}

const fmt = (n: number) => {
  const s = n.toExponential(6);
  return s === '-0.000000e+0' ? '0.000000e+0' : s;
};

export function toAsciiSTL(mesh: Mesh, name = 'formalab'): string {
  const safe = name.replace(/[^A-Za-z0-9_-]/g, '_') || 'formalab';
  const p = mesh.positions, idx = mesh.indices;
  const lines: string[] = [`solid ${safe}`];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const n = triNormal(p, a, b, c);
    lines.push(`  facet normal ${fmt(n[0])} ${fmt(n[1])} ${fmt(n[2])}`, '    outer loop');
    for (const v of [a, b, c]) lines.push(`      vertex ${fmt(p[v])} ${fmt(p[v + 1])} ${fmt(p[v + 2])}`);
    lines.push('    endloop', '  endfacet');
  }
  lines.push(`endsolid ${safe}`);
  return lines.join('\n') + '\n';
}

/**
 * Lecture STL (binaire ou ASCII). Chaque triangle possède ses propres sommets :
 * utiliser weldVertices() avant une analyse topologique.
 * (Utilisé en phase 1 pour les tests ; l'import utilisateur arrive en phase 2.)
 */
export function parseSTL(data: ArrayBuffer): Mesh {
  const bytes = new Uint8Array(data);
  const dv = new DataView(data);
  const isBinary = (() => {
    if (data.byteLength < 84) return false;
    const n = dv.getUint32(80, true);
    if (84 + n * 50 === data.byteLength) return true;
    const head = new TextDecoder().decode(bytes.subarray(0, Math.min(512, bytes.length)));
    return !/^\s*solid[\s\S]*facet/.test(head);
  })();
  if (isBinary) {
    const n = dv.getUint32(80, true);
    if (84 + n * 50 > data.byteLength) throw new Error('Fichier STL binaire tronqué.');
    const positions = new Float32Array(n * 9);
    let o = 84;
    for (let t = 0; t < n; t++) {
      o += 12;
      for (let k = 0; k < 9; k++) { positions[t * 9 + k] = dv.getFloat32(o, true); o += 4; }
      o += 2;
    }
    const indices = new Uint32Array(n * 3).map((_, i) => i);
    return { positions, indices };
  }
  const text = new TextDecoder().decode(bytes);
  const re = /vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/g;
  const pts: number[] = [];
  let mm: RegExpExecArray | null;
  while ((mm = re.exec(text))) pts.push(parseFloat(mm[1]), parseFloat(mm[2]), parseFloat(mm[3]));
  if (pts.length % 9 !== 0 || pts.length === 0) throw new Error('Fichier STL ASCII invalide.');
  const positions = new Float32Array(pts);
  const indices = new Uint32Array(pts.length / 3).map((_, i) => i);
  return { positions, indices };
}
