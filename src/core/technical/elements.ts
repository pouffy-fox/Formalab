/**
 * Éléments techniques (phase 5) : rondelle / entretoise, écrou hexagonal, plaque de fixation, test de tolérance.
 * Ce sont de VRAIS solides d'une seule pièce, avec trous (extrusion de profils), et non des assemblages de coques.
 * Le « jeu » (tolérance) s'ajoute au diamètre des trous : la valeur par défaut vient du profil d'imprimante.
 * Aucun filetage n'est généré (un filetage imprimé à 0,4 mm est peu fiable) : les trous sont lisses.
 */
import type { Mesh } from '../geometry/mesh';
import type { Vec2 } from '../geometry/triangulate';
import type { Shape2D } from '../profile/extrude';
import { centerXY, extrudeShapes } from '../profile/extrude';

export interface ElementQuestion {
  key: string; label: string; unit: string; default: number; min: number; max: number; step: number; integer?: boolean; help: string;
}
export interface TechnicalElement {
  id: string;
  title: string;
  summary: string;
  tips: string[];
  questions: ElementQuestion[];
  build: (v: Record<string, number>) => Mesh;
}

const circle = (cx: number, cy: number, r: number, n = 64, reverse = false): Vec2[] => {
  const p = Array.from({ length: n }, (_, i) => [cx + r * Math.cos((i / n) * 2 * Math.PI), cy + r * Math.sin((i / n) * 2 * Math.PI)] as Vec2);
  return reverse ? p.reverse() : p;
};
const qn = (key: string, label: string, def: number, min: number, max: number, help: string, extra: Partial<ElementQuestion> = {}): ElementQuestion =>
  ({ key, label, unit: 'mm', default: def, min, max, step: 0.5, help, ...extra });
const JEU = qn('clearance', 'Jeu (tolérance) sur les trous', 0.2, 0, 1, 'Ajouté au diamètre du trou pour qu’une vis ou une tige y passe malgré les imprécisions d’impression. 0,2 mm convient souvent ; fais un « test de tolérance » pour ton imprimante.', { step: 0.05 });

export const TECHNICAL_ELEMENTS: TechnicalElement[] = [
  {
    id: 'rondelle', title: 'Rondelle / entretoise',
    summary: 'Un anneau plat (rondelle) ou haut (entretoise), d’une seule pièce.',
    tips: ['Imprime à plat : aucun support.', 'Paroi d’au moins 1,2 mm (3 passages de buse de 0,4 mm).'],
    questions: [
      qn('outer', 'Diamètre extérieur', 12, 4, 100, 'Largeur totale de la pièce.'),
      qn('hole', 'Diamètre de la vis ou de la tige', 5, 1, 90, 'Diamètre de la tige qui passera dans le trou (le jeu est ajouté).'),
      qn('height', 'Hauteur', 2, 0.4, 100, 'Fine pour une rondelle, plus haute pour une entretoise.'),
      JEU,
    ],
    build: (v) => {
      const hole = v.hole + v.clearance;
      if (hole + 2.4 > v.outer) throw new Error(`Le trou (${hole.toFixed(2)} mm avec le jeu) est trop grand pour un diamètre extérieur de ${v.outer} mm : garde au moins 1,2 mm de paroi de chaque côté.`);
      return centerXY(extrudeShapes([{ outer: circle(0, 0, v.outer / 2), holes: [circle(0, 0, hole / 2, 48)] }], v.height));
    },
  },
  {
    id: 'ecrou', title: 'Écrou hexagonal (sans filetage)',
    summary: 'Un hexagone percé d’un trou lisse, pour y insérer ou y coller un écrou métallique, ou tarauder la pièce.',
    tips: ['Aucun filetage n’est généré : un filetage imprimé est peu fiable. Utilise le trou pour une vis qui taraude le plastique ou pour loger un vrai écrou.', 'Imprime à plat, sans support.'],
    questions: [
      qn('flats', 'Largeur sur plats (clé)', 8, 4, 60, 'Distance entre deux côtés parallèles. M3 : 5,5 mm ; M4 : 7 mm ; M5 : 8 mm.'),
      qn('hole', 'Diamètre du trou', 3, 1, 50, 'Diamètre nominal de la vis (le jeu est ajouté).'),
      qn('height', 'Épaisseur', 3, 1, 60, 'Hauteur de l’écrou.'),
      JEU,
    ],
    build: (v) => {
      const R = v.flats / Math.sqrt(3);
      const hole = v.hole + v.clearance;
      if (hole + 2.4 > v.flats) throw new Error('Le trou est trop grand pour cette largeur : garde au moins 1,2 mm de paroi.');
      const hex = Array.from({ length: 6 }, (_, i) => [R * Math.cos((i / 6) * 2 * Math.PI), R * Math.sin((i / 6) * 2 * Math.PI)] as Vec2);
      return centerXY(extrudeShapes([{ outer: hex, holes: [circle(0, 0, hole / 2, 48)] }], v.height));
    },
  },
  {
    id: 'plaque-trous', title: 'Plaque de fixation à trous',
    summary: 'Une plaque rectangulaire avec une grille de trous de vis, d’une seule pièce.',
    tips: ['Imprime à plat, sans support.', 'Garde une marge d’au moins 1,5 fois le diamètre du trou entre le bord et le trou.'],
    questions: [
      qn('length', 'Longueur', 60, 10, 200, 'Dimension selon X.'),
      qn('width', 'Largeur', 30, 10, 200, 'Dimension selon Y.'),
      qn('thickness', 'Épaisseur', 3, 1, 20, 'Épaisseur de la plaque.'),
      qn('hole', 'Diamètre des vis', 4, 1.5, 20, 'Diamètre nominal de la vis (le jeu est ajouté).'),
      qn('cols', 'Trous en longueur', 2, 1, 10, 'Nombre de trous selon X.', { step: 1, integer: true, unit: '' }),
      qn('rows', 'Trous en largeur', 2, 1, 10, 'Nombre de trous selon Y.', { step: 1, integer: true, unit: '' }),
      qn('margin', 'Marge au bord', 8, 3, 60, 'Distance entre le centre des trous extérieurs et le bord.'),
      JEU,
    ],
    build: (v) => {
      const hole = v.hole + v.clearance;
      const r = hole / 2;
      const xs = v.cols === 1 ? [0] : Array.from({ length: v.cols }, (_, i) => -v.length / 2 + v.margin + (i * (v.length - 2 * v.margin)) / (v.cols - 1));
      const ys = v.rows === 1 ? [0] : Array.from({ length: v.rows }, (_, i) => -v.width / 2 + v.margin + (i * (v.width - 2 * v.margin)) / (v.rows - 1));
      if (v.margin * 2 >= v.length || v.margin * 2 >= v.width) throw new Error('La marge est trop grande pour les dimensions de la plaque.');
      if (r + 1.2 > v.margin) throw new Error('Les trous sont trop près du bord : augmente la marge ou réduis le diamètre.');
      const stepX = v.cols > 1 ? (v.length - 2 * v.margin) / (v.cols - 1) : Infinity;
      const stepY = v.rows > 1 ? (v.width - 2 * v.margin) / (v.rows - 1) : Infinity;
      if (Math.min(stepX, stepY) < hole + 1.2) throw new Error('Les trous sont trop proches entre eux : réduis leur nombre ou leur diamètre.');
      const holes = xs.flatMap((x) => ys.map((y) => circle(x, y, r, 40)));
      const outer: Vec2[] = [[-v.length / 2, -v.width / 2], [v.length / 2, -v.width / 2], [v.length / 2, v.width / 2], [-v.length / 2, v.width / 2]];
      return centerXY(extrudeShapes([{ outer, holes }], v.thickness));
    },
  },
  {
    id: 'test-tolerance', title: 'Test de tolérance (calibration)',
    summary: 'Une plaque avec 6 trous de diamètres croissants : essaie ta vis ou ta tige pour trouver le jeu idéal de ton imprimante.',
    tips: ['Imprime avec les mêmes réglages que tes vraies pièces.', 'Le trou où ta tige entre sans forcer, mais sans trop de jeu, donne la valeur de jeu à utiliser (réglable dans le profil d’imprimante).', 'Le résultat dépend de ta machine et de ton matériau : il n’est pas garanti.'],
    questions: [
      qn('hole', 'Diamètre de la tige à tester', 5, 2, 20, 'Diamètre mesuré de ta vis ou tige.'),
      qn('step', 'Pas entre deux trous', 0.1, 0.05, 0.5, 'Le jeu augmente de ce pas à chaque trou (0 pour le premier).', { step: 0.05 }),
      qn('thickness', 'Épaisseur', 3, 1.5, 10, 'Épaisseur de la plaque.'),
    ],
    build: (v) => {
      const n = 6;
      const maxD = v.hole + v.step * (n - 1);
      const pitch = maxD + 4;
      const holes = Array.from({ length: n }, (_, i) => circle(-((n - 1) * pitch) / 2 + i * pitch, 0, (v.hole + v.step * i) / 2, 48));
      const L = n * pitch + 2, W = maxD + 8;
      const outer: Vec2[] = [[-L / 2, -W / 2], [L / 2, -W / 2], [L / 2, W / 2], [-L / 2, W / 2]];
      return centerXY(extrudeShapes([{ outer, holes }], v.thickness));
    },
  },
];

export const ELEMENT_MAP: Record<string, TechnicalElement> = Object.fromEntries(TECHNICAL_ELEMENTS.map((e) => [e.id, e]));

export function defaultElementValues(e: TechnicalElement, clearance?: number): Record<string, number> {
  return Object.fromEntries(e.questions.map((x) => [x.key, x.key === 'clearance' && clearance !== undefined ? Math.min(x.max, Math.max(x.min, clearance)) : x.default]));
}
export function sanitizeElementValues(e: TechnicalElement, raw: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of e.questions) {
    let n = Number(raw[x.key]);
    if (!Number.isFinite(n)) n = x.default;
    n = Math.min(x.max, Math.max(x.min, n));
    out[x.key] = x.integer ? Math.round(n) : Math.round(n * 1000) / 1000;
  }
  return out;
}
export function buildElement(id: string, raw: Record<string, unknown>): Mesh {
  const e = ELEMENT_MAP[id];
  if (!e) throw new Error('Élément technique inconnu.');
  return e.build(sanitizeElementValues(e, raw));
}
export type { Shape2D };
