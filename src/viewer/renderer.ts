import type { SceneObject } from '../core/project/model';
import { geometryKey, objectLocalMesh, objectMatrix } from '../core/project/scene';
import type { Mesh } from '../core/geometry/mesh';
import { meshBBox, transformedBBox } from '../core/geometry/mesh';
import type { Mat4 } from '../core/math/mat4';
import { det3, identity, invert, toF32, transformPoint } from '../core/math/mat4';
import type { Vec3 } from '../core/math/vec3';
import type { PrinterProfile } from '../core/printers/profiles';
import { OrbitCamera } from './camera';
import type { Ray } from './camera';
import { buildRenderData } from './renderData';
import type { GizmoState, HandleId } from './gizmo';
import { getHandles, gizmoMatrix, gizmoPickables, HOVER_COLOR } from './gizmo';
import type { Pickable, PickHit } from './picking';
import { pick } from './picking';

export type DisplayMode = 'solid' | 'transparent' | 'wireframe';

export interface Environment {
  printer: PrinterProfile;
  showGrid: boolean;
  showAxes: boolean;
  displayMode: DisplayMode;
  dark: boolean;
}

const MESH_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
uniform mat4 uModel, uViewProj;
uniform mat3 uNormalMat;
out vec3 vNormal;
out vec3 vWorld;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vNormal = normalize(uNormalMat * aNormal);
  gl_Position = uViewProj * w;
}`;

const MESH_FS = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vWorld;
uniform vec4 uColor;
uniform vec3 uLightDir;
uniform float uEmissive;
uniform float uMirror;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNormal);
  // Une transformation miroir inverse le sens des triangles : on en tient compte.
  bool front = uMirror > 0.0 ? !gl_FrontFacing : gl_FrontFacing;
  if (!front) n = -n;
  float head = max(dot(n, uLightDir), 0.0);
  float sky = 0.5 + 0.5 * n.z;
  vec3 c = uColor.rgb * (0.30 + 0.55 * head + 0.22 * sky);
  c = mix(c, uColor.rgb, uEmissive);
  outColor = vec4(c, uColor.a);
}`;

const LINE_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=2) in vec4 aColor;
uniform mat4 uModel, uViewProj;
out vec4 vColor;
void main() {
  vColor = aColor;
  gl_Position = uViewProj * uModel * vec4(aPos, 1.0);
}`;

const LINE_FS = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 outColor;
void main() { outColor = vColor; }`;

interface GpuGeometry {
  triVao: WebGLVertexArrayObject;
  triCount: number;
  featVao: WebGLVertexArrayObject;
  featCount: number;
  wireVao: WebGLVertexArrayObject;
  wireCount: number;
  buffers: WebGLBuffer[];
  mesh: Mesh;
  usedFrame: number;
}

interface LineBatch {
  vao: WebGLVertexArrayObject;
  count: number;
  buffers: WebGLBuffer[];
}

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return [0.5, 0.5, 0.5];
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function normalMatrix(m: Mat4): Float32Array {
  const inv = invert(m) ?? identity();
  // transposée de l'inverse (3×3)
  return new Float32Array([inv[0], inv[4], inv[8], inv[1], inv[5], inv[9], inv[2], inv[6], inv[10]]);
}


/**
 * Moteur de visualisation WebGL2 minimal et autonome.
 * Il n'affiche que ce que le noyau géométrique produit : ce que l'on voit
 * est exactement le maillage exporté (mêmes sommets, mêmes transformations).
 */
export class Renderer {
  readonly camera = new OrbitCamera();
  private gl: WebGL2RenderingContext;
  private meshProg: WebGLProgram;
  private lineProg: WebGLProgram;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private geometries = new Map<string, GpuGeometry>();
  private objects: SceneObject[] = [];
  private selection = new Set<string>();
  private hoverId: string | null = null;
  private env: Environment | null = null;
  private envBatch: LineBatch | null = null;
  private plateBatch: { vao: WebGLVertexArrayObject; count: number; buffers: WebGLBuffer[] } | null = null;
  private envKey = '';
  private gizmo: GizmoState | null = null;
  private frame = 0;
  private raf = 0;
  private dirty = true;
  private disposed = false;
  private listeners = new Set<() => void>();
  private resizeObs: ResizeObserver;
  width = 1;
  height = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 n’est pas disponible : mets à jour ton navigateur ou active l’accélération graphique.');
    this.gl = gl;
    this.meshProg = this.program(MESH_VS, MESH_FS);
    this.lineProg = this.program(LINE_VS, LINE_FS);
    for (const n of ['uModel', 'uViewProj', 'uNormalMat', 'uColor', 'uLightDir', 'uEmissive', 'uMirror']) this.u['m_' + n] = gl.getUniformLocation(this.meshProg, n);
    for (const n of ['uModel', 'uViewProj']) this.u['l_' + n] = gl.getUniformLocation(this.lineProg, n);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); });
    this.resizeObs = new ResizeObserver(() => this.requestRender());
    this.resizeObs.observe(canvas);
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  private program(vs: string, fs: string): WebGLProgram {
    const gl = this.gl;
    const mk = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader : ' + gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Programme : ' + gl.getProgramInfoLog(p));
    return p;
  }

  private vao(attrs: { loc: number; data: Float32Array; size: number }[]): { vao: WebGLVertexArrayObject; buffers: WebGLBuffer[] } {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buffers: WebGLBuffer[] = [];
    for (const a of attrs) {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, a.data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(a.loc);
      gl.vertexAttribPointer(a.loc, a.size, gl.FLOAT, false, 0, 0);
      buffers.push(b);
    }
    gl.bindVertexArray(null);
    return { vao, buffers };
  }

  private geometry(key: string, mesh: Mesh): GpuGeometry {
    let g = this.geometries.get(key);
    if (!g) {
      const rd = buildRenderData(mesh);
      const tri = this.vao([{ loc: 0, data: rd.positions, size: 3 }, { loc: 1, data: rd.normals, size: 3 }]);
      const feat = this.vao([{ loc: 0, data: rd.featureEdges, size: 3 }]);
      const wire = this.vao([{ loc: 0, data: rd.wireEdges, size: 3 }]);
      g = {
        triVao: tri.vao, triCount: rd.positions.length / 3,
        featVao: feat.vao, featCount: rd.featureEdges.length / 3,
        wireVao: wire.vao, wireCount: rd.wireEdges.length / 3,
        buffers: [...tri.buffers, ...feat.buffers, ...wire.buffers],
        mesh, usedFrame: this.frame,
      };
      this.geometries.set(key, g);
    }
    return g;
  }

  private freeGeometry(key: string) {
    const g = this.geometries.get(key);
    if (!g) return;
    const gl = this.gl;
    g.buffers.forEach((b) => gl.deleteBuffer(b));
    [g.triVao, g.featVao, g.wireVao].forEach((v) => gl.deleteVertexArray(v));
    this.geometries.delete(key);
  }

  // ---------- API publique ----------
  setScene(objects: SceneObject[], selection: Iterable<string>) {
    this.objects = objects;
    this.selection = new Set(selection);
    // Libère les géométries qui ne sont plus utilisées par aucun objet.
    const keys = new Set(objects.map(geometryKey));
    for (const k of Array.from(this.geometries.keys())) if (!keys.has(k)) this.freeGeometry(k);
    this.requestRender();
  }

  setHover(id: string | null) {
    if (id !== this.hoverId) {
      this.hoverId = id;
      this.requestRender();
    }
  }

  setEnvironment(env: Environment) {
    this.env = env;
    const key = JSON.stringify([env.printer.bedX, env.printer.bedY, env.printer.maxZ, env.showAxes, env.showGrid, env.dark]);
    if (key !== this.envKey) {
      this.envKey = key;
      this.buildEnvironment(env);
    }
    this.requestRender();
  }

  private overlay: { lines: Float32Array; color: [number, number, number, number] }[] = [];
  /** Traits de localisation (vérification avant impression), dessinés par-dessus le modèle. */
  setOverlay(groups: { lines: number[]; color: [number, number, number, number] }[] | null) {
    this.overlay = (groups ?? []).filter((g) => g.lines.length >= 6).map((g) => ({ lines: new Float32Array(g.lines), color: g.color }));
    this.requestRender();
  }

  private drawOverlay(vp: Float32Array) {
    const gl = this.gl;
    gl.useProgram(this.lineProg);
    gl.uniformMatrix4fv(this.u.l_uViewProj, false, vp);
    gl.uniformMatrix4fv(this.u.l_uModel, false, toF32(identity()));
    gl.disable(gl.DEPTH_TEST);
    for (const g of this.overlay) {
      const tmp = this.vao([{ loc: 0, data: g.lines, size: 3 }]);
      gl.vertexAttrib4f(2, g.color[0], g.color[1], g.color[2], g.color[3]);
      gl.bindVertexArray(tmp.vao);
      gl.drawArrays(gl.LINES, 0, g.lines.length / 3);
      gl.bindVertexArray(null);
      tmp.buffers.forEach((b) => gl.deleteBuffer(b));
      gl.deleteVertexArray(tmp.vao);
    }
    gl.enable(gl.DEPTH_TEST);
  }

  setGizmo(g: GizmoState | null) {
    this.gizmo = g;
    this.requestRender();
  }

  /** Taille (mm par unité gizmo) pour un affichage constant d'environ 90 px. */
  gizmoSizeAt(p: Vec3): number {
    const cam = this.camera;
    const depth = cam.orthographic ? cam.distance : Math.max(1, Math.hypot(p[0] - cam.eye[0], p[1] - cam.eye[1], p[2] - cam.eye[2]));
    const worldPerPx = (2 * depth * Math.tan(cam.fov / 2)) / Math.max(1, this.height);
    return worldPerPx * 90;
  }

  onRender(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  requestRender() {
    this.dirty = true;
  }

  rayFromClient(clientX: number, clientY: number): Ray {
    const r = this.canvas.getBoundingClientRect();
    const x = ((clientX - r.left) / r.width) * 2 - 1;
    const y = -(((clientY - r.top) / r.height) * 2 - 1);
    return this.camera.ray(x, y);
  }

  /** Projette un point du monde en pixels CSS relatifs au canvas. */
  project(p: Vec3): { x: number; y: number; visible: boolean } {
    const vp = this.camera.viewProjection();
    const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
    const y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
    const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
    const r = this.canvas.getBoundingClientRect();
    return { x: ((x / w) * 0.5 + 0.5) * r.width, y: (1 - ((y / w) * 0.5 + 0.5)) * r.height, visible: w > 0 };
  }

  pickables(filter?: (o: SceneObject) => boolean): Pickable[] {
    return this.objects
      .filter((o) => o.visible && (!filter || filter(o)))
      .map((o) => {
        const mesh = objectLocalMesh(o);
        return { id: o.id, mesh, matrix: objectMatrix(o), localBBox: meshBBox(mesh) };
      });
  }

  pickObject(ray: Ray): PickHit | null {
    return pick(ray, this.pickables());
  }

  pickGizmo(ray: Ray): HandleId | null {
    if (!this.gizmo) return null;
    const hit = pick(ray, gizmoPickables(this.gizmo));
    return hit ? (hit.id as HandleId) : null;
  }

  // ---------- Environnement (plateau, grille, axes, volume) ----------
  private buildEnvironment(env: Environment) {
    const gl = this.gl;
    if (this.envBatch) { this.envBatch.buffers.forEach((b) => gl.deleteBuffer(b)); gl.deleteVertexArray(this.envBatch.vao); }
    if (this.plateBatch) { this.plateBatch.buffers.forEach((b) => gl.deleteBuffer(b)); gl.deleteVertexArray(this.plateBatch.vao); }
    const { bedX, bedY, maxZ } = env.printer;
    const hx = bedX / 2, hy = bedY / 2;
    const pos: number[] = [], col: number[] = [];
    const line = (a: Vec3, b: Vec3, c: number[]) => { pos.push(...a, ...b); col.push(...c, ...c); };
    const minor = env.dark ? [1, 1, 1, 0.07] : [0, 0, 0, 0.08];
    const major = env.dark ? [1, 1, 1, 0.18] : [0, 0, 0, 0.2];
    const z = 0.02;
    if (env.showGrid) {
      for (let x = 0; x <= hx + 1e-6; x += 10) {
        for (const s of x === 0 ? [1] : [1, -1]) {
          if (x === 0 && env.showAxes) continue;
          line([s * x, -hy, z], [s * x, hy, z], x % 50 === 0 ? major : minor);
        }
      }
      for (let y = 0; y <= hy + 1e-6; y += 10) {
        for (const s of y === 0 ? [1] : [1, -1]) {
          if (y === 0 && env.showAxes) continue;
          line([-hx, s * y, z], [hx, s * y, z], y % 50 === 0 ? major : minor);
        }
      }
    }
    // Contour du plateau et volume d'impression
    const edge = env.dark ? [0.6, 0.7, 0.9, 0.55] : [0.25, 0.35, 0.6, 0.55];
    const vol = env.dark ? [0.6, 0.7, 0.9, 0.16] : [0.25, 0.35, 0.6, 0.18];
    const c = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]];
    for (let i = 0; i < 4; i++) {
      const [ax, ay] = c[i], [bx, by] = c[(i + 1) % 4];
      line([ax, ay, z], [bx, by, z], edge);
      line([ax, ay, maxZ], [bx, by, maxZ], vol);
      line([ax, ay, 0], [ax, ay, maxZ], vol);
    }
    if (env.showAxes) {
      line([-hx, 0, z * 2], [hx, 0, z * 2], [0.9, 0.28, 0.3, 0.9]);
      line([0, -hy, z * 2], [0, hy, z * 2], [0.19, 0.64, 0.42, 0.9]);
      line([0, 0, 0], [0, 0, Math.min(60, maxZ)], [0.24, 0.39, 0.87, 0.9]);
    }
    const lb = this.vao([{ loc: 0, data: new Float32Array(pos), size: 3 }, { loc: 2, data: new Float32Array(col), size: 4 }]);
    this.envBatch = { vao: lb.vao, buffers: lb.buffers, count: pos.length / 3 };
    // Surface du plateau (deux faces, légèrement sous z = 0)
    const pz = -0.05;
    const plate = new Float32Array([-hx, -hy, pz, hx, -hy, pz, hx, hy, pz, -hx, -hy, pz, hx, hy, pz, -hx, hy, pz]);
    const normals = new Float32Array(18).map((_, i) => (i % 3 === 2 ? 1 : 0));
    const pb = this.vao([{ loc: 0, data: plate, size: 3 }, { loc: 1, data: normals, size: 3 }]);
    this.plateBatch = { vao: pb.vao, buffers: pb.buffers, count: 6 };
  }

  // ---------- Rendu ----------
  private resize(): boolean {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (w !== this.canvas.width || h !== this.canvas.height) {
      this.canvas.width = w;
      this.canvas.height = h;
      return true;
    }
    return false;
  }

  private loop(now: number) {
    if (this.disposed) return;
    const animating = this.camera.tick(now);
    if (this.resize() || this.dirty || animating) {
      this.dirty = false;
      this.render();
    }
    this.raf = requestAnimationFrame(this.loop);
  }

  /** Rendu immédiat (utilisé aussi pour les miniatures). */
  render() {
    const gl = this.gl;
    const env = this.env;
    this.frame++;
    if (this.gizmo) this.gizmo.size = this.gizmoSizeAt(this.gizmo.pivot);
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    this.camera.aspect = this.canvas.width / Math.max(1, this.canvas.height);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const bg = env?.dark ? [0.075, 0.085, 0.11] : [0.93, 0.945, 0.965];
    gl.clearColor(bg[0], bg[1], bg[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const vp = toF32(this.camera.viewProjection());
    const back = this.camera.backward;
    const light = [back[0] * 0.8 + this.camera.up[0] * 0.35, back[1] * 0.8 + this.camera.up[1] * 0.35, back[2] * 0.8 + this.camera.up[2] * 0.35];
    const ll = Math.hypot(light[0], light[1], light[2]);
    const id = toF32(identity());

    // Plateau
    gl.useProgram(this.meshProg);
    gl.uniformMatrix4fv(this.u.m_uViewProj, false, vp);
    gl.uniform3f(this.u.m_uLightDir, light[0] / ll, light[1] / ll, light[2] / ll);
    if (this.plateBatch) {
      gl.uniformMatrix4fv(this.u.m_uModel, false, id);
      gl.uniformMatrix3fv(this.u.m_uNormalMat, false, new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]));
      gl.uniform4fv(this.u.m_uColor, env?.dark ? [0.16, 0.18, 0.23, 1] : [0.985, 0.99, 1, 1]);
      gl.uniform1f(this.u.m_uEmissive, 0.85);
      gl.uniform1f(this.u.m_uMirror, 0);
      gl.depthMask(false);
      gl.bindVertexArray(this.plateBatch.vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.plateBatch.count);
      gl.depthMask(true);
    }
    // Grille et axes
    if (this.envBatch) {
      gl.useProgram(this.lineProg);
      gl.uniformMatrix4fv(this.u.l_uViewProj, false, vp);
      gl.uniformMatrix4fv(this.u.l_uModel, false, id);
      gl.depthMask(false);
      gl.bindVertexArray(this.envBatch.vao);
      gl.drawArrays(gl.LINES, 0, this.envBatch.count);
      gl.depthMask(true);
    }

    // Objets
    const mode = env?.displayMode ?? 'solid';
    const visible = this.objects.filter((o) => o.visible);
    const drawObjects = (transparentPass: boolean) => {
      gl.useProgram(this.meshProg);
      for (const o of visible) {
        const g = this.geometry(geometryKey(o), objectLocalMesh(o));
        g.usedFrame = this.frame;
        const m = objectMatrix(o);
        const sel = this.selection.has(o.id);
        const hover = this.hoverId === o.id && !sel;
        const rgb = hexToRgb(o.color);
        const tint = sel ? 0.18 : hover ? 0.1 : 0;
        const color = rgb.map((c) => c + (1 - c) * tint);
        gl.uniformMatrix4fv(this.u.m_uModel, false, toF32(m));
        gl.uniformMatrix3fv(this.u.m_uNormalMat, false, normalMatrix(m));
        gl.uniform1f(this.u.m_uMirror, det3(m) < 0 ? 1 : 0);
        if (mode !== 'wireframe') {
          gl.uniform4f(this.u.m_uColor, color[0], color[1], color[2], transparentPass ? 0.38 : 1);
          gl.uniform1f(this.u.m_uEmissive, 0);
          gl.bindVertexArray(g.triVao);
          if (transparentPass) gl.depthMask(false);
          gl.enable(gl.POLYGON_OFFSET_FILL);
          gl.polygonOffset(1, 1);
          gl.drawArrays(gl.TRIANGLES, 0, g.triCount);
          gl.disable(gl.POLYGON_OFFSET_FILL);
          gl.depthMask(true);
        }
        // Arêtes
        gl.useProgram(this.lineProg);
        gl.uniformMatrix4fv(this.u.l_uViewProj, false, vp);
        gl.uniformMatrix4fv(this.u.l_uModel, false, toF32(m));
        const edgeCol = sel ? [0.15, 0.45, 1, 1] : env?.dark ? [0, 0, 0, 0.55] : [0, 0, 0, 0.35];
        if (mode === 'wireframe') {
          gl.vertexAttrib4f(2, sel ? 0.15 : color[0] * 0.8, sel ? 0.45 : color[1] * 0.8, sel ? 1 : color[2] * 0.8, 1);
          gl.bindVertexArray(g.wireVao);
          gl.drawArrays(gl.LINES, 0, g.wireCount);
        } else {
          gl.vertexAttrib4f(2, edgeCol[0], edgeCol[1], edgeCol[2], edgeCol[3]);
          gl.bindVertexArray(g.featVao);
          gl.drawArrays(gl.LINES, 0, g.featCount);
        }
        gl.useProgram(this.meshProg);
      }
    };
    drawObjects(mode === 'transparent');

    // Boîte englobante de la sélection
    const selObjs = visible.filter((o) => this.selection.has(o.id));
    if (selObjs.length) this.drawSelectionBoxes(selObjs, vp);

    if (this.overlay.length) this.drawOverlay(vp);

    // Gizmo, toujours visible au premier plan
    if (this.gizmo) this.drawGizmo(this.gizmo, vp, light, ll);

    gl.bindVertexArray(null);
    this.listeners.forEach((l) => l());
  }

  private drawSelectionBoxes(objs: SceneObject[], vp: Float32Array) {
    const gl = this.gl;
    const pos: number[] = [];
    for (const o of objs) {
      const b = transformedBBox(objectLocalMesh(o), objectMatrix(o));
      const [x0, y0, z0] = b.min, [x1, y1, z1] = b.max;
      const c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
      for (let i = 0; i < 4; i++) {
        const [ax, ay] = c[i], [bx, by] = c[(i + 1) % 4];
        pos.push(ax, ay, z0, bx, by, z0, ax, ay, z1, bx, by, z1, ax, ay, z0, ax, ay, z1);
      }
    }
    const tmp = this.vao([{ loc: 0, data: new Float32Array(pos), size: 3 }]);
    gl.useProgram(this.lineProg);
    gl.uniformMatrix4fv(this.u.l_uViewProj, false, vp);
    gl.uniformMatrix4fv(this.u.l_uModel, false, toF32(identity()));
    gl.vertexAttrib4f(2, 0.15, 0.45, 1, 0.35);
    gl.bindVertexArray(tmp.vao);
    gl.drawArrays(gl.LINES, 0, pos.length / 3);
    gl.bindVertexArray(null);
    tmp.buffers.forEach((b) => gl.deleteBuffer(b));
    gl.deleteVertexArray(tmp.vao);
  }

  private gizmoGeo = new Map<string, GpuGeometry>();
  private drawGizmo(g: GizmoState, vp: Float32Array, light: number[], ll: number) {
    const gl = this.gl;
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.meshProg);
    gl.uniformMatrix4fv(this.u.m_uViewProj, false, vp);
    gl.uniform3f(this.u.m_uLightDir, light[0] / ll, light[1] / ll, light[2] / ll);
    const m = gizmoMatrix(g);
    gl.uniformMatrix4fv(this.u.m_uModel, false, toF32(m));
    gl.uniformMatrix3fv(this.u.m_uNormalMat, false, normalMatrix(m));
    gl.uniform1f(this.u.m_uMirror, 0);
    for (const h of getHandles(g.mode)) {
      const key = g.mode + h.id;
      let geo = this.gizmoGeo.get(key);
      if (!geo) {
        const rd = buildRenderData(h.visual, 60);
        const tri = this.vao([{ loc: 0, data: rd.positions, size: 3 }, { loc: 1, data: rd.normals, size: 3 }]);
        geo = { triVao: tri.vao, triCount: rd.positions.length / 3, featVao: tri.vao, featCount: 0, wireVao: tri.vao, wireCount: 0, buffers: tri.buffers, mesh: h.visual, usedFrame: 0 };
        this.gizmoGeo.set(key, geo);
      }
      const active = g.active === h.id || (!g.active && g.hover === h.id);
      const dim = g.active && g.active !== h.id;
      const c = active ? HOVER_COLOR : h.color;
      gl.uniform4f(this.u.m_uColor, c[0], c[1], c[2], dim ? 0.25 : 1);
      gl.uniform1f(this.u.m_uEmissive, 0.45);
      gl.bindVertexArray(geo.triVao);
      gl.drawArrays(gl.TRIANGLES, 0, geo.triCount);
    }
  }

  /**
   * Miniature JPEG du projet (vue perspective cadrée sur les objets),
   * sans modifier la vue de l'utilisateur.
   */
  capture(width = 320, height = 240): string | null {
    try {
      const cam = this.camera;
      const saved = { t: cam.target, d: cam.distance, y: cam.yaw, p: cam.pitch, o: cam.orthographic };
      const gz = this.gizmo;
      const sel = this.selection;
      this.gizmo = null;
      this.selection = new Set();
      const vis = this.objects.filter((o) => o.visible);
      if (vis.length) {
        let b = transformedBBox(objectLocalMesh(vis[0]), objectMatrix(vis[0]));
        for (const o of vis.slice(1)) {
          const ob = transformedBBox(objectLocalMesh(o), objectMatrix(o));
          b = { min: [Math.min(b.min[0], ob.min[0]), Math.min(b.min[1], ob.min[1]), Math.min(b.min[2], ob.min[2])], max: [Math.max(b.max[0], ob.max[0]), Math.max(b.max[1], ob.max[1]), Math.max(b.max[2], ob.max[2])] };
        }
        cam.orthographic = false;
        cam.yaw = (-55 * Math.PI) / 180;
        cam.pitch = (28 * Math.PI) / 180;
        cam.frame(b, false);
      }
      this.render();
      const out = document.createElement('canvas');
      out.width = width;
      out.height = height;
      const ctx = out.getContext('2d')!;
      const sw = this.canvas.width, sh = this.canvas.height;
      const scale = Math.max(width / sw, height / sh);
      const dw = sw * scale, dh = sh * scale;
      ctx.drawImage(this.canvas, (width - dw) / 2, (height - dh) / 2, dw, dh);
      Object.assign(cam, { target: saved.t, distance: saved.d, yaw: saved.y, pitch: saved.p, orthographic: saved.o });
      this.gizmo = gz;
      this.selection = sel;
      this.render();
      return out.toDataURL('image/jpeg', 0.82);
    } catch {
      return null;
    }
  }

  worldPoint(p: Vec3, m: Mat4): Vec3 {
    return transformPoint(m, p);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    for (const k of Array.from(this.geometries.keys())) this.freeGeometry(k);
    for (const g of this.gizmoGeo.values()) {
      g.buffers.forEach((b) => this.gl.deleteBuffer(b));
      this.gl.deleteVertexArray(g.triVao);
    }
    this.gizmoGeo.clear();
    this.gl.deleteProgram(this.meshProg);
    this.gl.deleteProgram(this.lineProg);
  }
}
