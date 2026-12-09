/**
 * Assistants de création guidée (phase 3) : quelques questions → un assemblage de VRAIES formes de base,
 * entièrement modifiables ensuite dans l'éditeur. Données et calculs purs (testés sans navigateur).
 * Sans opérations booléennes, les creux sont obtenus par assemblage (tubes, parois) : les pièces se touchent
 * ou se chevauchent légèrement. Ce sont des coques SÉPARÉES, non fusionnées ni validées : seule l'Union
 * (non validée tant que Manifold n'est pas testé) les fusionnerait réellement.
 */
import type { Vec3 } from '../math/vec3';
import type { ShapeType } from '../geometry/shapes';

export interface GuidedQuestion {
  key: string;
  label: string;
  unit: string;
  default: number;
  min: number;
  max: number;
  step: number;
  integer?: boolean;
  help: string;
}

export interface GuidedPart {
  name: string;
  shape: ShapeType;
  params: Record<string, number>;
  /** Centre de la pièce dans le repère de l'assemblage (mm). */
  position: Vec3;
  rotation?: Vec3;
}

export interface GuidedTemplate {
  id: string;
  title: string;
  summary: string;
  /** Conseils d'impression affichés avant la création. */
  printTips: string[];
  questions: GuidedQuestion[];
  build: (v: Record<string, number>) => GuidedPart[];
}

const q = (key: string, label: string, def: number, min: number, max: number, help: string, extra: Partial<GuidedQuestion> = {}): GuidedQuestion =>
  ({ key, label, unit: 'mm', default: def, min, max, step: 1, help, ...extra });

const rad = (d: number) => (d * Math.PI) / 180;
const SEG = 64;

export const GUIDED_TEMPLATES: GuidedTemplate[] = [
  {
    id: 'porte-cles', title: 'Porte-clés',
    summary: 'Une plaquette arrondie avec un anneau pour passer la clé. Tu pourras ensuite la personnaliser (forme, couleur, ajouts).',
    printTips: ['Imprime à plat, face large sur le plateau : aucun support nécessaire.', 'Épaisseur de 3 à 4 mm : solide et rapide à imprimer.'],
    questions: [
      q('length', 'Longueur de la plaquette', 50, 25, 120, 'Dimension selon X.'),
      q('width', 'Largeur de la plaquette', 25, 15, 60, 'Dimension selon Y.'),
      q('thickness', 'Épaisseur', 4, 2, 10, 'Hauteur de la pièce. 3 à 4 mm est un bon choix.', { step: 0.5 }),
      q('radius', 'Rayon des angles', 5, 0, 20, 'Arrondi des coins (0 = angles droits).', { step: 0.5 }),
      q('ringDiameter', 'Diamètre extérieur de l’anneau', 12, 8, 24, 'Taille de l’oreille qui reçoit l’anneau métallique.'),
      q('ringHole', 'Diamètre du trou de l’anneau', 5, 3, 16, 'Doit laisser passer l’anneau porte-clés (4 à 6 mm). Une paroi d’au moins 1,5 mm reste autour.', { step: 0.5 }),
    ],
    build: (v): GuidedPart[] => {
      const L = v.length, W = v.width, t = v.thickness;
      const D = v.ringDiameter, hole = Math.min(v.ringHole, D - 3);
      const radius = Math.min(v.radius, Math.min(L, W) / 2 - 0.5);
      // Le trou de l'anneau doit rester entièrement HORS de la plaquette (pas de soustraction disponible) ;
      // la couronne de l'anneau chevauche donc le bord gauche de la plaquette.
      const cx = -L / 2 - hole / 2 - 0.5;
      return [
        { name: 'Plaquette', shape: 'roundedBox', params: { length: L, width: W, height: t, radius }, position: [0, 0, t / 2] },
        { name: 'Anneau', shape: 'ring', params: { diameter: D, hole, height: t, segments: SEG }, position: [cx, 0, t / 2] },
      ];
    },
  },
  {
    id: 'boite', title: 'Boîte avec couvercle',
    summary: 'Un fond et quatre parois, avec un couvercle à ergot (optionnel) posé à côté.',
    printTips: ['Imprime la boîte ouverte vers le haut : aucun support.', 'Le couvercle s’imprime face plate sur le plateau (l’ergot vers le haut) ; retourne-le pour fermer.', 'Parois d’au moins 1,2 mm (3 passages de buse de 0,4 mm).'],
    questions: [
      q('length', 'Longueur extérieure', 60, 25, 200, 'Dimension selon X.'),
      q('width', 'Largeur extérieure', 40, 25, 200, 'Dimension selon Y.'),
      q('height', 'Hauteur de la boîte', 30, 10, 150, 'Hauteur du fond au bord supérieur.'),
      q('wall', 'Épaisseur des parois', 2, 1.2, 6, 'Au moins 1,2 mm pour une boîte solide.', { step: 0.2 }),
      q('lid', 'Couvercle (1 = oui, 0 = non)', 1, 0, 1, 'Ajoute un couvercle avec un ergot qui rentre dans la boîte.', { unit: '', integer: true }),
    ],
    build: (v): GuidedPart[] => {
      const L = v.length, W = v.width, H = v.height, w = v.wall;
      const wallH = H - w;
      const parts: GuidedPart[] = [
        { name: 'Fond', shape: 'box', params: { length: L, width: W, height: w }, position: [0, 0, w / 2] },
        { name: 'Paroi avant', shape: 'box', params: { length: L, width: w, height: wallH }, position: [0, -(W / 2 - w / 2), w + wallH / 2] },
        { name: 'Paroi arrière', shape: 'box', params: { length: L, width: w, height: wallH }, position: [0, W / 2 - w / 2, w + wallH / 2] },
        { name: 'Paroi gauche', shape: 'box', params: { length: w, width: W - 2 * w, height: wallH }, position: [-(L / 2 - w / 2), 0, w + wallH / 2] },
        { name: 'Paroi droite', shape: 'box', params: { length: w, width: W - 2 * w, height: wallH }, position: [L / 2 - w / 2, 0, w + wallH / 2] },
      ];
      if (v.lid >= 1) {
        const gap = 0.4; // jeu de chaque côté pour que l'ergot rentre
        const y = -(W / 2 + 12 + W / 2);
        parts.push(
          { name: 'Couvercle', shape: 'box', params: { length: L, width: W, height: w }, position: [0, y, w / 2] },
          { name: 'Ergot du couvercle', shape: 'box', params: { length: L - 2 * w - 2 * gap, width: W - 2 * w - 2 * gap, height: w }, position: [0, y, w + w / 2] },
        );
      }
      return parts;
    },
  },
  {
    id: 'support-telephone', title: 'Support de téléphone',
    summary: 'Un socle, un dossier incliné et un rebord avant qui retient le téléphone.',
    printTips: ['Imprime le socle à plat : le dossier incliné est assez raide pour se passer de supports jusqu’à environ 45° d’inclinaison par rapport à la verticale.', 'Remplissage de 20 % et 3 parois pour un support rigide.'],
    questions: [
      q('width', 'Largeur', 70, 40, 140, 'Dimension selon X (un peu moins que la largeur du téléphone).'),
      q('depth', 'Profondeur du socle', 70, 40, 140, 'Dimension selon Y.'),
      q('angle', 'Inclinaison du dossier', 65, 45, 85, 'Angle par rapport au plateau, en degrés (90° = vertical).', { unit: '°' }),
      q('backHeight', 'Hauteur du dossier', 80, 40, 150, 'Longueur du dossier incliné.'),
      q('thickness', 'Épaisseur', 4, 3, 8, 'Épaisseur du socle, du dossier et du rebord.', { step: 0.5 }),
      q('lip', 'Hauteur du rebord avant', 12, 6, 30, 'Retient le bas du téléphone.'),
    ],
    build: (v): GuidedPart[] => {
      const W = v.width, D = v.depth, t = v.thickness, H = v.backHeight;
      const theta = rad(90 - v.angle); // écart avec la verticale
      const s = Math.sin(theta), c = Math.cos(theta);
      // Dossier : pied posé près du bord arrière, penché vers l'arrière (+Y). Un recouvrement de 0,5 mm avec le socle assure la soudure.
      const y0 = D / 2 - t - 4;
      const bz = t - 0.5 + (t / 2) * s;
      return [
        { name: 'Socle', shape: 'box', params: { length: W, width: D, height: t }, position: [0, 0, t / 2] },
        { name: 'Dossier', shape: 'box', params: { length: W, width: t, height: H }, position: [0, y0 + (H / 2) * s, bz + (H / 2) * c], rotation: [-(90 - v.angle), 0, 0] },
        { name: 'Rebord avant', shape: 'box', params: { length: W, width: t, height: v.lip + 0.5 }, position: [0, -(D / 2 - t / 2), t - 0.5 + (v.lip + 0.5) / 2] },
      ];
    },
  },
  {
    id: 'pot', title: 'Pot de fleurs',
    summary: 'Un pot cylindrique avec un fond plein et des parois régulières.',
    printTips: ['Imprime ouvert vers le haut : aucun support.', 'Un fond de 3 à 4 mm évite les fuites ; pour le drainage, perce le fond plus tard (avec la soustraction).'],
    questions: [
      q('diameter', 'Diamètre extérieur', 60, 30, 150, 'Diamètre du pot.'),
      q('height', 'Hauteur', 60, 25, 200, 'Hauteur totale.'),
      q('wall', 'Épaisseur de paroi', 2.4, 1.2, 8, 'Au moins 1,2 mm.', { step: 0.2 }),
      q('base', 'Épaisseur du fond', 4, 2, 10, 'Fond plein.', { step: 0.5 }),
    ],
    build: (v): GuidedPart[] => {
      const { diameter: d, height: h, base: b } = v;
      const wall = Math.min(v.wall, d / 2 - 2);
      const tubeH = h - b + 0.5; // 0,5 mm de recouvrement avec le fond
      return [
        { name: 'Fond', shape: 'cylinder', params: { diameter: d, height: b, segments: SEG }, position: [0, 0, b / 2] },
        { name: 'Parois', shape: 'tube', params: { diameter: d, wall, height: tubeH, segments: SEG }, position: [0, 0, b - 0.5 + tubeH / 2] },
      ];
    },
  },
];

export const TEMPLATE_MAP: Record<string, GuidedTemplate> = Object.fromEntries(GUIDED_TEMPLATES.map((t) => [t.id, t]));

export function defaultValues(t: GuidedTemplate): Record<string, number> {
  return Object.fromEntries(t.questions.map((x) => [x.key, x.default]));
}

/** Borne et arrondit chaque réponse ; une réponse absente ou invalide reprend sa valeur par défaut. */
export function sanitizeValues(t: GuidedTemplate, raw: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of t.questions) {
    let n = Number(String(raw[x.key] ?? '').replace(',', '.'));
    if (!Number.isFinite(n)) n = x.default;
    n = Math.min(x.max, Math.max(x.min, n));
    out[x.key] = x.integer ? Math.round(n) : Math.round(n * 1000) / 1000;
  }
  return out;
}

export function buildTemplate(t: GuidedTemplate, raw: Record<string, unknown>): GuidedPart[] {
  return t.build(sanitizeValues(t, raw));
}
