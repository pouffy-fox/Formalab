/** Import de modèles : STL, OBJ et 3MF (phase 6). Même validation honnête pour tous les formats. */
import type { Mesh } from '../geometry/mesh';
import type { StlImportResult } from './importStl';
import { importSTL, MAX_IMPORT_TRIANGLES, processRawMesh } from './importStl';
import { readZip } from './zip';

export interface ImportedItem { name: string; result: StlImportResult }

/** OBJ : v / f (indices positifs ou négatifs, formats v, v/vt, v//vn, v/vt/vn). Polygones découpés en éventail. Unités supposées en mm. */
export function parseOBJ(text: string): Mesh {
  const pos: number[] = [];
  const idx: number[] = [];
  let skipped = 0;
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (t.startsWith('v ')) {
      const p = t.split(/\s+/).slice(1, 4).map(Number);
      if (p.length < 3 || p.some((x) => !Number.isFinite(x))) throw new Error('Fichier OBJ invalide : sommet illisible.');
      pos.push(p[0], p[1], p[2]);
    } else if (t.startsWith('f ')) {
      const n = pos.length / 3;
      const f = t.split(/\s+/).slice(1).map((tok) => {
        const i = parseInt(tok.split('/')[0], 10);
        return i < 0 ? n + i : i - 1;
      });
      if (f.length < 3 || f.some((i) => !Number.isInteger(i) || i < 0 || i >= n)) { skipped++; continue; }
      for (let k = 1; k + 1 < f.length; k++) idx.push(f[0], f[k], f[k + 1]);
    }
  }
  if (!idx.length) throw new Error(skipped ? 'Aucune face OBJ valide (indices hors limites).' : 'Ce fichier OBJ ne contient aucune face.');
  if (idx.length / 3 > MAX_IMPORT_TRIANGLES) throw new Error(`Modèle trop lourd (${(idx.length / 3).toLocaleString('fr-FR')} triangles, maximum ${MAX_IMPORT_TRIANGLES.toLocaleString('fr-FR')}).`);
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

const UNIT_MM: Record<string, number> = { micron: 0.001, millimeter: 1, centimeter: 10, meter: 1000, inch: 25.4, foot: 304.8 };
type M12 = number[];
const parseM = (s: string | undefined): M12 | null => { if (!s) return null; const a = s.trim().split(/\s+/).map(Number); return a.length === 12 && a.every(Number.isFinite) ? a : null; };
const attr = (tag: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];
const xmlDecode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** 3MF : objets du fichier principal 3D/3dmodel.model, composants et matrices de construction. Ne lit ni couleurs, ni matériaux, ni fichiers externes. */
export async function parse3MF(buf: ArrayBuffer): Promise<{ name: string; mesh: Mesh }[]> {
  const files = await readZip(buf);
  const key = [...files.keys()].find((k) => /^3d\/3dmodel\.model$/i.test(k)) ?? [...files.keys()].find((k) => /\.model$/i.test(k));
  if (!key) throw new Error('Ce 3MF ne contient pas de modèle (3D/3dmodel.model introuvable).');
  const xml = new TextDecoder().decode(files.get(key)!);
  const unit = UNIT_MM[/<model[^>]*\bunit="([^"]*)"/.exec(xml)?.[1] ?? 'millimeter'] ?? 1;
  if (/<(object|component)[^>]*\bp:path=/.test(xml)) throw new Error('Ce 3MF répartit le modèle sur plusieurs fichiers internes (extension « production ») : non pris en charge. Exporte-le en STL.');
  type Obj = { name: string; mesh?: Mesh; comps: { id: string; m: M12 | null }[] };
  const objs = new Map<string, Obj>();
  for (const m of xml.matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
    const id = attr(m[1], 'id');
    if (!id) continue;
    const o: Obj = { name: xmlDecode(attr(m[1], 'name') ?? `Objet ${id}`), comps: [] };
    const body = m[2];
    if (/<mesh[\s>]/.test(body)) {
      const pos: number[] = [], idx: number[] = [];
      for (const v of body.matchAll(/<vertex\b([^>]*?)\/?>/g)) pos.push(Number(attr(v[1], 'x')), Number(attr(v[1], 'y')), Number(attr(v[1], 'z')));
      for (const t of body.matchAll(/<triangle\b([^>]*?)\/?>/g)) idx.push(Number(attr(t[1], 'v1')), Number(attr(t[1], 'v2')), Number(attr(t[1], 'v3')));
      const n = pos.length / 3;
      if (pos.some((x) => !Number.isFinite(x)) || idx.some((i) => !Number.isInteger(i) || i < 0 || i >= n)) throw new Error(`3MF invalide : l’objet « ${o.name} » contient des sommets ou des triangles illisibles.`);
      o.mesh = { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
    }
    for (const c of body.matchAll(/<component\b([^>]*?)\/?>/g)) o.comps.push({ id: attr(c[1], 'objectid') ?? '', m: parseM(attr(c[1], 'transform')) });
    objs.set(id, o);
  }
  const apply = (mesh: Mesh, m: M12 | null, s: number): Mesh => {
    const p = new Float32Array(mesh.positions.length);
    for (let i = 0; i < p.length; i += 3) {
      let x = mesh.positions[i], y = mesh.positions[i + 1], z = mesh.positions[i + 2];
      if (m) [x, y, z] = [x * m[0] + y * m[3] + z * m[6] + m[9], x * m[1] + y * m[4] + z * m[7] + m[10], x * m[2] + y * m[5] + z * m[8] + m[11]];
      p[i] = x * s; p[i + 1] = y * s; p[i + 2] = z * s;
    }
    // une matrice de miroir (déterminant < 0) inverse l'orientation des faces
    const det = m ? m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]) : 1;
    const ix = det < 0 ? Uint32Array.from(mesh.indices, (_v, k) => mesh.indices[k - (k % 3) + [0, 2, 1][k % 3]]) : mesh.indices;
    return { positions: p, indices: ix };
  };
  const flat = (id: string, depth = 0): Mesh[] => {
    const o = objs.get(id);
    if (!o || depth > 8) return [];
    const out: Mesh[] = o.mesh ? [o.mesh] : [];
    for (const c of o.comps) for (const sub of flat(c.id, depth + 1)) out.push(c.m ? apply(sub, c.m, 1) : sub);
    return out;
  };
  const merge = (ms: Mesh[]): Mesh => {
    const pos: number[] = [], idx: number[] = [];
    for (const m of ms) { const b = pos.length / 3; pos.push(...m.positions); for (const i of m.indices) idx.push(i + b); }
    return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
  };
  const items: { name: string; mesh: Mesh }[] = [];
  for (const it of xml.matchAll(/<item\b([^>]*?)\/?>/g)) {
    const id = attr(it[1], 'objectid');
    if (!id || !objs.has(id)) continue;
    if (/\bprintable="0"/.test(it[1])) continue;
    const parts = flat(id);
    if (!parts.length) continue;
    items.push({ name: objs.get(id)!.name, mesh: apply(merge(parts), parseM(attr(it[1], 'transform')), unit) });
  }
  if (!items.length) throw new Error('Ce 3MF ne contient aucun objet à imprimer.');
  return items;
}

/** Point d'entrée unique : choisit le format d'après l'extension. Chaque objet ressort recentré (comme l'import STL). */
export async function importModelFile(fileName: string, data: ArrayBuffer): Promise<ImportedItem[]> {
  const ext = /\.([a-z0-9]+)$/i.exec(fileName)?.[1].toLowerCase();
  const base = fileName.replace(/\.[a-z0-9]+$/i, '') || 'Modèle importé';
  if (ext === 'stl') return [{ name: base, result: importSTL(data) }];
  if (ext === 'obj') return [{ name: base, result: processRawMesh(parseOBJ(new TextDecoder().decode(data))) }];
  if (ext === '3mf') {
    const parts = await parse3MF(data);
    return parts.map((p) => ({ name: parts.length === 1 ? base : p.name, result: processRawMesh(p.mesh) }));
  }
  throw new Error('Format non pris en charge. Formats acceptés : STL, OBJ, 3MF (modèles) et SVG (dessin à extruder).');
}
