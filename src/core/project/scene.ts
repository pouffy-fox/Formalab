import type { Mat4 } from '../math/mat4';
import { compose } from '../math/mat4';
import type { BBox, Mesh } from '../geometry/mesh';
import { concatMeshes, emptyBBox, transformedBBox, transformMesh, unionBBox } from '../geometry/mesh';
import { buildShape } from '../geometry/shapes';
import type { SceneObject } from './model';

/** Maillage local (non transformé) d'un objet. */
export function objectLocalMesh(o: SceneObject): Mesh {
  return o.kind === 'mesh' ? o.mesh : buildShape(o.shape, o.params);
}

/** Clé de géométrie (cache d'affichage) : identique pour deux objets au maillage identique. */
export function geometryKey(o: SceneObject): string {
  return o.kind === 'mesh' ? 'mesh:' + o.meshKey : o.shape + JSON.stringify(o.params);
}

export function objectMatrix(o: SceneObject): Mat4 {
  return compose(o.transform.position, o.transform.rotation, o.transform.scale);
}

/** Maillage en coordonnées du plateau (celui qui est exporté). */
export function objectWorldMesh(o: SceneObject): Mesh {
  return transformMesh(objectLocalMesh(o), objectMatrix(o));
}

export function objectWorldBBox(o: SceneObject): BBox {
  return transformedBBox(objectLocalMesh(o), objectMatrix(o));
}

export function objectsBBox(objs: SceneObject[]): BBox {
  return objs.reduce((b, o) => unionBBox(b, objectWorldBBox(o)), emptyBBox());
}

/**
 * Maillage d'export : juxtaposition des objets choisis, transformations appliquées.
 * En phase 1 il n'y a pas de fusion booléenne : des objets qui se chevauchent
 * restent des coques distinctes (non fusionnées : le comportement des slicers n'est pas garanti).
 */
export function exportMesh(objs: SceneObject[]): Mesh {
  return concatMeshes(objs.map(objectWorldMesh));
}
