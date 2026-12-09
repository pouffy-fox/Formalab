import type { Mesh } from '../core/geometry/mesh';
import { box, lathe, applyMatrix } from '../core/geometry/generators';
import { concatMeshes, meshBBox } from '../core/geometry/mesh';
import type { Mat4 } from '../core/math/mat4';
import { identity, rotationX, rotationY, multiply, translation } from '../core/math/mat4';
import type { Vec3 } from '../core/math/vec3';
import type { ToolMode } from '../core/editor/store';
import type { Pickable } from './picking';

export type Axis = 0 | 1 | 2;
export type HandleId =
  | `move-${'x' | 'y' | 'z'}` | 'move-xy'
  | `rotate-${'x' | 'y' | 'z'}`
  | `scale-${'x' | 'y' | 'z'}` | 'scale-uniform';

export interface Handle {
  id: HandleId;
  axis: Axis | null;
  color: [number, number, number];
  visual: Mesh;
  pickMesh: Mesh;
}

export const AXIS_COLORS: [number, number, number][] = [
  [0.9, 0.28, 0.3],
  [0.19, 0.64, 0.42],
  [0.24, 0.39, 0.87],
];
export const HOVER_COLOR: [number, number, number] = [0.98, 0.78, 0.1];
const AXIS_LETTERS = ['x', 'y', 'z'] as const;

/** Oriente un maillage construit le long de +Z vers l'axe voulu. */
function toAxis(axis: Axis): Mat4 {
  if (axis === 0) return rotationY(Math.PI / 2);
  if (axis === 1) return rotationX(-Math.PI / 2);
  return identity();
}

function rod(r: number, z0: number, z1: number, seg = 16): Mesh {
  return lathe([[0, z0], [r, z0], [r, z1], [0, z1]], seg, false);
}
function cone(r: number, z0: number, z1: number, seg = 20): Mesh {
  return lathe([[0, z0], [r, z0], [0, z1]], seg, false);
}
function ring(R: number, a: number, seg = 96, tubeSeg = 10): Mesh {
  const c: [number, number][] = [];
  for (let i = 0; i < tubeSeg; i++) {
    const t = (i / tubeSeg) * Math.PI * 2;
    c.push([R + a * Math.cos(t), a * Math.sin(t)]);
  }
  return lathe(c, seg, true);
}
function cubeAt(s: number, z: number): Mesh {
  return applyMatrix(box(s, s, s), translation([0, 0, z]));
}

const cache = new Map<ToolMode, Handle[]>();

/** Poignées, en unités « gizmo » (1 ≈ 90 px à l'écran). */
export function getHandles(mode: ToolMode): Handle[] {
  const hit = cache.get(mode);
  if (hit) return hit;
  const handles: Handle[] = [];
  for (const axis of [0, 1, 2] as Axis[]) {
    const m = toAxis(axis);
    const L = AXIS_LETTERS[axis];
    if (mode === 'move') {
      handles.push({
        id: `move-${L}`, axis, color: AXIS_COLORS[axis],
        visual: applyMatrix(concatMeshes([rod(0.022, 0.18, 0.8), cone(0.075, 0.78, 1.05)]), m),
        pickMesh: applyMatrix(rod(0.1, 0.15, 1.1, 8), m),
      });
    } else if (mode === 'rotate') {
      const ringM = axis === 0 ? rotationY(Math.PI / 2) : axis === 1 ? rotationX(Math.PI / 2) : identity();
      handles.push({
        id: `rotate-${L}`, axis, color: AXIS_COLORS[axis],
        visual: applyMatrix(ring(0.9, 0.018), ringM),
        pickMesh: applyMatrix(ring(0.9, 0.09, 48, 6), ringM),
      });
    } else {
      handles.push({
        id: `scale-${L}`, axis, color: AXIS_COLORS[axis],
        visual: applyMatrix(concatMeshes([rod(0.022, 0.18, 0.88), cubeAt(0.12, 0.92)]), m),
        pickMesh: applyMatrix(rod(0.1, 0.15, 1.0, 8), m),
      });
    }
  }
  if (mode === 'move') {
    handles.push({
      id: 'move-xy', axis: null, color: [0.55, 0.6, 0.7],
      visual: applyMatrix(box(0.22, 0.22, 0.01), translation([0.3, 0.3, 0])),
      pickMesh: applyMatrix(box(0.26, 0.26, 0.04), translation([0.3, 0.3, 0])),
    });
  }
  if (mode === 'scale') {
    handles.push({ id: 'scale-uniform', axis: null, color: [0.85, 0.87, 0.9], visual: box(0.16, 0.16, 0.16), pickMesh: box(0.22, 0.22, 0.22) });
  }
  cache.set(mode, handles);
  return handles;
}

export interface GizmoState {
  mode: ToolMode;
  pivot: Vec3;
  /** Rotation appliquée aux poignées (identité = axes du monde). */
  orientation: Mat4;
  /** Facteur mm par unité gizmo (taille constante à l'écran). */
  size: number;
  hover: HandleId | null;
  active: HandleId | null;
}

export function gizmoMatrix(g: GizmoState): Mat4 {
  const s = identity();
  s[0] = s[5] = s[10] = g.size;
  return multiply(translation(g.pivot), multiply(g.orientation, s));
}

export function gizmoPickables(g: GizmoState): Pickable[] {
  const mat = gizmoMatrix(g);
  return getHandles(g.mode).map((h) => ({ id: h.id, mesh: h.pickMesh, matrix: mat, localBBox: meshBBox(h.pickMesh) }));
}
