import type { Vec3 } from '../core/math/vec3';
import { DEG, add, scale, sub, normalize, cross } from '../core/math/vec3';
import type { Mat4 } from '../core/math/mat4';
import { invert, lookAt, multiply, orthographic, perspective, transformPoint } from '../core/math/mat4';
import type { BBox } from '../core/geometry/mesh';
import { bboxCenter, bboxSize, isEmptyBBox } from '../core/geometry/mesh';

export type ViewName = 'perspective' | 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right';

/** Orientation (lacet, tangage) en degrés de chaque vue prédéfinie. Repère : Z vers le haut, face = vue depuis -Y. */
export const VIEWS: Record<ViewName, { yaw: number; pitch: number; label: string }> = {
  perspective: { yaw: -55, pitch: 28, label: 'Perspective' },
  top: { yaw: -90, pitch: 90, label: 'Dessus' },
  bottom: { yaw: -90, pitch: -90, label: 'Dessous' },
  front: { yaw: -90, pitch: 0, label: 'Face' },
  back: { yaw: 90, pitch: 0, label: 'Arrière' },
  left: { yaw: 180, pitch: 0, label: 'Gauche' },
  right: { yaw: 0, pitch: 0, label: 'Droite' },
};

export interface Ray { origin: Vec3; dir: Vec3 }

/** Caméra orbitale (pivote autour d'une cible). */
export class OrbitCamera {
  target: Vec3 = [0, 0, 0];
  yaw = VIEWS.perspective.yaw * DEG;
  pitch = VIEWS.perspective.pitch * DEG;
  distance = 400;
  orthographic = false;
  fov = 40 * DEG;
  aspect = 1;

  private anim: { from: number[]; to: number[]; t0: number; dur: number } | null = null;

  /** Direction cible → œil. */
  get backward(): Vec3 {
    const cp = Math.cos(this.pitch);
    return [cp * Math.cos(this.yaw), cp * Math.sin(this.yaw), Math.sin(this.pitch)];
  }
  /** Vecteur « haut » non dégénéré, même en vue de dessus. */
  get up(): Vec3 {
    const sp = Math.sin(this.pitch);
    return [-sp * Math.cos(this.yaw), -sp * Math.sin(this.yaw), Math.cos(this.pitch)];
  }
  get right(): Vec3 {
    return normalize(cross(scale(this.backward, -1), this.up));
  }
  get eye(): Vec3 {
    return add(this.target, scale(this.backward, this.distance));
  }
  get orthoHalfHeight(): number {
    return this.distance * Math.tan(this.fov / 2);
  }

  view(): Mat4 {
    return lookAt(this.eye, this.target, this.up);
  }
  projection(): Mat4 {
    const far = this.distance * 20 + 5000;
    if (this.orthographic) {
      const h = this.orthoHalfHeight, w = h * this.aspect;
      return orthographic(-w, w, -h, h, -far, far);
    }
    return perspective(this.fov, this.aspect, Math.max(0.05, this.distance / 2000), far);
  }
  viewProjection(): Mat4 {
    return multiply(this.projection(), this.view());
  }

  /** Rayon passant par un point de l'écran en coordonnées normalisées (-1..1). */
  ray(ndcX: number, ndcY: number): Ray {
    const inv = invert(this.viewProjection())!;
    const a = transformPoint(inv, [ndcX, ndcY, -1]);
    const b = transformPoint(inv, [ndcX, ndcY, 1]);
    return { origin: a, dir: normalize(sub(b, a)) };
  }

  /** Taille (mm) d'un pixel à la profondeur de la cible : utile pour le déplacement de vue. */
  worldPerPixel(viewportHeightPx: number): number {
    return (2 * this.orthoHalfHeight) / Math.max(1, viewportHeightPx);
  }

  orbit(dxPx: number, dyPx: number) {
    this.anim = null;
    this.yaw -= dxPx * 0.008;
    this.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, this.pitch + dyPx * 0.008));
  }

  pan(dxPx: number, dyPx: number, viewportHeightPx: number) {
    this.anim = null;
    const k = this.worldPerPixel(viewportHeightPx);
    this.target = add(this.target, add(scale(this.right, -dxPx * k), scale(this.up, dyPx * k)));
  }

  /** Zoom (facteur > 1 = rapprocher) vers un point du monde facultatif. */
  zoom(factor: number, toward?: Vec3) {
    this.anim = null;
    const newDist = Math.max(2, Math.min(20000, this.distance / factor));
    if (toward) {
      const k = 1 - newDist / this.distance;
      this.target = add(this.target, scale(sub(toward, this.target), k));
    }
    this.distance = newDist;
  }

  /** Cadre une boîte englobante. */
  frame(b: BBox, animate = true) {
    if (isEmptyBBox(b)) return;
    const s = bboxSize(b);
    const radius = Math.max(5, Math.hypot(s[0], s[1], s[2]) / 2);
    const dist = radius / Math.sin(this.fov / 2) * 1.15 / Math.min(1, this.aspect);
    this.animateTo({ target: bboxCenter(b), distance: dist }, animate);
  }

  setView(name: ViewName, animate = true) {
    const v = VIEWS[name];
    let yaw = v.yaw * DEG;
    // Chemin le plus court
    while (yaw - this.yaw > Math.PI) yaw -= 2 * Math.PI;
    while (yaw - this.yaw < -Math.PI) yaw += 2 * Math.PI;
    this.animateTo({ yaw, pitch: v.pitch * DEG }, animate);
  }

  animateTo(to: Partial<{ target: Vec3; distance: number; yaw: number; pitch: number }>, animate = true, dur = 350) {
    const from = [this.target[0], this.target[1], this.target[2], this.distance, this.yaw, this.pitch];
    const t = to.target ?? this.target;
    const dest = [t[0], t[1], t[2], to.distance ?? this.distance, to.yaw ?? this.yaw, to.pitch ?? this.pitch];
    if (!animate) {
      this.anim = null;
      this.apply(dest);
      return;
    }
    this.anim = { from, to: dest, t0: performance.now(), dur };
  }

  private apply(v: number[]) {
    this.target = [v[0], v[1], v[2]];
    this.distance = v[3];
    this.yaw = v[4];
    this.pitch = v[5];
  }

  /** Avance l'animation ; renvoie true tant qu'elle est en cours. */
  tick(now: number): boolean {
    if (!this.anim) return false;
    const { from, to, t0, dur } = this.anim;
    const u = Math.min(1, (now - t0) / dur);
    const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    this.apply(from.map((f, i) => f + (to[i] - f) * e));
    if (u >= 1) this.anim = null;
    return true;
  }
}
