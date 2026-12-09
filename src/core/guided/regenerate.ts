/**
 * Régénération d'un assemblage créé par l'assistant (phase 4) : calcul pur d'un PLAN, puis application.
 * Règles :
 *  - nom, couleur, visibilité, verrouillage ne sont jamais écrasés ;
 *  - une pièce dont la forme/les dimensions/la position ont été modifiées à la main est un CONFLIT :
 *    l'utilisateur choisit de la préserver ou de l'écraser ;
 *  - déplacer tout l'assemblage d'un bloc n'est pas un conflit (le nouvel assemblage suit le déplacement) ;
 *  - une pièce supprimée à la main est recréée ; une pièce qui n'existe plus dans le nouveau modèle est supprimée.
 */
import type { GuidedInstance, GuidedPartState, PrimitiveObject, ProjectDoc, SceneObject } from '../project/model';
import { isPrimitive } from '../project/model';
import type { GuidedPart } from './templates';
import { sanitizeParams } from '../geometry/shapes';
import type { Vec3 } from '../math/vec3';
import { objectsBBox } from '../project/scene';
import { createPrimitive } from '../project/model';

const translateObject = (o: SceneObject, d: Vec3): SceneObject => {
  const p = o.transform.position;
  return { ...o, transform: { ...o.transform, position: [p[0] + d[0], p[1] + d[1], p[2] + d[2]] } };
};
const EPS = 0.01;
const same3 = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] - b[0] < EPS && b[0] - a[0] < EPS && a[1] - b[1] < EPS && b[1] - a[1] < EPS && a[2] - b[2] < EPS && b[2] - a[2] < EPS;
const sameParams = (a: Record<string, number>, b: Record<string, number>) => {
  const k = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const x of k) if (Math.abs((a[x] ?? NaN) - (b[x] ?? NaN)) > EPS) return false;
  return true;
};

export const partKeys = (parts: { name: string }[]): string[] => {
  const n = new Map<string, number>();
  return parts.map((p) => { const i = n.get(p.name) ?? 0; n.set(p.name, i + 1); return `${p.name}#${i}`; });
};

export interface RegenPlan {
  /** Pièces mises à jour sans conflit (inchangées par l'utilisateur). */
  updated: string[];
  /** Pièces modifiées à la main : décision requise. */
  conflicts: string[];
  /** Pièces supprimées à la main, recréées. */
  recreated: string[];
  /** Pièces nouvelles dans le modèle. */
  added: string[];
  /** Pièces qui n'existent plus dans le nouveau modèle. */
  removed: string[];
  /** Translation d'ensemble détectée (l'assemblage a été déplacé d'un bloc). */
  moved: Vec3;
}

interface Resolved { key: string; part: GuidedPart; pos: Vec3; existing: PrimitiveObject | null; state: GuidedPartState | null; edited: boolean }

/** Pièces normalisées (centrées en XY autour de `center`, posées à z = 0 par leur point le plus bas), comme `addParts`. */
function placeParts(parts: GuidedPart[], center: [number, number], move: Vec3): { pos: Vec3 }[] {
  const tmp = parts.map((p, i) => createPrimitive(p.shape, i + 1, {
    name: p.name, params: sanitizeParams(p.shape, p.params), transform: { position: p.position, rotation: p.rotation ?? [0, 0, 0], scale: [1, 1, 1] },
  }));
  const bb = objectsBBox(tmp);
  const dx = center[0] + move[0] - (bb.min[0] + bb.max[0]) / 2;
  const dy = center[1] + move[1] - (bb.min[1] + bb.max[1]) / 2;
  const dz = -bb.min[2] + move[2];
  return tmp.map((o) => { const m = translateObject(o, [dx, dy, dz]); return { pos: [m.transform.position[0], m.transform.position[1], m.transform.position[2]] as Vec3 }; });
}

function resolve(doc: ProjectDoc, inst: GuidedInstance, newParts: GuidedPart[]) {
  const byId = new Map(doc.objects.map((o) => [o.id, o]));
  // Translation d'ensemble : même décalage pour toutes les pièces encore présentes, sinon 0.
  const diffs: Vec3[] = [];
  for (const s of inst.parts) {
    const o = byId.get(s.objectId);
    if (o && isPrimitive(o)) diffs.push([o.transform.position[0] - s.position[0], o.transform.position[1] - s.position[1], o.transform.position[2] - s.position[2]]);
  }
  let moved: Vec3 = [0, 0, 0];
  if (diffs.length && diffs.every((d) => same3(d, diffs[0]))) moved = diffs[0];
  const keys = partKeys(newParts);
  const placed = placeParts(newParts, inst.center, moved);
  const stateByKey = new Map(inst.parts.map((s) => [s.key, s]));
  const resolved: Resolved[] = newParts.map((part, i) => {
    const state = stateByKey.get(keys[i]) ?? null;
    const o = state ? byId.get(state.objectId) : undefined;
    const existing = o && isPrimitive(o) ? o : null;
    let edited = false;
    if (existing && state) {
      const expectedPos: Vec3 = [state.position[0] + moved[0], state.position[1] + moved[1], state.position[2] + moved[2]];
      edited = existing.shape !== state.shape || !sameParams(existing.params, state.params) || !same3(existing.transform.position, expectedPos)
        || !same3(existing.transform.rotation, state.rotation) || !same3(existing.transform.scale, state.scale);
    }
    return { key: keys[i], part, pos: placed[i].pos, existing, state, edited };
  });
  return { resolved, moved, byId };
}

export function planRegeneration(doc: ProjectDoc, inst: GuidedInstance, newParts: GuidedPart[]): RegenPlan {
  const { resolved, moved, byId } = resolve(doc, inst, newParts);
  const newKeys = new Set(resolved.map((r) => r.key));
  const label = (r: Resolved) => r.part.name;
  return {
    updated: resolved.filter((r) => r.existing && !r.edited).map(label),
    conflicts: resolved.filter((r) => r.existing && r.edited).map(label),
    recreated: resolved.filter((r) => r.state && !r.existing).map(label),
    added: resolved.filter((r) => !r.state).map(label),
    removed: inst.parts.filter((s) => !newKeys.has(s.key) && byId.has(s.objectId)).map((s) => (byId.get(s.objectId) as SceneObject).name),
    moved,
  };
}

/**
 * Applique la régénération. `mode` ne concerne que les conflits : 'preserve' garde la pièce modifiée telle quelle,
 * 'overwrite' la remet aux dimensions de l'assistant. Retourne le nouveau document (le store en fait UNE entrée d'historique).
 */
export function applyRegeneration(doc: ProjectDoc, inst: GuidedInstance, values: Record<string, number>, newParts: GuidedPart[],
  mode: 'preserve' | 'overwrite', nextId: () => number): { doc: ProjectDoc; ids: string[] } {
  const { resolved, byId } = resolve(doc, inst, newParts);
  const newKeys = new Set(resolved.map((r) => r.key));
  const replace = new Map<string, SceneObject>();
  const created: PrimitiveObject[] = [];
  const parts: GuidedPartState[] = [];
  const snap = (id: string, shape: string, params: Record<string, number>, p: Vec3, rot: Vec3, scale: Vec3, key: string): GuidedPartState =>
    ({ key, objectId: id, shape, params: { ...params }, position: [p[0], p[1], p[2]], rotation: [rot[0], rot[1], rot[2]], scale: [scale[0], scale[1], scale[2]] });
  for (const r of resolved) {
    const params = sanitizeParams(r.part.shape, r.part.params);
    const rot: Vec3 = r.part.rotation ?? [0, 0, 0];
    const geometry = { shape: r.part.shape, params, transform: { position: r.pos, rotation: rot, scale: [1, 1, 1] as Vec3 } };
    if (r.existing && (!r.edited || mode === 'overwrite')) {
      replace.set(r.existing.id, { ...r.existing, ...geometry });
      parts.push(snap(r.existing.id, r.part.shape, params, r.pos, rot, [1, 1, 1], r.key));
    } else if (r.existing && r.state) {
      parts.push(r.state); // conservée : reste signalée comme modifiée à la main
    } else {
      const o = createPrimitive(r.part.shape, nextId(), { name: r.part.name, params, transform: geometry.transform });
      created.push(o);
      parts.push(snap(o.id, r.part.shape, params, r.pos, rot, [1, 1, 1], r.key));
    }
  }
  const drop = new Set(inst.parts.filter((s) => !newKeys.has(s.key)).map((s) => s.objectId));
  const objects = [...doc.objects.filter((o) => !drop.has(o.id)).map((o) => replace.get(o.id) ?? o), ...created];
  const ids = parts.map((p) => p.objectId).filter((id) => byId.has(id) || created.some((c) => c.id === id));
  const next: GuidedInstance = { ...inst, values, parts };
  return { doc: { ...doc, objects, guided: (doc.guided ?? []).map((g) => (g.id === inst.id ? next : g)) }, ids };
}
