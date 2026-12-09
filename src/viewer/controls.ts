import type { EditorStore } from '../core/editor/store';
import type { SceneObject, Transform } from '../core/project/model';
import { objectLocalMesh, objectWorldBBox, objectsBBox } from '../core/project/scene';
import { bboxCenter, bboxSize, meshBBox, isEmptyBBox } from '../core/geometry/mesh';
import type { Vec3 } from '../core/math/vec3';
import { add, cross, dot, round, snap, sub } from '../core/math/vec3';
import { eulerDegFromRotation, identity, multiply, rotationAxis, rotationEulerDeg, transformDirection } from '../core/math/mat4';
import type { Renderer } from './renderer';
import type { GizmoState, HandleId } from './gizmo';
import { closestOnAxis, rayPlane } from './picking';

export interface ControlSettings {
  snap: boolean;
  gridStep: number;
  rotationStep: number;
}

type Drag =
  | { kind: 'orbit' | 'pan'; x: number; y: number; moved: boolean; clearOnClick: boolean }
  | { kind: 'pending'; x: number; y: number; hit: Vec3 }
  | { kind: 'body'; planeZ: number; startHit: Vec3; starts: Map<string, Transform> }
  | { kind: 'gizmo'; handle: HandleId; starts: Map<string, Transform>; pivot: Vec3; axis: Vec3; t0: number; v0: Vec3; y0: number; minZ0: number; localSize: Vec3 }
  | { kind: 'pinch'; dist: number; mid: [number, number] };

const AXES: Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const axisIndex = (h: HandleId) => ({ x: 0, y: 1, z: 2 } as Record<string, number>)[h.slice(-1)] ?? -1;

/**
 * Traduit souris / tactile / molette en actions caméra et en opérations sur le store.
 * Clic gauche sur le vide : orbite • clic droit/milieu ou Maj+glisser : déplacer la vue
 * • molette / pincement : zoom • glisser un objet : déplacement sur le plateau.
 */
export class ViewportControls {
  private drag: Drag | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private hoverScheduled = false;
  private lastMove: PointerEvent | null = null;
  private unsub: () => void;
  private altKey = false;

  constructor(
    private renderer: Renderer,
    private store: EditorStore,
    private getSettings: () => ControlSettings,
    private onStatus: (msg: string | null) => void = () => {},
  ) {
    const c = renderer.canvas;
    c.addEventListener('pointerdown', this.onDown);
    c.addEventListener('pointermove', this.onMove);
    c.addEventListener('pointerup', this.onUp);
    c.addEventListener('pointercancel', this.onCancel);
    c.addEventListener('pointerleave', this.onLeave);
    c.addEventListener('wheel', this.onWheel, { passive: false });
    c.addEventListener('dblclick', this.onDblClick);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.style.touchAction = 'none';
    this.unsub = store.subscribe(() => this.syncGizmo());
    this.syncGizmo();
  }

  dispose() {
    const c = this.renderer.canvas;
    c.removeEventListener('pointerdown', this.onDown);
    c.removeEventListener('pointermove', this.onMove);
    c.removeEventListener('pointerup', this.onUp);
    c.removeEventListener('pointercancel', this.onCancel);
    c.removeEventListener('pointerleave', this.onLeave);
    c.removeEventListener('wheel', this.onWheel);
    c.removeEventListener('dblclick', this.onDblClick);
    this.unsub();
  }

  /** Objets sélectionnés manipulables (visibles, non verrouillés). */
  private editable(): SceneObject[] {
    return this.store.selectedObjects.filter((o) => o.visible && !o.locked);
  }

  private gizmoHover: HandleId | null = null;
  private gizmoActive: HandleId | null = null;

  syncGizmo() {
    const objs = this.editable();
    const st = this.store.getState();
    if (!objs.length) {
      this.renderer.setGizmo(null);
      return;
    }
    let mode = st.tool;
    if (objs.length > 1 && mode !== 'move') mode = 'move'; // rotation/échelle : un objet à la fois
    const b = objectsBBox(objs);
    const pivot = objs.length === 1 ? objs[0].transform.position : bboxCenter(b);
    const orientation = mode === 'scale' ? rotationEulerDeg(objs[0].transform.rotation) : identity();
    const g: GizmoState = { mode, pivot, orientation, size: this.renderer.gizmoSizeAt(pivot), hover: this.gizmoHover, active: this.gizmoActive };
    this.renderer.setGizmo(g);
  }

  private snapOn() {
    return this.getSettings().snap && !this.altKey;
  }

  private onDown = (e: PointerEvent) => {
    this.altKey = e.altKey;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.renderer.canvas.setPointerCapture(e.pointerId);
    if (this.pointers.size === 2) {
      // Deuxième doigt : on abandonne le geste en cours au profit du pincement.
      if (this.drag && (this.drag.kind === 'body' || this.drag.kind === 'gizmo')) this.store.cancelInteraction();
      const [a, b] = Array.from(this.pointers.values());
      this.drag = { kind: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), mid: [(a.x + b.x) / 2, (a.y + b.y) / 2] };
      return;
    }
    if (this.pointers.size > 2) return;
    const ray = this.renderer.rayFromClient(e.clientX, e.clientY);
    const panButton = e.button === 1 || e.button === 2 || (e.button === 0 && e.shiftKey && !this.renderer.pickObject(ray));
    if (panButton) {
      this.drag = { kind: 'pan', x: e.clientX, y: e.clientY, moved: false, clearOnClick: false };
      return;
    }
    if (e.button !== 0) return;
    const handle = this.renderer.pickGizmo(ray);
    if (handle) {
      this.startGizmo(handle, e);
      return;
    }
    const hit = this.renderer.pickObject(ray);
    if (hit) {
      const additive = e.shiftKey || e.ctrlKey || e.metaKey;
      const st = this.store.getState();
      if (additive) {
        this.store.select([hit.id], 'toggle');
        this.drag = null;
        return;
      }
      if (!st.selection.includes(hit.id)) this.store.select([hit.id]);
      this.drag = { kind: 'pending', x: e.clientX, y: e.clientY, hit: hit.point };
      return;
    }
    this.drag = { kind: 'orbit', x: e.clientX, y: e.clientY, moved: false, clearOnClick: !(e.shiftKey || e.ctrlKey || e.metaKey) };
  };

  private startGizmo(handle: HandleId, e: PointerEvent) {
    const objs = this.editable();
    if (!objs.length) return;
    const ray = this.renderer.rayFromClient(e.clientX, e.clientY);
    const starts = new Map(objs.map((o) => [o.id, structuredClone(o.transform)]));
    const b = objectsBBox(objs);
    const pivot: Vec3 = objs.length === 1 ? objs[0].transform.position : bboxCenter(b);
    const ai = axisIndex(handle);
    let axis: Vec3 = ai >= 0 ? AXES[ai] : [0, 0, 1];
    if (handle.startsWith('scale') && ai >= 0) axis = transformDirection(rotationEulerDeg(objs[0].transform.rotation), AXES[ai]);
    let t0 = 0;
    let v0: Vec3 = [1, 0, 0];
    if (handle === 'move-xy') {
      const p = rayPlane(ray, pivot, [0, 0, 1]);
      if (!p) return;
      v0 = p;
    } else if (handle.startsWith('rotate')) {
      const p = rayPlane(ray, pivot, axis);
      if (!p) return;
      v0 = sub(p, pivot);
    } else if (handle !== 'scale-uniform') {
      const t = closestOnAxis(ray, pivot, axis);
      if (t === null) return;
      t0 = t;
    }
    const labels: Record<string, string> = { move: 'Déplacement', rotate: 'Rotation', scale: 'Redimensionnement' };
    this.store.beginInteraction(labels[handle.split('-')[0]]);
    this.gizmoActive = handle;
    this.drag = {
      kind: 'gizmo', handle, starts, pivot, axis, t0, v0, y0: e.clientY,
      minZ0: b.min[2], localSize: bboxSize(meshBBox(objectLocalMesh(objs[0]))),
    };
    this.syncGizmo();
  }

  private onMove = (e: PointerEvent) => {
    this.altKey = e.altKey;
    const prev = this.pointers.get(e.pointerId);
    if (prev) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const d = this.drag;
    if (!d) {
      if (e.pointerType === 'mouse') this.scheduleHover(e);
      return;
    }
    const cam = this.renderer.camera;
    if (d.kind === 'pinch') {
      if (this.pointers.size < 2) return;
      const [a, b] = Array.from(this.pointers.values());
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mid: [number, number] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      if (d.dist > 0) cam.zoom(dist / d.dist);
      cam.pan(mid[0] - d.mid[0], mid[1] - d.mid[1], this.renderer.height);
      d.dist = dist;
      d.mid = mid;
      this.afterCameraMove();
      return;
    }
    if (d.kind === 'orbit' || d.kind === 'pan') {
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (Math.abs(dx) + Math.abs(dy) > 0) {
        if (!d.moved && Math.hypot(dx, dy) < 3) return;
        d.moved = true;
        if (d.kind === 'orbit') cam.orbit(dx, dy); else cam.pan(dx, dy, this.renderer.height);
        d.x = e.clientX;
        d.y = e.clientY;
        this.afterCameraMove();
      }
      return;
    }
    if (d.kind === 'pending') {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
      const objs = this.editable();
      if (!objs.length) {
        // Objet verrouillé : on orbite plutôt que de le déplacer.
        this.drag = { kind: 'orbit', x: e.clientX, y: e.clientY, moved: true, clearOnClick: false };
        return;
      }
      this.store.beginInteraction('Déplacement');
      this.drag = { kind: 'body', planeZ: d.hit[2], startHit: d.hit, starts: new Map(objs.map((o) => [o.id, structuredClone(o.transform)])) };
      this.onStatus('Glisse pour déplacer sur le plateau • Alt : sans magnétisme');
      return;
    }
    const ray = this.renderer.rayFromClient(e.clientX, e.clientY);
    const s = this.getSettings();
    const step = s.gridStep;
    if (d.kind === 'body') {
      const p = rayPlane(ray, [0, 0, d.planeZ], [0, 0, 1]);
      if (!p) return;
      let dx = p[0] - d.startHit[0], dy = p[1] - d.startHit[1];
      if (this.snapOn()) { dx = snap(dx, step); dy = snap(dy, step); }
      this.preview(d.starts, (t) => ({ ...t, position: [t.position[0] + dx, t.position[1] + dy, t.position[2]] }));
      this.onStatus(`Déplacement : X ${fmt(dx)} mm, Y ${fmt(dy)} mm`);
      return;
    }
    if (d.kind === 'gizmo') this.dragGizmo(d, ray, e);
  };

  private dragGizmo(d: Extract<Drag, { kind: 'gizmo' }>, ray: ReturnType<Renderer['rayFromClient']>, e: PointerEvent) {
    const s = this.getSettings();
    const h = d.handle;
    if (h === 'move-xy') {
      const p = rayPlane(ray, d.pivot, [0, 0, 1]);
      if (!p) return;
      let dx = p[0] - d.v0[0], dy = p[1] - d.v0[1];
      if (this.snapOn()) { dx = snap(dx, s.gridStep); dy = snap(dy, s.gridStep); }
      this.preview(d.starts, (t) => ({ ...t, position: [t.position[0] + dx, t.position[1] + dy, t.position[2]] }));
      this.onStatus(`Déplacement : X ${fmt(dx)} mm, Y ${fmt(dy)} mm`);
    } else if (h.startsWith('move')) {
      const t = closestOnAxis(ray, d.pivot, d.axis);
      if (t === null) return;
      let delta = t - d.t0;
      if (this.snapOn()) delta = snap(delta, s.gridStep);
      const off: Vec3 = [d.axis[0] * delta, d.axis[1] * delta, d.axis[2] * delta];
      this.preview(d.starts, (tr) => ({ ...tr, position: add(tr.position, off) }));
      this.onStatus(`Déplacement ${h.slice(-1).toUpperCase()} : ${fmt(delta)} mm`);
    } else if (h.startsWith('rotate')) {
      const p = rayPlane(ray, d.pivot, d.axis);
      if (!p) return;
      const v = sub(p, d.pivot);
      let ang = Math.atan2(dot(cross(d.v0, v), d.axis), dot(d.v0, v)) * (180 / Math.PI);
      if (this.snapOn()) ang = snap(ang, s.rotationStep);
      const rot = rotationAxis(d.axis, (ang * Math.PI) / 180);
      this.preview(d.starts, (tr) => ({ ...tr, rotation: eulerDegFromRotation(multiply(rot, rotationEulerDeg(tr.rotation))) }), true, d.minZ0);
      this.onStatus(`Rotation ${h.slice(-1).toUpperCase()} : ${fmt(ang)}°`);
    } else if (h === 'scale-uniform') {
      const f = Math.exp(-(e.clientY - d.y0) * 0.006);
      this.preview(d.starts, (tr) => ({ ...tr, scale: tr.scale.map((v) => round(v * f, 4)) as Vec3 }), true, d.minZ0);
      this.onStatus(`Échelle : ${fmt(f * 100)} %`);
    } else {
      const ai = axisIndex(h);
      const t = closestOnAxis(ray, d.pivot, d.axis);
      if (t === null || Math.abs(d.t0) < 1e-6) return;
      const ratio = t / d.t0;
      const start = d.starts.values().next().value as Transform;
      const base = d.localSize[ai];
      let size = Math.abs(base * start.scale[ai] * ratio);
      if (this.snapOn()) size = snap(size, s.gridStep);
      size = Math.max(0.1, size);
      const ns = (size / base) * Math.sign(start.scale[ai] || 1);
      this.preview(d.starts, (tr) => {
        const sc = [...tr.scale] as Vec3;
        sc[ai] = round(ns, 5);
        return { ...tr, scale: sc };
      }, true, d.minZ0);
      this.onStatus(`Taille ${h.slice(-1).toUpperCase()} : ${fmt(size)} mm`);
    }
  }

  /** Aperçu d'une transformation ; garde éventuellement la base à la même hauteur. */
  private preview(starts: Map<string, Transform>, fn: (t: Transform) => Transform, keepBase = false, minZ0 = 0) {
    const st = this.store.getState();
    const updates = new Map<string, Transform>();
    for (const [id, t] of starts) updates.set(id, fn(t));
    let doc = this.store.withTransforms(st.doc, updates);
    if (keepBase && starts.size === 1) {
      const [id] = starts.keys();
      const o = doc.objects.find((x) => x.id === id)!;
      const b = objectWorldBBox(o);
      if (!isEmptyBBox(b)) {
        const t = updates.get(id)!;
        updates.set(id, { ...t, position: [t.position[0], t.position[1], t.position[2] + (minZ0 - b.min[2])] });
        doc = this.store.withTransforms(st.doc, updates);
      }
    }
    this.store.previewDoc(doc);
  }

  private onUp = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    try { this.renderer.canvas.releasePointerCapture(e.pointerId); } catch { /* déjà relâché */ }
    const d = this.drag;
    if (d?.kind === 'pinch') {
      if (this.pointers.size < 2) this.drag = null;
      return;
    }
    if (d && (d.kind === 'body' || d.kind === 'gizmo')) {
      this.store.endInteraction();
      this.gizmoActive = null;
      this.onStatus(null);
      this.syncGizmo();
    } else if (d && (d.kind === 'orbit' || d.kind === 'pan') && !d.moved && d.clearOnClick) {
      this.store.select([]);
    }
    this.drag = null;
  };

  private onCancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (this.drag && (this.drag.kind === 'body' || this.drag.kind === 'gizmo')) this.store.cancelInteraction();
    this.gizmoActive = null;
    this.drag = null;
    this.onStatus(null);
    this.syncGizmo();
  };

  private onLeave = () => {
    if (!this.drag) {
      this.renderer.setHover(null);
      if (this.gizmoHover) { this.gizmoHover = null; this.syncGizmo(); }
    }
  };

  private scheduleHover(e: PointerEvent) {
    this.lastMove = e;
    if (this.hoverScheduled) return;
    this.hoverScheduled = true;
    requestAnimationFrame(() => {
      this.hoverScheduled = false;
      const ev = this.lastMove;
      if (!ev || this.drag) return;
      const ray = this.renderer.rayFromClient(ev.clientX, ev.clientY);
      const h = this.renderer.pickGizmo(ray);
      if (h !== this.gizmoHover) { this.gizmoHover = h; this.syncGizmo(); }
      const hit = h ? null : this.renderer.pickObject(ray);
      this.renderer.setHover(hit?.id ?? null);
      this.renderer.canvas.style.cursor = h ? 'pointer' : hit ? 'move' : 'grab';
    });
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const ray = this.renderer.rayFromClient(e.clientX, e.clientY);
    const hit = this.renderer.pickObject(ray);
    const toward = hit?.point ?? rayPlane(ray, [0, 0, 0], [0, 0, 1]) ?? undefined;
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    this.renderer.camera.zoom(Math.exp(-dy * 0.0015), toward);
    this.afterCameraMove();
  };

  private onDblClick = (e: MouseEvent) => {
    const hit = this.renderer.pickObject(this.renderer.rayFromClient(e.clientX, e.clientY));
    const objs = hit ? this.store.getState().doc.objects.filter((o) => o.id === hit.id) : this.store.getState().doc.objects.filter((o) => o.visible);
    this.frameObjects(objs);
  };

  frameObjects(objs: SceneObject[]) {
    const b = objectsBBox(objs);
    if (!isEmptyBBox(b)) this.renderer.camera.frame(b);
    this.afterCameraMove();
  }

  private afterCameraMove() {
    this.renderer.requestRender();
  }
}

function fmt(n: number): string {
  return (Math.round(n * 100) / 100).toLocaleString('fr-FR');
}
