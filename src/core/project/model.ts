import type { Vec3 } from '../math/vec3';
import type { Mesh } from '../geometry/mesh';
import type { ShapeType } from '../geometry/shapes';
import { SHAPE_MAP, defaultParams, sanitizeParams } from '../geometry/shapes';

/** Version du format de projet .formalab. Incrémenter + ajouter une migration à chaque changement. */
export const PROJECT_FORMAT_VERSION = 1;

export interface Transform {
  /** Centre de l'objet (mm), repère du plateau : origine au centre, Z vers le haut. */
  position: Vec3;
  /** Rotation en degrés (X puis Y puis Z, axes du monde). */
  rotation: Vec3;
  /** Facteurs d'échelle (1 = taille d'origine). */
  scale: Vec3;
}

export interface PrimitiveObject {
  id: string;
  kind: 'primitive';
  name: string;
  shape: ShapeType;
  params: Record<string, number>;
  transform: Transform;
  color: string;
  visible: boolean;
  locked: boolean;
}

/** Recette d'un maillage généré (texte, SVG) : permet de le régénérer avec d'autres réglages. */
export type MeshRecipe =
  | { type: 'text'; text: string; size: number; depth: number; spacing: number; align: 'left' | 'center' | 'right' }
  | { type: 'svg'; svg: string; width: number; depth: number }
  | { type: 'technical'; element: string; values: Record<string, number> }
  /** Résultat réversible d'une opération booléenne (NON VALIDÉE) : les objets d'origine sont conservés ici. */
  | { type: 'boolean'; op: 'union' | 'subtract' | 'intersect'; operands: SceneObject[] };

/**
 * Maillage importé (STL) ou généré (texte, SVG). Un STL ne contient pas d'historique de conception :
 * on peut le transformer, le dupliquer, l'exporter, mais pas modifier ses paramètres d'origine.
 */
export interface MeshObject {
  id: string;
  kind: 'mesh';
  name: string;
  /** Maillage local, centré sur l'origine (mm). Partagé entre copies : ne jamais le modifier en place. */
  mesh: Mesh;
  /** Identifiant du maillage (cache d'affichage) — identique pour les copies d'un même import. */
  meshKey: string;
  source: { fileName: string; triangles: number; watertight: boolean; importedAt: number };
  /** Présent pour un texte ou un SVG extrudé : réglages d'origine (modifiables). */
  recipe?: MeshRecipe;
  transform: Transform;
  color: string;
  visible: boolean;
  locked: boolean;
}

/** Union discriminée — la phase 2 ajoutera 'boolean' (opération non destructive, nécessite Manifold). */
export type SceneObject = PrimitiveObject | MeshObject;

export const isPrimitive = (o: SceneObject): o is PrimitiveObject => o.kind === 'primitive';
export const isMesh = (o: SceneObject): o is MeshObject => o.kind === 'mesh';

/** État d'une pièce telle que l'assistant l'a générée (sert à détecter les modifications manuelles). */
export interface GuidedPartState {
  key: string; // « nom#n » : n = rang parmi les pièces de même nom
  objectId: string;
  shape: string;
  params: Record<string, number>;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
}

/** Un assemblage créé par l'assistant : réponses conservées pour pouvoir le régénérer plus tard. */
export interface GuidedInstance {
  id: string;
  templateId: string;
  values: Record<string, number>;
  /** Centre XY de l'assemblage à sa création (mm). */
  center: [number, number];
  parts: GuidedPartState[];
}

export interface ProjectDoc {
  formatVersion: number;
  objects: SceneObject[];
  /** Assemblages issus de l'assistant de création guidée (réponses mémorisées). */
  guided?: GuidedInstance[];
}

export interface ProjectMeta {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  favorite: boolean;
  folder: string;
  /** Date de mise à la corbeille (null = projet actif). */
  deletedAt: number | null;
  thumbnail: string | null;
  objectCount: number;
}

export interface ProjectRecord extends ProjectMeta {
  doc: ProjectDoc;
}

export const PALETTE = ['#3b82f6', '#f97316', '#10b981', '#e11d48', '#8b5cf6', '#eab308', '#06b6d4', '#64748b'];

export function uid(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function emptyDoc(): ProjectDoc {
  return { formatVersion: PROJECT_FORMAT_VERSION, objects: [] };
}

export function createPrimitive(shape: ShapeType, index: number, overrides: Partial<PrimitiveObject> = {}): PrimitiveObject {
  return {
    id: uid(),
    kind: 'primitive',
    name: `${SHAPE_MAP[shape].label} ${index}`,
    shape,
    params: defaultParams(shape),
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    color: PALETTE[(index - 1) % PALETTE.length],
    visible: true,
    locked: false,
    ...overrides,
  };
}

export function newProjectRecord(name: string): ProjectRecord {
  const now = Date.now();
  return {
    id: uid(), name, createdAt: now, updatedAt: now, favorite: false, folder: '',
    deletedAt: null, thumbnail: null, objectCount: 0, doc: emptyDoc(),
  };
}

const isVec3 = (v: unknown): v is Vec3 =>
  Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));

/**
 * Valide et migre un document (provenant d'IndexedDB ou d'un fichier importé).
 * Ne jette jamais silencieusement un objet valide ; signale les objets ignorés.
 */
export function migrateDoc(raw: unknown): { doc: ProjectDoc; warnings: string[] } {
  const warnings: string[] = [];
  const r = (raw ?? {}) as { formatVersion?: number; objects?: unknown[] };
  const version = typeof r.formatVersion === 'number' ? r.formatVersion : 1;
  if (version > PROJECT_FORMAT_VERSION) {
    warnings.push(`Ce projet a été créé avec une version plus récente de FormaLab (format ${version}). Certaines données pourraient ne pas être affichées.`);
  }
  const objects: SceneObject[] = [];
  // Maillages partagés : décodés une seule fois, les duplicatas pointent vers les mêmes tableaux en mémoire.
  const rawTable = ((raw as { meshes?: unknown })?.meshes ?? {}) as Record<string, { positions?: unknown; indices?: unknown }>;
  const sharedTable: Record<string, { positions?: unknown; indices?: unknown }> = {};
  for (const [k, v] of Object.entries(rawTable)) {
    const positions = decodeArray(v?.positions, Float32Array), indices = decodeArray(v?.indices, Uint32Array);
    if (positions && indices) sharedTable[k] = { positions, indices };
  }
  for (const o of Array.isArray(r.objects) ? r.objects : []) {
    if ((o as { kind?: string })?.kind === 'mesh') {
      const m = migrateMeshObject(o as Record<string, unknown>, sharedTable);
      if (m) objects.push(m);
      else warnings.push(`Maillage importé illisible, ignoré : ${String((o as { name?: string }).name ?? '?')}`);
      continue;
    }
    const obj = o as Partial<PrimitiveObject>;
    if (obj?.kind !== 'primitive' || !obj.shape || !(obj.shape in SHAPE_MAP)) {
      warnings.push(`Objet ignoré (type inconnu) : ${String(obj?.name ?? '?')}`);
      continue;
    }
    const t = (obj.transform ?? {}) as Partial<Transform>;
    objects.push({
      id: typeof obj.id === 'string' ? obj.id : uid(),
      kind: 'primitive',
      name: typeof obj.name === 'string' ? obj.name : SHAPE_MAP[obj.shape].label,
      shape: obj.shape,
      params: sanitizeParams(obj.shape, (obj.params ?? {}) as Record<string, number>),
      transform: {
        position: isVec3(t.position) ? t.position : [0, 0, 0],
        rotation: isVec3(t.rotation) ? t.rotation : [0, 0, 0],
        scale: isVec3(t.scale) && t.scale.every((s) => s !== 0) ? t.scale : [1, 1, 1],
      },
      color: typeof obj.color === 'string' ? obj.color : PALETTE[0],
      visible: obj.visible !== false,
      locked: obj.locked === true,
    });
  }
  const guided = migrateGuided((raw as { guided?: unknown })?.guided);
  return { doc: { formatVersion: PROJECT_FORMAT_VERSION, objects, ...(guided.length ? { guided } : {}) }, warnings };
}

const num3 = (v: unknown): v is [number, number, number] => isVec3(v);
function migrateGuided(raw: unknown): GuidedInstance[] {
  const out: GuidedInstance[] = [];
  for (const g of Array.isArray(raw) ? raw : []) {
    const x = g as Partial<GuidedInstance>;
    if (typeof x?.id !== 'string' || typeof x.templateId !== 'string' || !x.values || typeof x.values !== 'object' || !Array.isArray(x.parts)) continue;
    const parts: GuidedPartState[] = [];
    for (const p of x.parts) {
      if (typeof p?.key === 'string' && typeof p.objectId === 'string' && typeof p.shape === 'string' && num3(p.position) && num3(p.rotation) && num3(p.scale)) {
        parts.push({ key: p.key, objectId: p.objectId, shape: p.shape, params: { ...(p.params ?? {}) }, position: p.position, rotation: p.rotation, scale: p.scale });
      }
    }
    const c = x.center;
    out.push({ id: x.id, templateId: x.templateId, values: { ...x.values }, center: Array.isArray(c) && c.length === 2 && c.every((n) => typeof n === 'number') ? [c[0], c[1]] : [0, 0], parts });
  }
  return out;
}

function cleanTransform(t: Partial<Transform> | undefined): Transform {
  const tt = (t ?? {}) as Partial<Transform>;
  return {
    position: isVec3(tt.position) ? tt.position : [0, 0, 0],
    rotation: isVec3(tt.rotation) ? tt.rotation : [0, 0, 0],
    scale: isVec3(tt.scale) && tt.scale.every((s) => s !== 0) ? tt.scale : [1, 1, 1],
  };
}

function migrateRecipe(r: unknown): MeshRecipe | null {
  const x = r as Record<string, unknown> | undefined;
  const n = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (x?.type === 'text' && typeof x.text === 'string' && n(x.size) && n(x.depth)) {
    return { type: 'text', text: x.text, size: x.size as number, depth: x.depth as number, spacing: n(x.spacing) ? (x.spacing as number) : 0,
      align: x.align === 'left' || x.align === 'right' ? x.align : 'center' };
  }
  if (x?.type === 'boolean' && (x.op === 'union' || x.op === 'subtract' || x.op === 'intersect') && x.operands) {
    const operands = migrateDoc(x.operands).doc.objects;
    return operands.length >= 2 ? { type: 'boolean', op: x.op, operands } : null;
  }
  if (x?.type === 'technical' && typeof x.element === 'string' && x.values && typeof x.values === 'object') {
    const values: Record<string, number> = {};
    for (const [k, v] of Object.entries(x.values as Record<string, unknown>)) if (n(v)) values[k] = v as number;
    return { type: 'technical', element: x.element, values };
  }
  if (x?.type === 'svg' && typeof x.svg === 'string' && n(x.width) && n(x.depth)) return { type: 'svg', svg: x.svg, width: x.width as number, depth: x.depth as number };
  return null;
}

function migrateMeshObject(o: Record<string, unknown>, table: Record<string, { positions?: unknown; indices?: unknown }> = {}): MeshObject | null {
  let raw = (o.mesh ?? {}) as { positions?: unknown; indices?: unknown; ref?: unknown };
  if (typeof raw.ref === 'string') raw = table[raw.ref] ?? {};
  const positions = decodeArray(raw.positions, Float32Array);
  const indices = decodeArray(raw.indices, Uint32Array);
  if (!positions || !indices || positions.length % 3 || indices.length % 3 || !indices.length) return null;
  const vCount = positions.length / 3;
  for (let i = 0; i < indices.length; i++) if (indices[i] >= vCount) return null;
  const src = (o.source ?? {}) as Partial<MeshObject['source']>;
  return {
    id: typeof o.id === 'string' ? o.id : uid(),
    kind: 'mesh',
    name: typeof o.name === 'string' ? o.name : 'Modèle importé',
    mesh: { positions, indices },
    meshKey: typeof o.meshKey === 'string' ? o.meshKey : uid(),
    source: {
      fileName: typeof src.fileName === 'string' ? src.fileName : 'inconnu.stl',
      triangles: indices.length / 3,
      watertight: !!src.watertight,
      importedAt: typeof src.importedAt === 'number' ? src.importedAt : Date.now(),
    },
    ...(migrateRecipe(o.recipe) ? { recipe: migrateRecipe(o.recipe)! } : {}),
    transform: cleanTransform(o.transform as Partial<Transform>),
    color: typeof o.color === 'string' ? o.color : PALETTE[7],
    visible: o.visible !== false,
    locked: o.locked === true,
  };
}

// ---------- Encodage des tableaux binaires pour les fichiers JSON ----------
type TypedCtor<T> = { new (b: ArrayBuffer): T; new (n: number): T; BYTES_PER_ELEMENT: number };

export function toBase64(arr: Float32Array | Uint32Array): string {
  const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode(...bytes.subarray(i, i + CH));
  return btoa(s);
}

function decodeArray<T extends Float32Array | Uint32Array>(v: unknown, Ctor: TypedCtor<T>): T | null {
  if (v instanceof Ctor) return v as T;
  if (typeof v === 'string') {
    try {
      const bin = atob(v);
      if (bin.length % Ctor.BYTES_PER_ELEMENT) return null;
      const buf = new ArrayBuffer(bin.length);
      const u8 = new Uint8Array(buf);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      return new Ctor(buf);
    } catch {
      return null;
    }
  }
  if (Array.isArray(v)) {
    const out = new Ctor(v.length);
    v.forEach((x, i) => { out[i] = Number(x); });
    return out;
  }
  return null;
}

/** Version sérialisable en JSON d'un document (maillages encodés en base64). */
export function docToJSON(doc: ProjectDoc): unknown {
  // Partage des maillages : plusieurs objets ayant la même meshKey (duplicatas) n'écrivent le maillage qu'une fois.
  const uses = new Map<string, number>();
  for (const o of doc.objects) if (isMesh(o)) uses.set(o.meshKey, (uses.get(o.meshKey) ?? 0) + 1);
  const shared: Record<string, { positions: string; indices: string }> = {};
  const objects = doc.objects.map((o) => {
    if (!isMesh(o)) return o;
    if (o.recipe?.type === 'boolean') {
      const r = { ...o.recipe, operands: docToJSON({ formatVersion: PROJECT_FORMAT_VERSION, objects: o.recipe.operands }) };
      const mesh = { positions: toBase64(o.mesh.positions), indices: toBase64(o.mesh.indices) };
      return { ...o, recipe: r, mesh };
    }
    if ((uses.get(o.meshKey) ?? 0) > 1) {
      shared[o.meshKey] ??= { positions: toBase64(o.mesh.positions), indices: toBase64(o.mesh.indices) };
      return { ...o, mesh: { ref: o.meshKey } };
    }
    return { ...o, mesh: { positions: toBase64(o.mesh.positions), indices: toBase64(o.mesh.indices) } };
  });
  return { ...doc, objects, ...(Object.keys(shared).length ? { meshes: shared } : {}) };
}

/** Fichier de projet portable (.formalab.json) pour l'export/import manuel. */
export interface ProjectFile {
  app: 'FormaLab 3D';
  type: 'project';
  formatVersion: number;
  exportedAt: string;
  project: Omit<ProjectRecord, 'thumbnail'> & { thumbnail?: string | null };
}

export function toProjectFile(rec: ProjectRecord): ProjectFile {
  return {
    app: 'FormaLab 3D', type: 'project', formatVersion: PROJECT_FORMAT_VERSION,
    exportedAt: new Date().toISOString(), project: { ...rec, doc: docToJSON(rec.doc) as ProjectDoc },
  };
}

export function fromProjectFile(json: unknown): { record: ProjectRecord; warnings: string[] } {
  const f = json as Partial<ProjectFile>;
  if (f?.app !== 'FormaLab 3D' || f.type !== 'project' || !f.project) {
    throw new Error('Ce fichier n’est pas un projet FormaLab 3D.');
  }
  const { doc, warnings } = migrateDoc(f.project.doc);
  const now = Date.now();
  const p = f.project;
  return {
    record: {
      id: uid(), // nouvel identifiant : un import ne remplace jamais un projet existant
      name: typeof p.name === 'string' ? p.name : 'Projet importé',
      createdAt: typeof p.createdAt === 'number' ? p.createdAt : now,
      updatedAt: now,
      favorite: !!p.favorite,
      folder: typeof p.folder === 'string' ? p.folder : '',
      deletedAt: null,
      thumbnail: typeof p.thumbnail === 'string' ? p.thumbnail : null,
      objectCount: doc.objects.length,
      doc,
    },
    warnings,
  };
}
