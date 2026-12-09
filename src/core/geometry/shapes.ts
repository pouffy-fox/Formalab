import type { Mesh } from './mesh';
import type { Vec2 } from './triangulate';
import {
  arc, box, centerMesh, extrudePolygon, lathe, regularPolygon, roundedRect, applyMatrix,
} from './generators';
import { rotationX } from '../math/mat4';

export type Level = 'debutant' | 'intermediaire' | 'avance';

export interface ParamDef {
  key: string;
  label: string;
  unit: 'mm' | '°' | '' | 'segments';
  min: number;
  max: number;
  step: number;
  default: number;
  integer?: boolean;
  /** Niveau minimal pour lequel le paramètre est affiché (les valeurs restent toujours conservées). */
  level?: Level;
  help?: string;
}

export type ShapeType =
  | 'cube' | 'box' | 'roundedBox' | 'sphere' | 'hemisphere' | 'cylinder' | 'cone'
  | 'pyramid' | 'prism' | 'torus' | 'tube' | 'ring' | 'capsule' | 'polygon'
  | 'star' | 'heart' | 'arrow';

export interface ShapeDef {
  type: ShapeType;
  label: string;
  category: 'base' | 'arrondies' | 'decoratives';
  description: string;
  /** Niveau minimal pour voir la forme dans la bibliothèque. */
  level: Level;
  params: ParamDef[];
  /** Construit le maillage (centré sur l'origine). Les paramètres sont déjà validés. */
  build: (p: Record<string, number>) => Mesh;
}

const SEG: ParamDef = {
  key: 'segments', label: 'Résolution', unit: 'segments', min: 8, max: 256, step: 1, default: 64,
  integer: true, level: 'intermediaire',
  help: 'Nombre de facettes autour de la forme. Plus il est élevé, plus la courbe est lisse (et le fichier lourd).',
};

const mm = (key: string, label: string, def: number, min = 0.1, max = 1000, help?: string): ParamDef => ({
  key, label, unit: 'mm', min, max, step: 0.1, default: def, help,
});

function heartOutline(w: number, h: number, n: number): Vec2[] {
  const raw: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    raw.push([x, y]);
  }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of raw) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  return raw.map(([x, y]) => [((x - minX) / (maxX - minX) - 0.5) * w, ((y - minY) / (maxY - minY) - 0.5) * h]);
}

/**
 * Cylindre creux. Le rayon intérieur est borné à 95 % du rayon extérieur ;
 * s'il devient quasi nul, on produit un cylindre plein (paroi pleine).
 */
function hollowCylinder(ro: number, riWanted: number, h: number, segments: number): Mesh {
  const ri = Math.min(riWanted, ro * 0.95);
  if (ri < 0.01) return centerMesh(lathe([[0, 0], [ro, 0], [ro, h], [0, h]], segments, false));
  return centerMesh(lathe([[ri, 0], [ro, 0], [ro, h], [ri, h]], segments, true));
}

export const SHAPES: ShapeDef[] = [
  {
    type: 'cube', label: 'Cube', category: 'base', level: 'debutant',
    description: 'Un cube : toutes ses arêtes ont la même longueur.',
    params: [mm('size', 'Côté', 20)],
    build: (p) => box(p.size, p.size, p.size),
  },
  {
    type: 'box', label: 'Pavé droit', category: 'base', level: 'debutant',
    description: 'Une boîte rectangulaire pleine. Idéal pour les plaques, socles et supports.',
    params: [mm('length', 'Longueur (X)', 40), mm('width', 'Largeur (Y)', 20), mm('height', 'Hauteur (Z)', 10)],
    build: (p) => box(p.length, p.width, p.height),
  },
  {
    type: 'cylinder', label: 'Cylindre', category: 'base', level: 'debutant',
    description: 'Un cylindre plein. Sert souvent à percer des trous (avec Soustraire, en phase 2).',
    params: [mm('diameter', 'Diamètre', 20), mm('height', 'Hauteur', 20), SEG],
    build: (p) => centerMesh(lathe([[0, 0], [p.diameter / 2, 0], [p.diameter / 2, p.height], [0, p.height]], p.segments, false)),
  },
  {
    type: 'sphere', label: 'Sphère', category: 'base', level: 'debutant',
    description: 'Une boule parfaite. Attention : une sphère touche le plateau en un seul point.',
    params: [mm('diameter', 'Diamètre', 20), SEG],
    build: (p) => {
      const r = p.diameter / 2;
      const rings = Math.max(4, Math.round(p.segments / 2));
      return lathe(arc(0, 0, r, -Math.PI / 2, Math.PI / 2, rings).map(([a, b], i, all) =>
        i === 0 || i === all.length - 1 ? [0, b] as Vec2 : [a, b] as Vec2), p.segments, false);
    },
  },
  {
    type: 'hemisphere', label: 'Demi-sphère', category: 'arrondies', level: 'debutant',
    description: 'La moitié d’une sphère, posée sur sa face plate — facile à imprimer.',
    params: [mm('diameter', 'Diamètre', 30), SEG],
    build: (p) => {
      const r = p.diameter / 2;
      const rings = Math.max(3, Math.round(p.segments / 4));
      const top = arc(0, 0, r, 0, Math.PI / 2, rings);
      top[top.length - 1] = [0, r];
      return centerMesh(lathe([[0, 0], ...top], p.segments, false));
    },
  },
  {
    type: 'cone', label: 'Cône', category: 'base', level: 'debutant',
    description: 'Un cône. Avec un diamètre du haut non nul, on obtient un cône tronqué.',
    params: [mm('diameterBottom', 'Diamètre en bas', 20), mm('diameterTop', 'Diamètre en haut', 0, 0), mm('height', 'Hauteur', 25), SEG],
    build: (p) => {
      const prof: Vec2[] = [[0, 0], [p.diameterBottom / 2, 0]];
      if (p.diameterTop > 1e-6) prof.push([p.diameterTop / 2, p.height]);
      prof.push([0, p.height]);
      return centerMesh(lathe(prof, p.segments, false));
    },
  },
  {
    type: 'pyramid', label: 'Pyramide', category: 'base', level: 'debutant',
    description: 'Une base polygonale qui se rejoint en une pointe.',
    params: [
      mm('base', 'Largeur de la base', 30), mm('height', 'Hauteur', 25),
      { key: 'sides', label: 'Nombre de côtés', unit: '', min: 3, max: 12, step: 1, default: 4, integer: true },
    ],
    build: (p) => {
      // Le paramètre « base » est le diamètre du cercle circonscrit (côté exact pour 4 côtés : base/√2·√2).
      const n = p.sides;
      const r = n === 4 ? p.base / Math.SQRT2 : p.base / 2;
      const poly = regularPolygon(n, r, n === 4 ? Math.PI / 4 : Math.PI / 2);
      const pos: number[] = [];
      for (const [x, y] of poly) pos.push(x, y, 0);
      pos.push(0, 0, p.height);
      const apex = n;
      const idx: number[] = [];
      for (let i = 1; i < n - 1; i++) idx.push(0, i + 1, i); // base vers le bas
      for (let i = 0; i < n; i++) idx.push(i, (i + 1) % n, apex);
      return centerMesh({ positions: new Float32Array(pos), indices: new Uint32Array(idx) });
    },
  },
  {
    type: 'prism', label: 'Prisme', category: 'base', level: 'debutant',
    description: 'Un prisme triangulaire (forme de toit). Pratique pour les renforts.',
    params: [mm('base', 'Largeur (X)', 30), mm('height', 'Hauteur (Z)', 20), mm('length', 'Profondeur (Y)', 40)],
    build: (p) => {
      const tri: Vec2[] = [[-p.base / 2, 0], [p.base / 2, 0], [0, p.height]];
      return centerMesh(applyMatrix(extrudePolygon(tri, p.length), rotationX(Math.PI / 2)));
    },
  },
  {
    type: 'torus', label: 'Tore', category: 'arrondies', level: 'intermediaire',
    description: 'Une forme de bouée. Le diamètre extérieur doit être supérieur à deux fois l’épaisseur.',
    params: [mm('diameter', 'Diamètre extérieur', 40), mm('thickness', 'Épaisseur du boudin', 8), SEG,
      { ...SEG, key: 'tubeSegments', label: 'Résolution du boudin', default: 24, min: 6 }],
    build: (p) => {
      const a = Math.min(p.thickness / 2, p.diameter / 4 - 0.01);
      const R = p.diameter / 2 - a;
      const n = Math.max(6, Math.floor(p.tubeSegments));
      const circle: Vec2[] = [];
      for (let i = 0; i < n; i++) {
        const t = (i / n) * Math.PI * 2;
        circle.push([R + a * Math.cos(t), a * Math.sin(t)]);
      }
      return centerMesh(lathe(circle, p.segments, true));
    },
  },
  {
    type: 'tube', label: 'Tube', category: 'base', level: 'debutant',
    description: 'Un cylindre creux. L’épaisseur de paroi doit rester suffisante pour l’impression (≥ 1,2 mm conseillé).',
    params: [mm('diameter', 'Diamètre extérieur', 20), mm('wall', 'Épaisseur de paroi', 2), mm('height', 'Hauteur', 30), SEG],
    build: (p) => {
      return hollowCylinder(p.diameter / 2, p.diameter / 2 - p.wall, p.height, p.segments);
    },
  },
  {
    type: 'ring', label: 'Anneau', category: 'arrondies', level: 'debutant',
    description: 'Une rondelle plate percée en son centre.',
    params: [mm('diameter', 'Diamètre extérieur', 30), mm('hole', 'Diamètre du trou', 15), mm('height', 'Épaisseur', 3), SEG],
    build: (p) => {
      return hollowCylinder(p.diameter / 2, p.hole / 2, p.height, p.segments);
    },
  },
  {
    type: 'capsule', label: 'Capsule', category: 'arrondies', level: 'intermediaire',
    description: 'Un cylindre terminé par deux demi-sphères.',
    params: [mm('diameter', 'Diamètre', 15), mm('height', 'Hauteur totale', 40), SEG],
    build: (p) => {
      const r = p.diameter / 2;
      const h = Math.max(p.height, p.diameter + 0.01);
      const rings = Math.max(3, Math.round(p.segments / 4));
      const bottom = arc(0, r, r, -Math.PI / 2, 0, rings);
      const top = arc(0, h - r, r, 0, Math.PI / 2, rings);
      bottom[0] = [0, 0];
      top[top.length - 1] = [0, h];
      return centerMesh(lathe([...bottom, ...top], p.segments, false));
    },
  },
  {
    type: 'roundedBox', label: 'Pavé arrondi', category: 'arrondies', level: 'debutant',
    description: 'Un pavé dont les arêtes verticales sont arrondies (angles adoucis vus de dessus).',
    params: [mm('length', 'Longueur (X)', 40), mm('width', 'Largeur (Y)', 25), mm('height', 'Hauteur (Z)', 10),
      mm('radius', 'Rayon des angles', 4, 0),
      { key: 'cornerSegments', label: 'Résolution des angles', unit: 'segments', min: 1, max: 32, step: 1, default: 8, integer: true, level: 'intermediaire' }],
    build: (p) => centerMesh(extrudePolygon(roundedRect(p.length, p.width, p.radius, p.cornerSegments), p.height)),
  },
  {
    type: 'polygon', label: 'Polygone', category: 'base', level: 'intermediaire',
    description: 'Un prisme à base polygonale régulière (hexagone par défaut).',
    params: [
      mm('diameter', 'Diamètre (pointe à pointe)', 30), mm('height', 'Hauteur', 10),
      { key: 'sides', label: 'Nombre de côtés', unit: '', min: 3, max: 64, step: 1, default: 6, integer: true },
    ],
    build: (p) => centerMesh(extrudePolygon(regularPolygon(p.sides, p.diameter / 2), p.height)),
  },
  {
    type: 'star', label: 'Étoile', category: 'decoratives', level: 'debutant',
    description: 'Une étoile extrudée. Le diamètre intérieur règle la finesse des branches.',
    params: [
      mm('diameter', 'Diamètre extérieur', 40), mm('innerDiameter', 'Diamètre intérieur', 18), mm('height', 'Épaisseur', 5),
      { key: 'points', label: 'Nombre de branches', unit: '', min: 3, max: 24, step: 1, default: 5, integer: true },
    ],
    build: (p) => {
      const outline: Vec2[] = [];
      const ro = p.diameter / 2, ri = Math.min(Math.max(p.innerDiameter / 2, ro * 0.05), ro * 0.95);
      for (let i = 0; i < p.points * 2; i++) {
        const a = Math.PI / 2 + (i / (p.points * 2)) * Math.PI * 2;
        const r = i % 2 === 0 ? ro : ri;
        outline.push([r * Math.cos(a), r * Math.sin(a)]);
      }
      return centerMesh(extrudePolygon(outline, p.height));
    },
  },
  {
    type: 'heart', label: 'Cœur', category: 'decoratives', level: 'debutant',
    description: 'Un cœur extrudé, parfait pour un porte-clés ou une décoration.',
    params: [mm('width', 'Largeur', 40), mm('length', 'Hauteur (Y)', 36), mm('height', 'Épaisseur', 5),
      { ...SEG, default: 96, min: 24 }],
    build: (p) => centerMesh(extrudePolygon(heartOutline(p.width, p.length, p.segments), p.height)),
  },
  {
    type: 'arrow', label: 'Flèche', category: 'decoratives', level: 'debutant',
    description: 'Une flèche plate pointant vers +X.',
    params: [mm('length', 'Longueur', 50), mm('shaftWidth', 'Largeur du corps', 10), mm('headWidth', 'Largeur de la pointe', 24),
      mm('headLength', 'Longueur de la pointe', 18), mm('height', 'Épaisseur', 5)],
    build: (p) => {
      const L = p.length, hl = Math.min(p.headLength, L - 0.1);
      const sw = p.shaftWidth / 2, hw = Math.max(p.headWidth / 2, sw + 0.05);
      const x0 = -L / 2, xh = L / 2 - hl, x1 = L / 2;
      return centerMesh(extrudePolygon(
        [[x0, -sw], [xh, -sw], [xh, -hw], [x1, 0], [xh, hw], [xh, sw], [x0, sw]], p.height));
    },
  },
];

export const SHAPE_MAP: Record<ShapeType, ShapeDef> = Object.fromEntries(SHAPES.map((s) => [s.type, s])) as Record<ShapeType, ShapeDef>;

export function defaultParams(type: ShapeType): Record<string, number> {
  return Object.fromEntries(SHAPE_MAP[type].params.map((p) => [p.key, p.default]));
}

/** Borne et arrondit les paramètres ; complète ceux qui manquent (projets anciens). */
export function sanitizeParams(type: ShapeType, params: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of SHAPE_MAP[type].params) {
    let v = Number(params[d.key]);
    if (!Number.isFinite(v)) v = d.default;
    v = Math.min(d.max, Math.max(d.min, v));
    if (d.integer) v = Math.round(v);
    out[d.key] = v;
  }
  return out;
}

const cache = new Map<string, Mesh>();
const CACHE_LIMIT = 200;

/** Construit (avec cache) le maillage d'une forme paramétrée. */
export function buildShape(type: ShapeType, params: Record<string, number>): Mesh {
  const p = sanitizeParams(type, params);
  const key = type + JSON.stringify(p);
  const hit = cache.get(key);
  if (hit) return hit;
  const mesh = SHAPE_MAP[type].build(p);
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  cache.set(key, mesh);
  return mesh;
}

export const LEVEL_ORDER: Record<Level, number> = { debutant: 0, intermediaire: 1, avance: 2 };
export const levelAllows = (current: Level, required: Level = 'debutant') =>
  LEVEL_ORDER[current] >= LEVEL_ORDER[required];
