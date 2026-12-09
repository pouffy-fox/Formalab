import type { Mesh, TopologyReport } from './mesh';
import { analyzeTopology, weldVertices } from './mesh';

/** Opérations booléennes entre solides fermés. */
export type BooleanOp = 'union' | 'subtract' | 'intersect';

export const BOOLEAN_LABELS: Record<BooleanOp, string> = {
  union: 'Union',
  subtract: 'Soustraction',
  intersect: 'Intersection',
};

/**
 * Moteur de calcul. Une seule implémentation réelle (Manifold, voir manifoldEngine.ts) ;
 * l'interface existe pour que le reste du code (éditeur, tests) ne dépende pas de la bibliothèque.
 * `meshes[0]` est l'opérande de base ; pour `subtract`, les suivants sont retranchés.
 */
export interface BooleanEngine {
  readonly name: string;
  compute(op: BooleanOp, meshes: Mesh[]): Promise<Mesh>;
}

export class BooleanError extends Error {}

export interface BooleanResult {
  mesh: Mesh;
  report: TopologyReport;
}

/**
 * Calcule l'opération puis VÉRIFIE le résultat : un solide non fermé, vide ou de volume nul est refusé
 * avec un message en français (le projet n'est alors pas modifié).
 */
export async function runBoolean(engine: BooleanEngine, op: BooleanOp, meshes: Mesh[]): Promise<BooleanResult> {
  if (meshes.length < 2) throw new BooleanError('Sélectionne au moins deux objets.');
  for (const m of meshes) {
    const r = analyzeTopology(weldVertices(m));
    if (!r.isWatertight || r.volume <= 0) {
      throw new BooleanError('Un des objets n’est pas un solide fermé (par exemple un STL importé avec des trous) : l’opération est impossible.');
    }
  }
  let out: Mesh;
  try {
    out = await engine.compute(op, meshes);
  } catch (e) {
    throw new BooleanError('Le calcul a échoué : ' + (e as Error).message);
  }
  if (!out.indices.length) {
    throw new BooleanError(op === 'intersect'
      ? 'Les objets ne se chevauchent pas : l’intersection est vide.'
      : 'Le résultat est vide : l’objet retranché recouvre entièrement la base.');
  }
  const mesh = weldVertices(out);
  const report = analyzeTopology(mesh);
  if (!report.isWatertight || report.volume <= 0) {
    throw new BooleanError('Le résultat n’est pas un solide valide (maillage ouvert ou incohérent). Rien n’a été modifié.');
  }
  return { mesh, report };
}
