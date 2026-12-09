import type { Mesh, TopologyReport } from '../geometry/mesh';
import { analyzeTopology, bboxSize, meshBBox, weldVertices } from '../geometry/mesh';
import { centerMesh } from '../geometry/generators';
import { parseSTL } from './stl';

export const MAX_IMPORT_TRIANGLES = 2_000_000;

export interface StlImportResult {
  mesh: Mesh;
  report: TopologyReport;
  size: [number, number, number];
  removedDegenerate: number;
  warnings: string[];
}

/**
 * Importe un fichier STL : lecture, soudure des sommets confondus, retrait des triangles
 * devenus dégénérés, recentrage, puis analyse honnête de la validité du maillage.
 * Rien n'est « réparé » silencieusement : les problèmes sont signalés.
 */
export function importSTL(data: ArrayBuffer): StlImportResult {
  return processRawMesh(parseSTL(data));
}

/** Pipeline commun à tous les formats (STL, OBJ, 3MF) : validation, soudure, nettoyage, recentrage, analyse honnête. */
export function processRawMesh(raw: Mesh): StlImportResult {
  const triCount = raw.indices.length / 3;
  if (!triCount) throw new Error('Le fichier ne contient aucun triangle.');
  if (triCount > MAX_IMPORT_TRIANGLES) {
    throw new Error(`Modèle trop lourd (${triCount.toLocaleString('fr-FR')} triangles, maximum ${MAX_IMPORT_TRIANGLES.toLocaleString('fr-FR')}). Simplifie-le dans un autre logiciel avant import.`);
  }
  for (let i = 0; i < raw.positions.length; i++) {
    if (!Number.isFinite(raw.positions[i])) throw new Error('Le fichier contient des coordonnées invalides (NaN ou infini).');
  }
  const welded = weldVertices(raw, 1e-4);
  // Les triangles dont deux sommets ont été soudés n'ont plus de surface : on les retire (et on le signale).
  const kept: number[] = [];
  for (let t = 0; t < welded.indices.length; t += 3) {
    const a = welded.indices[t], b = welded.indices[t + 1], c = welded.indices[t + 2];
    if (a !== b && b !== c && a !== c) kept.push(a, b, c);
  }
  const removedDegenerate = triCount - kept.length / 3;
  if (!kept.length) throw new Error('Tous les triangles du fichier sont dégénérés.');
  const mesh = centerMesh({ positions: welded.positions, indices: new Uint32Array(kept) });
  const report = analyzeTopology(mesh);
  const size = bboxSize(meshBBox(mesh)) as [number, number, number];
  const warnings: string[] = [];
  if (removedDegenerate) warnings.push(`${removedDegenerate} triangle(s) sans surface ont été ignorés.`);
  if (report.boundaryEdges) warnings.push(`Maillage ouvert : ${report.boundaryEdges} arête(s) de bord. Le slicer pourrait mal l’interpréter.`);
  if (report.nonManifoldEdges) warnings.push(`${report.nonManifoldEdges} arête(s) partagées par plus de deux faces (non manifold).`);
  if (report.inconsistentEdges) warnings.push(`${report.inconsistentEdges} arête(s) aux normales incohérentes.`);
  if (report.volume < 0) warnings.push('Le volume est négatif : les faces semblent orientées vers l’intérieur.');
  const maxDim = Math.max(...size);
  if (maxDim < 1) warnings.push(`Le modèle mesure moins de 1 mm (${maxDim.toFixed(3)} mm) : il a peut-être été exporté en mètres. Utilise l’échelle (× 1000).`);
  if (maxDim > 2000) warnings.push(`Le modèle mesure ${Math.round(maxDim)} mm : il a peut-être été exporté en micromètres ou dans une autre unité.`);
  return { mesh, report, size, removedDegenerate, warnings };
}
