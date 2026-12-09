/**
 * Vérification avant impression (phase 4).
 *
 * Deux sortes de résultats, toujours distinguées :
 *  - « certain » : un fait géométrique mesuré (maillage ouvert, objet hors du plateau, surfaces qui se traversent…) ;
 *  - « estimation » : une heuristique (parois minces, surplombs, adhérence, objets flottants par boîtes englobantes…).
 * Aucune combinaison de ces vérifications ne prouve qu'un objet est imprimable : le slicer et l'imprimante décident.
 */
import type { BBox, Mesh } from '../geometry/mesh';
import { analyzeTopology, meshBBox } from '../geometry/mesh';
import type { PrinterProfile } from '../printers/profiles';
import type { SceneObject } from '../project/model';
import { objectWorldMesh } from '../project/scene';
import type { V3 } from './spatial';
import { TriBVH, dot, len, pointInside, surfaceCrossings, triNormalRaw, triVerts } from './spatial';

export type Severity = 'error' | 'warning' | 'info';
export type Certainty = 'certain' | 'estimation';
export type FixKind = 'dropGroup' | 'clampBed' | 'flipNormals' | 'union';

export interface PrintFix {
  kind: FixKind;
  objectIds: string[];
  label: string;
  /** Ce que la correction change exactement. */
  detail: string;
  /** Nécessite les opérations booléennes (non validées tant que Manifold n'a pas été testé). */
  requiresBoolean?: boolean;
}

export interface PrintIssue {
  id: string;
  code: string;
  severity: Severity;
  certainty: Certainty;
  objectIds: string[];
  title: string;
  explanation: string;
  why: string;
  steps: string[];
  /** Segments (paires de points x,y,z) à dessiner dans la vue 3D pour localiser le problème. */
  lines: number[];
  /** Zone à cadrer quand on clique sur « Voir sur le modèle ». */
  focus: BBox;
  fix?: PrintFix;
}

export interface PrintReport {
  issues: PrintIssue[];
  objectCount: number;
  ranAt: number;
  /** Limites de l'analyse (maillages trop lourds, échantillonnage…). */
  notes: string[];
  /** Analyses NON réalisées (objets trop lourds…) : à afficher clairement, ce n'est pas un « tout va bien ». */
  skipped: string[];
  summary: { errors: number; warnings: number; infos: number; certain: number; estimations: number };
  disclaimer: string;
}

export const DISCLAIMER =
  'Ces vérifications repèrent des problèmes courants, mais ne garantissent jamais qu’un objet est imprimable. ' +
  'Les résultats « estimation » sont des approximations. Contrôle toujours le modèle dans ton slicer (aperçu des couches) avant d’imprimer.';

export interface PrintCheckOptions {
  printer: PrinterProfile;
  /** Angle de surplomb à partir duquel un support est probablement utile (degrés depuis la verticale). */
  overhangDeg?: number;
  /** Appelé avant l'analyse de chaque objet (barre de progression). */
  onProgress?: (done: number, total: number) => void;
}

const TOL = 0.05; // mm : tolérance de contact avec le plateau / entre objets
const fmt = (v: number, d = 1) => v.toFixed(d).replace('.', ',');
const MAX_FULL_ANALYSIS_TRIS = 300_000;

// ───────── Aides de localisation ─────────
function triOutline(out: number[], a: V3, b: V3, c: V3) { out.push(...a, ...b, ...b, ...c, ...c, ...a); }
function crossMarker(out: number[], p: V3, s: number) {
  out.push(p[0] - s, p[1], p[2], p[0] + s, p[1], p[2], p[0], p[1] - s, p[2], p[0], p[1] + s, p[2], p[0], p[1], p[2] - s, p[0], p[1], p[2] + s);
}
function bboxLines(b: BBox): number[] {
  const [x0, y0, z0] = b.min, [x1, y1, z1] = b.max;
  const out: number[] = [];
  const c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = c[i], [bx, by] = c[(i + 1) % 4];
    out.push(ax, ay, z0, bx, by, z0, ax, ay, z1, bx, by, z1, ax, ay, z0, ax, ay, z1);
  }
  return out;
}
const diag = (b: BBox) => Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
function unionBox(bs: BBox[]): BBox {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const b of bs) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], b.min[k]); max[k] = Math.max(max[k], b.max[k]); }
  return { min, max };
}
function pointsBox(pts: V3[], pad = 1): BBox {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k] - pad); max[k] = Math.max(max[k], p[k] + pad); }
  return { min, max };
}

/** Arêtes problématiques d'un maillage : ouvertes (1 triangle) ou partagées par plus de 2 triangles. */
export function problemEdges(m: Mesh): { boundary: number[]; nonManifold: number[] } {
  const count = new Map<string, number>();
  const idx = m.indices;
  const key = (a: number, b: number) => (a < b ? a + '_' + b : b + '_' + a);
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) { const kk = key(idx[t + k], idx[t + (k + 1) % 3]); count.set(kk, (count.get(kk) ?? 0) + 1); }
  const boundary: number[] = [], nonManifold: number[] = [];
  for (const [k, n] of count) {
    if (n === 2) continue;
    const [a, b] = k.split('_').map(Number);
    (n === 1 ? boundary : nonManifold).push(m.positions[a * 3], m.positions[a * 3 + 1], m.positions[a * 3 + 2], m.positions[b * 3], m.positions[b * 3 + 1], m.positions[b * 3 + 2]);
  }
  return { boundary, nonManifold };
}

interface W { o: SceneObject; mesh: Mesh; bb: BBox; bvh?: TriBVH; tris: number }

export function checkPrint(objects: SceneObject[], opts: PrintCheckOptions): PrintReport {
  const printer = opts.printer;
  const overhangDeg = opts.overhangDeg ?? 45;
  const issues: PrintIssue[] = [];
  const notes: string[] = [];
  const skipped: string[] = [];
  const visible = objects.filter((o) => o.visible);
  const hidden = objects.length - visible.length;
  if (hidden) notes.push(`${hidden} objet(s) masqué(s) ignoré(s) : ils ne seront pas exportés s’ils restent masqués.`);

  const ws: W[] = visible.map((o) => {
    const mesh = objectWorldMesh(o);
    return { o, mesh, bb: meshBBox(mesh), tris: mesh.indices.length / 3 };
  });
  const bvhOf = (w: W) => (w.bvh ??= new TriBVH(w.mesh));
  const add = (i: Omit<PrintIssue, 'id'>) => issues.push({ ...i, id: `${i.code}:${i.objectIds.join(',')}` });
  const halfX = printer.bedX / 2, halfY = printer.bedY / 2;

  let progressed = 0;
  for (const w of ws) {
    opts.onProgress?.(progressed++, ws.length);
    const name = w.o.name;
    const size = [w.bb.max[0] - w.bb.min[0], w.bb.max[1] - w.bb.min[1], w.bb.max[2] - w.bb.min[2]];
    const finite = w.mesh.positions.every(Number.isFinite);
    if (!finite) {
      add({ code: 'invalid-coords', severity: 'error', certainty: 'certain', objectIds: [w.o.id], title: `« ${name} » contient des coordonnées invalides`, focus: w.bb, lines: [],
        explanation: 'Certains points de l’objet n’ont pas de position valide (valeur infinie ou absente).', why: 'Le fichier exporté serait corrompu : le slicer le refuserait ou l’afficherait de travers.',
        steps: ['Supprime cet objet.', 'Recrée-le avec une forme de la bibliothèque, ou réimporte le fichier d’origine.'] });
      continue;
    }

    // ── 1. Maillage fermé et cohérent ──
    const topo = analyzeTopology(w.mesh);
    const edges = problemEdges(w.mesh);
    const repairSteps = ['Les traits colorés dans la vue 3D montrent où se trouve le défaut.',
      'Si le modèle vient d’un site de partage, télécharge une autre version ou répare-le avec l’outil de réparation de ton slicer (OrcaSlicer, PrusaSlicer et Cura en proposent) ou avec un logiciel gratuit de réparation.',
      'Sinon, refais l’objet avec les formes de FormaLab : elles sont toujours fermées.', 'Relance la vérification.'];
    if (topo.boundaryEdges > 0) add({ code: 'open-mesh', severity: 'error', certainty: 'certain', objectIds: [w.o.id], title: `« ${name} » a des trous dans sa surface`, focus: w.bb, lines: edges.boundary.slice(0, 6000),
      explanation: `${topo.boundaryEdges} arête(s) du maillage ne touchent qu’un seul triangle : la surface n’est pas fermée.`,
      why: 'Le slicer ne peut pas savoir ce qui est « dedans » et « dehors » : il peut oublier des couches, laisser des murs vides ou refuser le fichier.', steps: repairSteps });
    if (topo.nonManifoldEdges > 0) add({ code: 'non-manifold', severity: 'error', certainty: 'certain', objectIds: [w.o.id], title: `« ${name} » a des arêtes partagées par plus de deux faces`, focus: w.bb, lines: edges.nonManifold.slice(0, 6000),
      explanation: `${topo.nonManifoldEdges} arête(s) sont communes à trois faces ou plus (géométrie « non manifold »).`,
      why: 'Cette géométrie ne peut pas exister dans la réalité : le slicer devine, avec des résultats imprévisibles (surfaces manquantes, couches erratiques).', steps: repairSteps });
    if (topo.inconsistentEdges > 0 && topo.volume >= 0) add({ code: 'inconsistent', severity: 'error', certainty: 'certain', objectIds: [w.o.id], title: `« ${name} » a des faces orientées dans des sens différents`, focus: w.bb, lines: bboxLines(w.bb),
      explanation: `${topo.inconsistentEdges} arête(s) relient des faces dont les normales ne sont pas cohérentes.`,
      why: 'Le slicer peut prendre l’intérieur pour l’extérieur sur certaines zones : trous, zones creuses ou surfaces inversées à l’impression.', steps: repairSteps });
    if (topo.volume < 0) {
      const isMesh = w.o.kind === 'mesh';
      add({ code: 'inverted', severity: 'error', certainty: 'certain', objectIds: [w.o.id], title: `« ${name} » est retourné (intérieur et extérieur inversés)`, focus: w.bb, lines: bboxLines(w.bb),
        explanation: `Le volume calculé est négatif (${fmt(topo.volume)} mm³) : toutes les faces regardent vers l’intérieur.`,
        why: 'Le slicer croit que l’objet est un trou dans un bloc infini : il peut ne rien imprimer ou imprimer l’inverse.',
        steps: isMesh ? ['Clique sur « Corriger automatiquement » : toutes les faces sont retournées (annulable avec Ctrl + Z).', 'Relance la vérification.'] : repairSteps,
        fix: isMesh ? { kind: 'flipNormals', objectIds: [w.o.id], label: 'Retourner les faces', detail: 'Inverse l’orientation de tous les triangles de l’objet importé. La forme et la position ne changent pas.' } : undefined });
    }
    if (topo.degenerateTriangles > 0) add({ code: 'degenerate', severity: 'warning', certainty: 'certain', objectIds: [w.o.id], title: `« ${name} » contient des triangles sans surface`, focus: w.bb, lines: [],
      explanation: `${topo.degenerateTriangles} triangle(s) sont aplatis (aire nulle).`, why: 'Ils sont généralement ignorés sans conséquence, mais peuvent perturber certains slicers ou indiquer un modèle abîmé.',
      steps: ['Si l’impression d’essai est correcte, tu peux les ignorer.', 'Sinon, utilise l’outil de réparation de ton slicer.'] });

    // ── 2. Volume d'impression ──
    const tall = w.bb.max[2] > printer.maxZ + TOL;
    const outside = w.bb.min[0] < -halfX - TOL || w.bb.max[0] > halfX + TOL || w.bb.min[1] < -halfY - TOL || w.bb.max[1] > halfY + TOL;
    const tooBig = size[0] > printer.bedX + TOL || size[1] > printer.bedY + TOL || size[2] > printer.maxZ + TOL;
    const bedText = `${printer.bedX} × ${printer.bedY} × ${printer.maxZ} mm (${printer.name})`;
    if (tooBig) {
      add({ code: 'too-big', severity: 'error', certainty: 'certain', objectIds: [w.o.id], title: `« ${name} » est trop grand pour l’imprimante`, focus: w.bb, lines: bboxLines(w.bb),
        explanation: `L’objet mesure ${fmt(size[0])} × ${fmt(size[1])} × ${fmt(size[2])} mm ; le volume d’impression est de ${bedText}.`,
        why: 'L’imprimante ne peut pas déplacer sa tête en dehors de son volume : l’objet serait coupé, ou le slicer refuserait de le trancher.',
        steps: ['Réduis l’objet avec l’outil Échelle (ou la taille dans Propriétés) jusqu’à ce qu’il rentre.', 'Ou choisis une autre imprimante dans Paramètres si tu en as une plus grande.', 'Ou coupe l’objet en plusieurs pièces plus petites (à assembler ensuite).'] });
    } else if (outside || tall) {
      add({ code: 'outside-bed', severity: 'error', certainty: 'certain', objectIds: [w.o.id], title: `« ${name} » dépasse du plateau`, focus: w.bb, lines: bboxLines(w.bb),
        explanation: `Une partie de l’objet sort du volume d’impression (${bedText}).`, why: 'La partie qui dépasse ne pourrait pas être imprimée : l’imprimante risque de heurter le bord ou d’imprimer dans le vide.',
        steps: ['Clique sur « Corriger automatiquement » : l’objet est ramené dans le plateau par le plus petit déplacement possible (annulable).', 'Ou déplace-le toi-même avec l’outil Déplacer.'],
        fix: tall ? undefined : { kind: 'clampBed', objectIds: [w.o.id], label: 'Ramener dans le plateau', detail: 'Déplace l’objet horizontalement du minimum nécessaire pour qu’il tienne dans le plateau. Sa taille ne change pas.' } });
    }

    // ── 3. Plateau : sous le plateau / contact ──
    const minZ = w.bb.min[2];
    if (minZ < -TOL) add({ code: 'below-plate', severity: 'error', certainty: 'certain', objectIds: [w.o.id], title: `« ${name} » est enfoncé sous le plateau`, focus: w.bb, lines: bboxLines(w.bb),
      explanation: `Le point le plus bas est à ${fmt(minZ, 2)} mm sous le plateau.`, why: 'Tout ce qui est sous le plateau est supprimé par le slicer : l’objet sera coupé et la première couche faussée.',
      steps: ['Clique sur « Corriger automatiquement » pour poser l’objet sur le plateau (annulable).', 'Ou utilise le bouton « Poser » de la barre d’outils.'],
      fix: { kind: 'dropGroup', objectIds: [w.o.id], label: 'Poser sur le plateau', detail: 'Déplace l’objet verticalement jusqu’à ce que son point le plus bas touche le plateau.' } });

    if (Math.abs(minZ) <= TOL) {
      // Surface de contact : faces dirigées vers le bas, à plat sur le plateau.
      let contact = 0;
      const cl: number[] = [];
      for (let t = 0; t < w.tris; t++) {
        const [a, b, c] = triVerts(w.mesh, t);
        const n = triNormalRaw(a, b, c), l = len(n);
        if (l < 1e-12) continue;
        if (n[2] / l < -0.99 && Math.max(a[2], b[2], c[2]) <= minZ + TOL) { contact += l / 2; if (cl.length < 1800) triOutline(cl, a, b, c); }
      }
      if (contact < 20) add({ code: 'small-contact', severity: 'warning', certainty: 'estimation', objectIds: [w.o.id], title: `« ${name} » touche très peu le plateau`, focus: w.bb, lines: cl.length ? cl : bboxLines(w.bb),
        explanation: contact < 0.01 ? 'L’objet ne touche le plateau qu’en une ligne ou un point (forme arrondie ou pointue posée sur sa partie la plus étroite).' : `La surface de contact avec le plateau est d’environ ${fmt(contact)} mm².`,
        why: 'Une petite surface colle mal : la pièce peut se décoller ou se déplacer pendant l’impression, surtout si elle est haute.',
        steps: ['Pose l’objet sur sa face la plus large (outil Tourner, par pas de 90°).', 'Sinon, dans ton slicer, ajoute une bordure (« brim ») ou un radeau pour augmenter l’adhérence.', 'Une forme arrondie peut être aplatie en la coupant (soustraction, quand elle sera validée) ou en la posant sur un petit socle.'] });
    }

    // ── 4. Surplombs ──
    const sinT = Math.sin((overhangDeg * Math.PI) / 180);
    let ovArea = 0, ovTotal = 0;
    const ol: number[] = [];
    for (let t = 0; t < w.tris; t++) {
      const [a, b, c] = triVerts(w.mesh, t);
      const n = triNormalRaw(a, b, c), l = len(n);
      if (l < 1e-12) continue;
      ovTotal += l / 2;
      if (n[2] / l < -sinT && Math.max(a[2], b[2], c[2]) > TOL + 0.15) { ovArea += l / 2; if (ol.length < 4800) triOutline(ol, a, b, c); }
    }
    if (ovArea >= 4) add({ code: 'overhang', severity: ovArea >= 25 ? 'warning' : 'info', certainty: 'estimation', objectIds: [w.o.id], title: `« ${name} » a des surplombs (supports probablement nécessaires)`, focus: w.bb, lines: ol,
      explanation: `Environ ${fmt(ovArea, 0)} mm² de surface (${fmt((100 * ovArea) / Math.max(1, ovTotal), 0)} % de la surface) penchent de plus de ${overhangDeg}° au-dessus du vide.`,
      why: 'Le plastique fondu ne tient pas en l’air : sans support, ces zones s’affaissent, deviennent rugueuses ou s’effondrent. Les petits ponts horizontaux (quelques millimètres) passent souvent sans support.',
      steps: ['Observe les contours colorés : ce sont les zones concernées.', 'Essaie de tourner l’objet (outil Tourner) pour réduire les surplombs : pose-le sur une autre face.', 'Sinon, active les supports dans ton slicer (ils s’enlèvent après l’impression).', 'Ou ajoute un chanfrein (arête coupée en biais) à 45° à la place d’un angle horizontal.'] });

    // ── 5. Parois minces (estimation par lancer de rayons) ──
    if (w.tris <= MAX_FULL_ANALYSIS_TRIS && topo.isWatertight) {
      const minWall = Math.max(0.8, printer.nozzle * 2);
      const bvh = bvhOf(w);
      const stride = Math.max(1, Math.ceil(w.tris / 3000));
      let flagged = 0, total = 0, thinnest = Infinity;
      const tl: number[] = [];
      for (let t = 0; t < w.tris; t += stride) {
        const [a, b, c] = triVerts(w.mesh, t);
        const nr = triNormalRaw(a, b, c), l = len(nr);
        if (l < 1e-12) continue;
        const nrm: V3 = [nr[0] / l, nr[1] / l, nr[2] / l];
        const area = (l / 2) * stride;
        total += area;
        const samples: V3[] = [[(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]];
        if (l / 2 > 40) for (const [u, v, k] of [[0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6]]) samples.push([a[0] * u + b[0] * v + c[0] * k, a[1] * u + b[1] * v + c[1] * k, a[2] * u + b[2] * v + c[2] * k]);
        let hitThin = false;
        for (const s of samples) {
          const o: V3 = [s[0] - nrm[0] * 1e-4, s[1] - nrm[1] * 1e-4, s[2] - nrm[2] * 1e-4];
          const h = bvh.raycast(o, [-nrm[0], -nrm[1], -nrm[2]], minWall, t);
          if (!h) continue;
          const [p, q, r] = triVerts(w.mesh, h.tri);
          const hn = triNormalRaw(p, q, r);
          if (dot(hn, [-nrm[0], -nrm[1], -nrm[2]]) <= 0) continue; // on entre dans de la matière : pas une sortie
          hitThin = true; thinnest = Math.min(thinnest, h.t);
        }
        if (hitThin) { flagged += area; if (tl.length < 3600) triOutline(tl, a, b, c); }
      }
      if (flagged >= 4) add({ code: 'thin-wall', severity: thinnest < printer.nozzle ? 'error' : 'warning', certainty: 'estimation', objectIds: [w.o.id], title: `« ${name} » a des parois très fines`, focus: w.bb, lines: tl,
        explanation: `Environ ${fmt(flagged, 0)} mm² de surface ont moins de ${fmt(minWall)} mm d’épaisseur (le plus mince repéré : environ ${fmt(thinnest, 2)} mm). Avec ta buse de ${fmt(printer.nozzle)} mm, il faut au moins 2 passages, soit ${fmt(minWall)} mm.`,
        why: 'Une paroi plus fine que la buse n’est pas imprimée, ou reste fragile, trouée ou rugueuse.',
        steps: ['Repère les zones indiquées dans la vue 3D.', `Épaissis-les : augmente la dimension concernée dans Propriétés (par exemple l’épaisseur de paroi d’un tube) jusqu’à au moins ${fmt(minWall)} mm.`, 'Si la finesse est voulue, essaie dans le slicer l’option « détecter les parois fines » et fais une impression d’essai.']
      });
    } else if (w.tris > MAX_FULL_ANALYSIS_TRIS) {
      skipped.push(`« ${name} » (${w.tris.toLocaleString('fr-FR')} triangles, limite ${MAX_FULL_ANALYSIS_TRIS.toLocaleString('fr-FR')}) : parois minces, surplombs, chevauchements et inclusions NON analysés. Les vérifications de maillage, de volume d’impression et de plateau ont bien été faites. Contrôle cet objet dans ton slicer.`);
    }
  }

  // ── 6. Objets flottants / posés sur d'autres ──
  const near = (a: BBox, b: BBox, tol = TOL) => a.min[0] <= b.max[0] + tol && a.max[0] >= b.min[0] - tol && a.min[1] <= b.max[1] + tol && a.max[1] >= b.min[1] - tol && a.min[2] <= b.max[2] + tol && a.max[2] >= b.min[2] - tol;
  const grounded = new Set<number>();
  ws.forEach((w, i) => { if (w.bb.min[2] <= TOL) grounded.add(i); });
  const queue = [...grounded];
  while (queue.length) {
    const i = queue.pop()!;
    ws.forEach((w, j) => { if (!grounded.has(j) && near(ws[i].bb, w.bb)) { grounded.add(j); queue.push(j); } });
  }
  const seen = new Set<number>();
  ws.forEach((_, i) => {
    if (grounded.has(i) || seen.has(i)) return;
    const comp = [i]; seen.add(i);
    for (let k = 0; k < comp.length; k++) ws.forEach((w, j) => { if (!grounded.has(j) && !seen.has(j) && near(ws[comp[k]].bb, w.bb)) { seen.add(j); comp.push(j); } });
    const ids = comp.map((c) => ws[c].o.id);
    const names = comp.map((c) => `« ${ws[c].o.name} »`).join(', ');
    const box = unionBox(comp.map((c) => ws[c].bb));
    const gap = box.min[2];
    add({ code: 'floating', severity: 'error', certainty: 'certain', objectIds: ids, title: comp.length === 1 ? `${names} flotte au-dessus du plateau` : `${comp.length} objets flottent au-dessus du plateau`, focus: box, lines: bboxLines(box),
      explanation: `${names} ne touche${comp.length > 1 ? 'nt' : ''} ni le plateau ni un objet posé dessus : le point le plus bas est à ${fmt(gap, 2)} mm du plateau.`,
      why: 'L’imprimante dépose le plastique couche après couche en partant du plateau : une pièce en l’air n’a rien sur quoi s’imprimer. Elle serait imprimée dans le vide ou sur des supports énormes.',
      steps: ['Clique sur « Corriger automatiquement » pour poser le groupe sur le plateau, sans changer les positions relatives (annulable).', 'Ou déplace-le avec l’outil Déplacer, ou utilise « Poser ».', 'Si la pièce doit tenir en l’air, ajoute-lui un support (un pied) qui touche le plateau.'],
      fix: { kind: 'dropGroup', objectIds: ids, label: 'Poser sur le plateau', detail: 'Déplace verticalement ' + (comp.length > 1 ? 'le groupe' : 'l’objet') + ' jusqu’au plateau, sans toucher aux autres objets.' } });
  });
  const stacked = ws.filter((w, i) => grounded.has(i) && w.bb.min[2] > TOL);
  if (stacked.length) {
    const box = unionBox(stacked.map((w) => w.bb));
    add({ code: 'stacked', severity: 'info', certainty: 'estimation', objectIds: stacked.map((w) => w.o.id), title: `${stacked.length} objet(s) reposent sur d’autres objets`, focus: box, lines: [],
      explanation: `${stacked.map((w) => `« ${w.o.name} »`).join(', ')} ne touche${stacked.length > 1 ? 'nt' : ''} pas le plateau mais ${stacked.length > 1 ? 'sont' : 'est'} au contact d’un autre objet (estimé avec les boîtes englobantes, donc approximatif).`,
      why: 'C’est normal pour un assemblage, à condition que les pièces soient réellement fusionnées ou posées l’une sur l’autre. Si elles ne se touchent pas vraiment, la pièce du haut serait imprimée dans le vide.',
      steps: ['Vérifie dans la vue de côté (cube de vue → « Face ») que les pièces se touchent bien.', 'Dans ton slicer, regarde l’aperçu des couches pour confirmer que tout s’imprime.'] });
  }

  // ── 7. Chevauchements, inclusions, contacts ──
  const overlaps: { a: W; b: W; pts: V3[] }[] = [];
  const inside: { inner: W; outer: W }[] = [];
  const touching: { a: W; b: W }[] = [];
  let pairBudget = 400;
  for (let i = 0; i < ws.length && pairBudget > 0; i++) for (let j = i + 1; j < ws.length && pairBudget > 0; j++) {
    const a = ws[i], b = ws[j];
    if (!near(a.bb, b.bb, 0.01)) continue;
    if (a.tris > MAX_FULL_ANALYSIS_TRIS || b.tris > MAX_FULL_ANALYSIS_TRIS) { skipped.push(`Chevauchement entre « ${a.o.name} » et « ${b.o.name} » non analysé (objet trop détaillé).`); continue; }
    pairBudget--;
    const { points, truncated } = surfaceCrossings(bvhOf(a), bvhOf(b));
    if (truncated) notes.push(`Chevauchement entre « ${a.o.name} » et « ${b.o.name} » : analyse partielle (objets très détaillés).`);
    if (points.length) { overlaps.push({ a, b, pts: points }); continue; }
    const va = triVerts(a.mesh, 0)[0], vb = triVerts(b.mesh, 0)[0];
    if (pointInside(bvhOf(b), va)) { inside.push({ inner: a, outer: b }); continue; }
    if (pointInside(bvhOf(a), vb)) { inside.push({ inner: b, outer: a }); continue; }
    // Contact par une face : bords confondus sur un axe, recouvrement sur les deux autres.
    const ov = (k: number) => Math.min(a.bb.max[k], b.bb.max[k]) - Math.max(a.bb.min[k], b.bb.min[k]);
    const touches = [0, 1, 2].some((k) => Math.abs(a.bb.max[k] - b.bb.min[k]) <= 0.01 || Math.abs(b.bb.max[k] - a.bb.min[k]) <= 0.01);
    if (touches && [0, 1, 2].filter((k) => ov(k) > 0.01).length >= 2) touching.push({ a, b });
  }
  const pairText = (ps: { a: W; b: W }[]) => ps.slice(0, 6).map((p) => `« ${p.a.o.name} » ↔ « ${p.b.o.name} »`).join(' ; ') + (ps.length > 6 ? ` … (+${ps.length - 6})` : '');
  const idsOf = (ps: { a: W; b: W }[]) => [...new Set(ps.flatMap((p) => [p.a.o.id, p.b.o.id]))];
  if (overlaps.length) {
    const pts = overlaps.flatMap((o) => o.pts);
    const ids = idsOf(overlaps);
    const lines: number[] = [];
    const box = unionBox(overlaps.flatMap((o) => [o.a.bb, o.b.bb]));
    const s = Math.max(0.6, diag(box) * 0.012);
    pts.slice(0, 150).forEach((p) => crossMarker(lines, p, s));
    add({ code: 'overlap', severity: 'warning', certainty: 'certain', objectIds: ids, title: `${overlaps.length} assemblage(s) de formes qui se traversent : ce ne sont pas des solides fusionnés`, focus: pointsBox(pts, 2), lines,
      explanation: `Les surfaces de ces objets se croisent (${pts.length} point(s) de croisement repérés) : ${pairText(overlaps)}. Chaque forme reste une enveloppe séparée dans le fichier exporté.`,
      why: 'Deux volumes superposés ne forment pas un solide unique. La plupart des slicers les fusionnent à l’impression, mais ce n’est pas garanti : certains impriment la zone commune deux fois, ou créent des trous ou des couches manquantes. Ce comportement n’est pas validé par FormaLab.',
      steps: ['Regarde les croix colorées : elles marquent les croisements.', 'Charge le STL dans ton slicer et vérifie l’aperçu des couches à cet endroit.', 'Pour obtenir un vrai solide unique, utilise « Union » dans « Combiner les objets » (réservé aux opérations booléennes, encore non validées dans cette version).', 'Autre solution : évite le chevauchement en laissant les pièces simplement posées l’une contre l’autre.'],
      fix: { kind: 'union', objectIds: ids, label: 'Fusionner en un seul solide (Union) — non validé', detail: 'Calcule l’union des objets concernés avec Manifold. Disponible seulement si le moteur est chargé ; fonction encore non validée.', requiresBoolean: true } });
  }
  if (inside.length) {
    const ids = [...new Set(inside.flatMap((p) => [p.inner.o.id, p.outer.o.id]))];
    const box = unionBox(inside.map((p) => p.inner.bb));
    add({ code: 'inside', severity: 'warning', certainty: 'certain', objectIds: ids, title: `${inside.length} objet(s) entièrement à l’intérieur d’un autre`, focus: box, lines: bboxLines(box),
      explanation: inside.slice(0, 6).map((p) => `« ${p.inner.o.name} » est dans « ${p.outer.o.name} »`).join(' ; ') + '.',
      why: 'Un objet complètement enfermé est invisible et inutile à l’impression ; selon le slicer il peut être ignoré, ou créer une cavité.',
      steps: ['Si ce n’est pas voulu, sélectionne l’objet intérieur (liste « Objets ») et supprime-le ou déplace-le.', 'Si tu voulais une cavité, il faudra la soustraction (opérations booléennes, non validées pour l’instant).'] });
  }
  if (touching.length) {
    const ids = idsOf(touching);
    const box = unionBox(touching.flatMap((p) => [p.a.bb, p.b.bb]));
    add({ code: 'touching', severity: 'info', certainty: 'estimation', objectIds: ids, title: `${touching.length} paire(s) d’objets simplement posés l’un contre l’autre`, focus: box, lines: [],
      explanation: `Ces objets se touchent sans se pénétrer : ${pairText(touching)}. Contact repéré avec les boîtes englobantes (approximatif).`,
      why: 'Les pièces ne sont pas collées entre elles. Elles s’impriment ensemble si elles reposent toutes deux sur le plateau, mais une pièce posée sur une autre n’adhère que par sa première couche.',
      steps: ['C’est normal pour des pièces à assembler après impression.', 'Pour une seule pièce solide, fais-les se chevaucher un peu puis fusionne-les (Union, non validée), ou colle-les après impression.'] });
  }

  const order = { error: 0, warning: 1, info: 2 } as const;
  issues.sort((a, b) => order[a.severity] - order[b.severity] || (a.certainty === b.certainty ? 0 : a.certainty === 'certain' ? -1 : 1));
  const summary = {
    errors: issues.filter((i) => i.severity === 'error').length,
    warnings: issues.filter((i) => i.severity === 'warning').length,
    infos: issues.filter((i) => i.severity === 'info').length,
    certain: issues.filter((i) => i.certainty === 'certain').length,
    estimations: issues.filter((i) => i.certainty === 'estimation').length,
  };
  opts.onProgress?.(ws.length, ws.length);
  return { issues, objectCount: ws.length, ranAt: Date.now(), notes, skipped, summary, disclaimer: DISCLAIMER };
}

export const SEVERITY_LABEL: Record<Severity, string> = { error: 'Erreur', warning: 'Avertissement', info: 'Information' };
export const CERTAINTY_LABEL: Record<Certainty, string> = { certain: 'Constat certain', estimation: 'Estimation' };
