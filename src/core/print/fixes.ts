import type { Mesh } from '../geometry/mesh';
import type { PrinterProfile } from '../printers/profiles';
import type { ProjectDoc, SceneObject } from '../project/model';
import { objectWorldBBox } from '../project/scene';
import type { PrintFix } from './checks';

const round = (v: number) => Math.round(v * 1e4) / 1e4;

function shift(o: SceneObject, d: [number, number, number]): SceneObject {
  const p = o.transform.position;
  return { ...o, transform: { ...o.transform, position: [round(p[0] + d[0]), round(p[1] + d[1]), round(p[2] + d[2])] } };
}

export function flipMesh(m: Mesh): Mesh {
  const indices = new Uint32Array(m.indices.length);
  for (let t = 0; t < indices.length; t += 3) { indices[t] = m.indices[t]; indices[t + 1] = m.indices[t + 2]; indices[t + 2] = m.indices[t + 1]; }
  return { positions: m.positions, indices };
}

/**
 * Applique une correction automatique « fiable » (déplacement ou retournement de faces) et renvoie le nouveau document,
 * ou null si elle ne s'applique pas. Les corrections d'union passent par le moteur booléen et ne sont pas traitées ici.
 */
export function applyPrintFix(doc: ProjectDoc, fix: PrintFix, printer: PrinterProfile): ProjectDoc | null {
  const ids = new Set(fix.objectIds);
  const targets = doc.objects.filter((o) => ids.has(o.id));
  if (!targets.length) return null;
  switch (fix.kind) {
    case 'dropGroup': {
      const minZ = Math.min(...targets.map((o) => objectWorldBBox(o).min[2]));
      if (!Number.isFinite(minZ) || Math.abs(minZ) < 1e-6) return null;
      return { ...doc, objects: doc.objects.map((o) => (ids.has(o.id) ? shift(o, [0, 0, -minZ]) : o)) };
    }
    case 'clampBed': {
      const hx = printer.bedX / 2, hy = printer.bedY / 2;
      let changed = false;
      const objects = doc.objects.map((o) => {
        if (!ids.has(o.id)) return o;
        const b = objectWorldBBox(o);
        let dx = 0, dy = 0;
        if (b.max[0] - b.min[0] > printer.bedX || b.max[1] - b.min[1] > printer.bedY) return o; // trop grand : pas de correction automatique
        if (b.min[0] < -hx) dx = -hx - b.min[0]; else if (b.max[0] > hx) dx = hx - b.max[0];
        if (b.min[1] < -hy) dy = -hy - b.min[1]; else if (b.max[1] > hy) dy = hy - b.max[1];
        if (!dx && !dy) return o;
        changed = true;
        return shift(o, [dx, dy, 0]);
      });
      return changed ? { ...doc, objects } : null;
    }
    case 'flipNormals': {
      let changed = false;
      const objects = doc.objects.map((o) => {
        if (!ids.has(o.id) || o.kind !== 'mesh') return o;
        changed = true;
        // Nouvelle clé : le cache d'affichage ne doit pas réutiliser l'ancienne géométrie.
        return { ...o, mesh: flipMesh(o.mesh), meshKey: o.meshKey + 'f', source: { ...o.source, watertight: o.source.watertight } };
      });
      return changed ? { ...doc, objects } : null;
    }
    default:
      return null;
  }
}
