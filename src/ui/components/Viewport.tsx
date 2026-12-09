import { useEffect, useRef, useState } from 'react';
import type { EditorStore } from '../../core/editor/store';
import { Renderer } from '../../viewer/renderer';
import type { DisplayMode } from '../../viewer/renderer';
import { ViewportControls } from '../../viewer/controls';
import type { ViewName } from '../../viewer/camera';
import { VIEWS } from '../../viewer/camera';
import { objectWorldBBox } from '../../core/project/scene';
import { bboxSize, isEmptyBBox } from '../../core/geometry/mesh';
import { multiply, scaling } from '../../core/math/mat4';
import type { Mat4 } from '../../core/math/mat4';
import type { Vec3 } from '../../core/math/vec3';
import { isDark, settings } from '../services';
import { useSettings } from './common';

export interface ViewportApi {
  renderer: Renderer;
  controls: ViewportControls;
}

const FACES: { view: ViewName; label: string; U: Vec3; V: Vec3; N: Vec3 }[] = [
  { view: 'top', label: 'Dessus', U: [1, 0, 0], V: [0, -1, 0], N: [0, 0, 1] },
  { view: 'bottom', label: 'Dessous', U: [1, 0, 0], V: [0, 1, 0], N: [0, 0, -1] },
  { view: 'front', label: 'Face', U: [1, 0, 0], V: [0, 0, -1], N: [0, -1, 0] },
  { view: 'back', label: 'Arrière', U: [-1, 0, 0], V: [0, 0, -1], N: [0, 1, 0] },
  { view: 'right', label: 'Droite', U: [0, 1, 0], V: [0, 0, -1], N: [1, 0, 0] },
  { view: 'left', label: 'Gauche', U: [0, -1, 0], V: [0, 0, -1], N: [-1, 0, 0] },
];
const CUBE_HALF = 30;

function faceMatrix(f: (typeof FACES)[number]): Mat4 {
  const m = new Float64Array(16);
  m.set([...f.U, 0], 0);
  m.set([...f.V, 0], 4);
  m.set([...f.N, 0], 8);
  m.set([f.N[0] * CUBE_HALF, f.N[1] * CUBE_HALF, f.N[2] * CUBE_HALF, 1], 12);
  return m;
}

export function Viewport(props: {
  store: EditorStore;
  displayMode: DisplayMode;
  onReady: (api: ViewportApi) => void;
  onStatus: (s: string | null) => void;
}) {
  const { store, displayMode, onReady, onStatus } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cubeRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const dimRefs = useRef<(HTMLDivElement | null)[]>([]);
  const apiRef = useRef<ViewportApi | null>(null);
  const [error, setError] = useState<string | null>(null);
  const s = useSettings();

  useEffect(() => {
    let renderer: Renderer;
    try {
      renderer = new Renderer(canvasRef.current!);
    } catch (e) {
      setError((e as Error).message);
      return;
    }
    const controls = new ViewportControls(renderer, store, () => {
      const v = settings.get();
      return { snap: v.snap, gridStep: v.gridStep, rotationStep: v.rotationStep };
    }, onStatus);
    const sync = () => renderer.setScene(store.getState().doc.objects, store.getState().selection);
    sync();
    const unsub = store.subscribe(sync);
    const p = settings.activePrinter();
    renderer.camera.target = [0, 0, 10];
    renderer.camera.distance = Math.max(p.bedX, p.bedY) * 1.6;

    const offRender = renderer.onRender(() => {
      // Cube d'orientation : même rotation que la caméra.
      const view = renderer.camera.view();
      const rot = new Float64Array(view);
      rot[12] = rot[13] = rot[14] = 0;
      const base = multiply(scaling([1, -1, 1]), rot);
      FACES.forEach((f, i) => {
        const el = cubeRefs.current[i];
        if (el) el.style.transform = `matrix3d(${Array.from(multiply(base, faceMatrix(f))).map((v) => v.toFixed(5)).join(',')})`;
      });
      // Cotes de l'objet sélectionné
      const sel = store.selectedObjects;
      const show = settings.get().showDimensions && sel.length === 1 && sel[0].visible;
      const els = dimRefs.current;
      if (!show) {
        els.forEach((el) => el && (el.style.display = 'none'));
        return;
      }
      const b = objectWorldBBox(sel[0]);
      if (isEmptyBBox(b)) return;
      const size = bboxSize(b);
      const pts: Vec3[] = [
        [(b.min[0] + b.max[0]) / 2, b.min[1], b.min[2]],
        [b.max[0], (b.min[1] + b.max[1]) / 2, b.min[2]],
        [b.max[0], b.min[1], (b.min[2] + b.max[2]) / 2],
      ];
      pts.forEach((pt, i) => {
        const el = els[i];
        if (!el) return;
        const pr = renderer.project(pt);
        el.style.display = pr.visible ? 'block' : 'none';
        el.style.transform = `translate(${pr.x.toFixed(1)}px, ${pr.y.toFixed(1)}px) translate(-50%, -50%)`;
        el.textContent = `${'XYZ'[i]} ${(Math.round(size[i] * 100) / 100).toLocaleString('fr-FR')} mm`;
      });
    });

    apiRef.current = { renderer, controls };
    // Point d'accès pour les tests automatisés (lecture seule, sans effet sur l'application).
    (window as unknown as { __formalab?: unknown }).__formalab = { renderer, store, controls };
    onReady(apiRef.current);
    return () => {
      offRender();
      unsub();
      controls.dispose();
      renderer.dispose();
      apiRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store]);

  useEffect(() => {
    apiRef.current?.renderer.setEnvironment({
      printer: settings.activePrinter(),
      showGrid: s.showGrid,
      showAxes: s.showAxes,
      displayMode,
      dark: isDark(s),
    });
  }, [s, displayMode]);

  const setView = (v: ViewName) => {
    apiRef.current?.renderer.camera.setView(v, !s.reducedMotion);
    apiRef.current?.renderer.requestRender();
  };

  if (error) {
    return (
      <div className="viewport-error" role="alert">
        <h2>Affichage 3D indisponible</h2>
        <p>{error}</p>
        <p>Tes projets restent enregistrés. Essaie un autre navigateur récent (Chrome, Edge, Firefox, Safari 15+).</p>
      </div>
    );
  }

  return (
    <div className="viewport">
      <canvas ref={canvasRef} className="viewport-canvas" data-testid="viewport" aria-label="Zone de travail 3D" tabIndex={0} />
      <div className="dim-layer" aria-hidden>
        {[0, 1, 2].map((i) => <div key={i} className={`dim-label axis-${i}`} ref={(el) => { dimRefs.current[i] = el; }} />)}
      </div>
      <div className="view-cube-wrap" aria-label="Cube d'orientation">
        <div className="view-cube">
          {FACES.map((f, i) => (
            <button key={f.view} type="button" className="cube-face" title={`Vue ${f.label.toLowerCase()}`}
              ref={(el) => { cubeRefs.current[i] = el; }} onClick={() => setView(f.view)}>
              {f.label}
            </button>
          ))}
        </div>
        <button type="button" className="cube-home" onClick={() => setView('perspective')} title="Vue en perspective (7)">
          {VIEWS.perspective.label}
        </button>
      </div>
    </div>
  );
}
