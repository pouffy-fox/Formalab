import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  LuHouse, LuUndo2, LuRedo2, LuMove3D, LuRotate3D, LuScale3D, LuCopy, LuTrash2, LuArrowDownToLine,
  LuCrosshair, LuGrid3X3, LuMagnet, LuSave, LuDownload, LuCircleHelp, LuFocus, LuBox, LuSquareDashed,
  LuLayers, LuPanelLeft, LuPanelRight, LuHistory, LuSlidersHorizontal, LuRuler, LuFileUp, LuShieldCheck,
} from 'react-icons/lu';
import { EditorStore } from '../../core/editor/store';
import type { ShapeType } from '../../core/geometry/shapes';
import type { ProjectRecord } from '../../core/project/model';
import { exportMesh } from '../../core/project/scene';
import { toAsciiSTL, toBinarySTL } from '../../core/io/stl';
import type { DisplayMode } from '../../viewer/renderer';
import type { ViewName } from '../../viewer/camera';
import { downloadBlob, projects, safeFileName, settings } from '../services';
import { ToolButton, useDialogFocus, useSettings, useUi } from '../components/common';
import { Viewport } from '../components/Viewport';
import { TutorialPanel } from '../components/TutorialPanel';
import { SvgDialog, TechnicalDialog, TextDialog } from '../components/GeneratorDialogs';
import { toOBJ, to3MF } from '../../core/io/formats';
import { objectWorldMesh } from '../../core/project/scene';
import type { MeshObject } from '../../core/project/model';
import { GuidedBanner, GuidedEditDialog } from '../components/GuidedEdit';
import type { CheckReport } from '../components/PrintCheck';
import { PrintCheckPanel, SEVERITY_COLOR } from '../components/PrintCheck';
import type { PrintIssue } from '../../core/print/checks';
import { CancelledError, checkInWorker, importModelInWorker } from '../workerClient';
import { getBooleanAvailability, initBooleans, subscribeBooleans } from '../../core/geometry/booleanService';
import { TUTORIAL_MAP, TutorialRunner } from '../../pedagogy/tutorials';
import type { ViewportApi } from '../components/Viewport';
import { HelpPanel, HistoryPanel, ObjectList, PropertiesPanel, ShapeLibrary } from '../components/Panels';

const AUTOSAVE_MS = 1200;
const VIEW_KEYS: Record<string, ViewName> = { '1': 'front', '2': 'back', '3': 'left', '4': 'right', '5': 'top', '6': 'bottom', '7': 'perspective' };

export function Editor({ projectId, navigate, autoImport = false, tutorialId, initialTab }: { projectId: string; navigate: (h: string) => void; autoImport?: boolean; tutorialId?: string; initialTab?: 'check' }) {
  const ui = useUi();
  const [record, setRecord] = useState<ProjectRecord | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const store = useMemo(() => new EditorStore({ formatVersion: 1, objects: [] }), [projectId]);

  useEffect(() => {
    let alive = true;
    projects.get(projectId).then((res) => {
      if (!alive) return;
      if (!res) { setLoadError('Ce projet est introuvable. Il a peut-être été supprimé définitivement.'); return; }
      if (res.record.deletedAt) { setLoadError('Ce projet est dans la corbeille. Restaure-le depuis « Mes projets » pour le modifier.'); return; }
      store.load(res.record.doc);
      setRecord(res.record);
      res.warnings.forEach((w) => ui.toast(w, 'error'));
    }).catch((e) => setLoadError(String(e?.message ?? e)));
    return () => { alive = false; };
  }, [projectId, store, ui]);

  if (loadError) {
    return (
      <div className="center-message">
        <h2>Impossible d’ouvrir le projet</h2>
        <p>{loadError}</p>
        <button type="button" className="btn primary" onClick={() => navigate('#/projets')}>Mes projets</button>
      </div>
    );
  }
  if (!record) return <div className="center-message"><div className="spinner" aria-label="Chargement" /><p>Chargement du projet…</p></div>;
  return <EditorInner key={record.id} record={record} store={store} navigate={navigate} autoImport={autoImport} tutorialId={tutorialId} initialTab={initialTab} />;
}

function EditorInner({ record, store, navigate, autoImport, tutorialId, initialTab }: { record: ProjectRecord; store: EditorStore; navigate: (h: string) => void; autoImport: boolean; tutorialId?: string; initialTab?: 'check' }) {
  const ui = useUi();
  const s = useSettings();
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const [name, setName] = useState(record.name);
  const [api, setApi] = useState<ViewportApi | null>(null);
  const [displayMode, setDisplayMode] = useState<DisplayMode>('solid');
  const [tab, setTab] = useState<'props' | 'objects' | 'history' | 'check'>(initialTab ?? 'props');
  const [helpTopic, setHelpTopic] = useState('welcome');
  const [status, setStatus] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<{ kind: 'saved' | 'pending' | 'saving' | 'error'; at?: number; msg?: string }>({ kind: 'saved', at: record.updatedAt });
  const [leftOpen, setLeftOpen] = useState(() => window.innerWidth > 900);
  const [rightOpen, setRightOpen] = useState(() => window.innerWidth > 900);
  const [exportOpen, setExportOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const savedRevision = useRef(state.revision);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const apiRef = useRef<ViewportApi | null>(null);
  apiRef.current = api;

  const help = useCallback((k: string) => { if (settings.get().autoExplain) setHelpTopic(k); }, []);

  // ---------- Tutoriel interactif (phase 3) ----------
  const [tutoActive, setTutoActive] = useState(!!tutorialId && !!TUTORIAL_MAP[tutorialId]);
  const runner = useMemo(() => {
    const t = tutorialId ? TUTORIAL_MAP[tutorialId] : undefined;
    if (!t) return null;
    const prog = settings.get().tutorials[t.id];
    const r = new TutorialRunner(t, store.getState(), prog && prog.projectId === record.id && !prog.done ? prog.step : 0);
    r.onProgress = (step, done) => settings.update({ tutorials: { ...settings.get().tutorials, [t.id]: { step, done, projectId: record.id, updatedAt: Date.now() } } });
    return r;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => (runner ? store.subscribe(() => { runner.update(store.getState()); }) : undefined), [runner, store]);
  const leaveTutorial = () => { setTutoActive(false); history.replaceState(null, '', `#/editeur/${encodeURIComponent(record.id)}`); };

  // ---------- Assistant guidé : réouverture et régénération ----------
  const [guidedEdit, setGuidedEdit] = useState<string | null>(null);
  const guidedInst = state.selection.length ? store.guidedOf(state.selection[0]) : null;
  const editingInst = guidedEdit ? state.doc.guided?.find((g) => g.id === guidedEdit) ?? null : null;

  // ---------- Vérification avant impression (phase 4) ----------
  const [report, setReport] = useState<CheckReport | null>(null);
  const [checkBusy, setCheckBusy] = useState(false);
  const [activeIssue, setActiveIssue] = useState<string | null>(null);
  const booleans = useSyncExternalStore(subscribeBooleans, getBooleanAvailability);
  useEffect(() => { initBooleans(); }, []);
  const stale = !!report && report.revision !== state.revision;
  const [busy, setBusy] = useState<{ label: string; progress: number | null; cancel: () => void } | null>(null);
  const runCheck = () => {
    if (checkBusy) return;
    setCheckBusy(true);
    const revision = store.getState().revision;
    const job = checkInWorker(store.getState().doc.objects, settings.activePrinter(), (d, t) => setBusy((b) => (b ? { ...b, progress: t ? d / t : null } : b)));
    setBusy({ label: 'Vérification avant impression…', progress: 0, cancel: job.cancel });
    job.promise.then((r) => {
      setReport({ ...r, revision });
      setActiveIssue(null);
      runner?.emit('checked', store.getState());
    }).catch((e) => {
      if (!(e instanceof CancelledError)) ui.toast('La vérification a échoué : ' + (e as Error).message, 'error');
      else ui.toast('Vérification annulée.', 'info');
    }).finally(() => { setCheckBusy(false); setBusy(null); });
  };
  const focusIssue = (i: PrintIssue) => {
    setActiveIssue(i.id);
    store.select(i.objectIds);
    apiRef.current?.renderer.camera.frame(i.focus, !s.reducedMotion);
    apiRef.current?.renderer.requestRender();
  };
  const fixIssue = async (i: PrintIssue) => {
    const fix = i.fix;
    if (!fix) return;
    if (fix.kind === 'union') {
      if (booleans.state !== 'ready') return;
      try {
        store.select(fix.objectIds);
        await store.booleanSelected('union', booleans.engine);
        ui.toast('Union calculée (fonction encore non validée : vérifie le résultat). Ctrl + Z pour annuler.', 'success');
      } catch (e) { ui.toast((e as Error).message, 'error'); }
    } else if (store.applyFix(fix, settings.activePrinter())) {
      ui.toast(`Correction appliquée : ${fix.label}. Ctrl + Z pour annuler.`, 'success');
    } else {
      ui.toast('Cette correction ne s’applique plus : relance la vérification.', 'error');
    }
    runCheck();
  };
  // Localisation visuelle : les traits du problème choisi (ou de tous les problèmes) s'affichent dans la vue 3D.
  useEffect(() => {
    const r = apiRef.current?.renderer;
    if (!r) return;
    if (tab !== 'check' || !report || stale) { r.setOverlay(null); return; }
    const list = activeIssue ? report.issues.filter((i) => i.id === activeIssue) : report.issues;
    r.setOverlay(list.map((i) => ({ lines: i.lines, color: SEVERITY_COLOR[i.severity] })));
    return () => r.setOverlay(null);
  }, [tab, report, stale, activeIssue, api]);

  // ---------- Sauvegarde ----------
  const save = useCallback(async (manual = false) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const st = store.getState();
    if (!manual && st.revision === savedRevision.current) return;
    const rev = st.revision;
    setSaveState({ kind: 'saving' });
    try {
      const thumb = apiRef.current?.renderer.capture() ?? undefined;
      await projects.saveDoc(record.id, st.doc, thumb);
      savedRevision.current = rev;
      setSaveState({ kind: store.getState().revision === rev ? 'saved' : 'pending', at: Date.now() });
      if (manual) { ui.toast('Projet enregistré.', 'success'); runner?.emit('saved', store.getState()); }
    } catch (e) {
      setSaveState({ kind: 'error', msg: (e as Error).message });
      ui.toast('Échec de la sauvegarde : ' + (e as Error).message, 'error');
    }
  }, [record.id, store, ui, runner]);

  useEffect(() => {
    if (state.interacting || state.revision === savedRevision.current) return;
    setSaveState((p) => (p.kind === 'saving' ? p : { kind: 'pending' }));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => save(), AUTOSAVE_MS);
  }, [state.revision, state.interacting, save]);

  useEffect(() => {
    // Récupération après fermeture accidentelle : on enregistre dès que la page est masquée.
    const flush = () => { if (document.visibilityState === 'hidden') save(); };
    const before = (e: BeforeUnloadEvent) => {
      if (store.getState().revision !== savedRevision.current) { save(); e.preventDefault(); }
    };
    const hide = () => { save(); };
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', hide);
    window.addEventListener('beforeunload', before);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('beforeunload', before);
      save();
    };
  }, [save, store]);

  const rename = async () => {
    const clean = name.trim();
    if (!clean) { setName(record.name); return; }
    await projects.updateMeta(record.id, { name: clean });
    record.name = clean;
  };

  // ---------- Actions ----------
  const add = (t: ShapeType) => {
    store.addShape(t);
    setTab('props');
    if (window.innerWidth <= 900) setLeftOpen(false);
  };
  // ---------- Texte et SVG (phase 5) ----------
  const [gen, setGen] = useState<{ kind: 'text' | 'svg' | 'tech'; edit?: MeshObject; file?: File } | null>(null);

  // ---------- Import STL (Phase 2) ----------
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [importPrompt, setImportPrompt] = useState(false);
  const importFiles = async (files: FileList | File[]) => {
    for (const f of Array.from(files)) {
      if (/\.svg$/i.test(f.name)) { setGen({ kind: 'svg', file: f }); continue; }
      if (!/\.(stl|obj|3mf)$/i.test(f.name)) { ui.toast(`« ${f.name} » n’est pas un format pris en charge. Formats acceptés : STL, OBJ, 3MF (modèles) et SVG (dessin à extruder).`, 'error'); continue; }
      try {
        const buf = await f.arrayBuffer();
        const job = importModelInWorker(f.name, buf);
        setBusy({ label: `Import de « ${f.name} »…`, progress: null, cancel: job.cancel });
        let items;
        try { items = await job.promise; } finally { setBusy(null); }
        for (const { name, result: res } of items) {
          store.addMesh(res.mesh, { name, fileName: f.name, watertight: res.report.isWatertight });
          const dims = res.size.map((v) => v.toFixed(1).replace('.', ',')).join(' × ');
          ui.toast(`« ${name} » importé : ${dims} mm, ${(res.mesh.indices.length / 3).toLocaleString('fr-FR')} triangles.`, 'success');
          res.warnings.forEach((w) => ui.toast(`${name} : ${w}`, 'error'));
        }
        if (items.length > 1) ui.toast('Plusieurs objets importés : leur position relative d’origine n’est pas conservée (chacun est recentré).', 'info');
        setTab('props');
        runner?.emit('imported', store.getState());
      } catch (e) {
        if (e instanceof CancelledError) { ui.toast(`Import de « ${f.name} » annulé.`, 'info'); continue; }
        ui.toast(`Import de « ${f.name} » impossible : ${(e as Error).message}`, 'error');
      }
    }
    if (window.innerWidth <= 900) setLeftOpen(false);
    requestAnimationFrame(() => frame());
  };
  const openImport = () => fileInput.current?.click();
  useEffect(() => {
    if (!autoImport) return;
    help('importStl');
    // Retire le paramètre pour qu'un rechargement ne rouvre pas le sélecteur.
    history.replaceState(null, '', `#/editeur/${encodeURIComponent(record.id)}`);
    // Un navigateur n'ouvre le sélecteur de fichiers qu'après un clic : on affiche donc un vrai bouton.
    setImportPrompt(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const frame = () => {
    const sel = store.selectedObjects;
    api?.controls.frameObjects(sel.length ? sel : state.doc.objects.filter((o) => o.visible));
  };
  const setView = (v: ViewName) => { api?.renderer.camera.setView(v, !s.reducedMotion); api?.renderer.requestRender(); };
  const toggleOrtho = () => { if (!api) return; api.renderer.camera.orthographic = !api.renderer.camera.orthographic; api.renderer.requestRender(); setOrtho(api.renderer.camera.orthographic); };
  const [ortho, setOrtho] = useState(false);

  const doExport = (scope: 'all' | 'selection', format: ExportFormat) => {
    const objs = (scope === 'selection' ? store.selectedObjects : state.doc.objects).filter((o) => o.visible);
    if (!objs.length) { ui.toast(scope === 'selection' ? 'Aucun objet visible sélectionné.' : 'Le projet ne contient aucun objet visible.', 'error'); return; }
    const mesh = exportMesh(objs);
    const base = safeFileName(record.name) + (scope === 'selection' ? '_selection' : '');
    let ext = 'stl';
    if (format === 'binary') downloadBlob(toBinarySTL(mesh), base + '.stl', 'model/stl');
    else if (format === 'ascii') downloadBlob(toAsciiSTL(mesh, base), base + '.stl', 'model/stl');
    else if (format === 'obj') { ext = 'obj'; downloadBlob(new TextEncoder().encode(toOBJ(objs.map((o) => ({ name: o.name, mesh: objectWorldMesh(o) })))).buffer as ArrayBuffer, base + '.obj', 'model/obj'); }
    else { ext = '3mf'; downloadBlob(to3MF(objs.map((o) => ({ name: o.name, mesh: objectWorldMesh(o) })), record.name).buffer as ArrayBuffer, base + '.3mf', 'model/3mf'); }
    setExportOpen(false);
    runner?.emit('exported', store.getState());
    ui.toast(`Fichier ${base}.${ext} exporté (${mesh.indices.length / 3} triangles).`, 'success');
  };

  // ---------- Raccourcis clavier ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tgt = e.target as HTMLElement;
      if (tgt.closest('input, textarea, select, [contenteditable]') || document.querySelector('.modal')) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      const step = settings.get().gridStep * (e.shiftKey ? 10 : 1);
      let handled = true;
      if (mod && k === 'z' && !e.shiftKey) store.undo();
      else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) store.redo();
      else if (mod && k === 's') save(true);
      else if (mod && k === 'd') store.duplicateSelected();
      else if (mod && k === 'c') { const n = store.copy(); if (n) ui.toast(`${n} objet(s) copié(s).`); }
      else if (mod && k === 'v') store.paste();
      else if (mod && k === 'a') store.selectAll();
      else if (mod) handled = false;
      else if (k === 'delete' || k === 'backspace') store.deleteSelected();
      else if (k === 'escape') store.select([]);
      else if (k === 'm') { store.setTool('move'); help('move'); }
      else if (k === 'r') { store.setTool('rotate'); help('rotate'); }
      else if (k === 'e') { store.setTool('scale'); help('scale'); }
      else if (k === 'f') frame();
      else if (k === 'o') toggleOrtho();
      else if (k === 'g') settings.update({ showGrid: !settings.get().showGrid });
      else if (k === 'end') store.dropSelectedToPlate();
      else if (k === '?') setShortcutsOpen(true);
      else if (VIEW_KEYS[e.key]) setView(VIEW_KEYS[e.key]);
      else if (k === 'arrowleft') store.nudgeSelected([-step, 0, 0]);
      else if (k === 'arrowright') store.nudgeSelected([step, 0, 0]);
      else if (k === 'arrowup') store.nudgeSelected([0, step, 0]);
      else if (k === 'arrowdown') store.nudgeSelected([0, -step, 0]);
      else if (k === 'pageup') store.nudgeSelected([0, 0, step]);
      else if (k === 'pagedown') store.nudgeSelected([0, 0, -step]);
      else handled = false;
      if (handled) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const hasSel = state.selection.length > 0;
  const saveLabel = saveState.kind === 'saved'
    ? `Enregistré${saveState.at ? ' à ' + new Date(saveState.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : ''}`
    : saveState.kind === 'saving' ? 'Enregistrement…' : saveState.kind === 'pending' ? 'Modifications non enregistrées' : 'Erreur de sauvegarde';

  return (
    <div className={`editor ${leftOpen ? 'left-open' : ''} ${rightOpen ? 'right-open' : ''}`}>
      <h1 className="sr-only">Éditeur 3D — {record.name}</h1>
      <header className="toolbar" role="toolbar" aria-label="Barre d'outils">
        <div className="tb-group">
          <ToolButton icon={LuHouse} label="Accueil" compact onClick={() => { save(); navigate('#/'); }} />
          <div className="tb-name">
            <input className="project-name" value={name} aria-label="Nom du projet" onChange={(e) => setName(e.target.value)}
              onBlur={rename} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
            <span className={`save-status ${saveState.kind}`} data-testid="save-status" title={saveState.msg}>{saveLabel}</span>
          </div>
        </div>
        <div className="tb-group">
          <ToolButton icon={LuUndo2} label="Annuler" compact disabled={!state.canUndo} onClick={() => store.undo()} onHelp={() => help('undo')} title="Annuler (Ctrl+Z)" testId="undo" />
          <ToolButton icon={LuRedo2} label="Rétablir" compact disabled={!state.canRedo} onClick={() => store.redo()} onHelp={() => help('undo')} title="Rétablir (Ctrl+Y)" testId="redo" />
        </div>
        <div className="tb-group" role="radiogroup" aria-label="Outil de manipulation">
          <ToolButton icon={LuMove3D} label="Déplacer" active={state.tool === 'move'} onClick={() => store.setTool('move')} onHelp={() => help('move')} title="Déplacer (M)" />
          <ToolButton icon={LuRotate3D} label="Tourner" active={state.tool === 'rotate'} onClick={() => store.setTool('rotate')} onHelp={() => help('rotate')} title="Tourner (R)" />
          <ToolButton icon={LuScale3D} label="Échelle" active={state.tool === 'scale'} onClick={() => store.setTool('scale')} onHelp={() => help('scale')} title="Redimensionner (E)" />
        </div>
        <div className="tb-group">
          <ToolButton icon={LuCopy} label="Dupliquer" compact disabled={!hasSel} onClick={() => store.duplicateSelected()} onHelp={() => help('duplicate')} title="Dupliquer (Ctrl+D)" />
          <ToolButton icon={LuArrowDownToLine} label="Poser" compact disabled={!hasSel} onClick={() => store.dropSelectedToPlate()} onHelp={() => help('drop')} title="Poser sur le plateau (Fin)" />
          <ToolButton icon={LuCrosshair} label="Centrer" compact disabled={!hasSel} onClick={() => store.centerSelectedOnPlate()} onHelp={() => help('center')} title="Centrer sur le plateau" />
          <ToolButton icon={LuTrash2} label="Supprimer" compact disabled={!hasSel} onClick={() => store.deleteSelected()} onHelp={() => help('delete')} title="Supprimer (Suppr)" testId="delete" />
        </div>
        <div className="tb-group">
          <ToolButton icon={LuGrid3X3} label="Grille" compact active={s.showGrid} onClick={() => settings.update({ showGrid: !s.showGrid })} onHelp={() => help('view')} title="Afficher la grille (G)" />
          <ToolButton icon={LuMagnet} label="Aimant" compact active={s.snap} onClick={() => settings.update({ snap: !s.snap })} onHelp={() => help('snap')} title="Magnétisme de la grille" />
          <select className="step-select" value={s.gridStep} aria-label="Pas de déplacement" title="Pas de déplacement" onChange={(e) => settings.update({ gridStep: Number(e.target.value) })} onMouseEnter={() => help('snap')}>
            {[0.1, 0.5, 1, 2, 5, 10].map((v) => <option key={v} value={v}>{String(v).replace('.', ',')} mm</option>)}
          </select>
          <ToolButton icon={LuRuler} label="Cotes" compact active={s.showDimensions} onClick={() => settings.update({ showDimensions: !s.showDimensions })} title="Afficher les dimensions de l'objet sélectionné" />
          <ToolButton icon={LuBox} label={ortho ? 'Ortho' : 'Persp.'} compact active={ortho} onClick={toggleOrtho} onHelp={() => help('view')} title="Basculer projection orthographique / perspective (O)" />
          <select className="step-select" value={displayMode} aria-label="Mode d'affichage" title="Mode d'affichage" onChange={(e) => setDisplayMode(e.target.value as DisplayMode)}>
            <option value="solid">Plein</option>
            <option value="transparent">Transparent</option>
            <option value="wireframe">Filaire</option>
          </select>
          <ToolButton icon={LuFocus} label="Recadrer" compact onClick={frame} onHelp={() => help('view')} title="Recentrer la caméra (F)" />
        </div>
        <div className="tb-group tb-end">
          <ToolButton icon={LuSave} label="Enregistrer" compact onClick={() => save(true)} onHelp={() => help('save')} title="Enregistrer (Ctrl+S)" testId="save" />
          <ToolButton icon={LuDownload} label="Exporter" variant="primary" onClick={() => setExportOpen(true)} onHelp={() => help('export')} testId="export-open" />
          <ToolButton icon={LuCircleHelp} label="Aide" compact active={s.helpOpen} onClick={() => settings.update({ helpOpen: !s.helpOpen })} title="Panneau pédagogique" />
        </div>
      </header>

      <aside className="left-panel" aria-label="Bibliothèque de formes">
        <div className="panel-header">
          <h2>Formes</h2>
          <select className="level-select" value={s.level} aria-label="Niveau" title="Niveau d'utilisation (modifiable à tout moment, aucune donnée n'est perdue)"
            onChange={(e) => settings.update({ level: e.target.value as typeof s.level })}>
            <option value="debutant">Débutant</option>
            <option value="intermediaire">Intermédiaire</option>
            <option value="avance">Avancé</option>
          </select>
        </div>
        <ShapeLibrary level={s.level} onAdd={add} onHelp={help} onImport={openImport} onText={() => setGen({ kind: 'text' })} onSvg={() => setGen({ kind: 'svg' })} onTech={() => setGen({ kind: 'tech' })} />
        <input ref={fileInput} type="file" accept=".stl,.obj,.3mf,model/stl,application/sla,model/obj,model/3mf" multiple hidden data-testid="import-input"
          onChange={(e) => { if (e.target.files?.length) importFiles(e.target.files); e.target.value = ''; }} />
      </aside>

      <main className={`center${dragOver ? ' drag-over' : ''}`}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragOver(true); } }}
        onDragLeave={(e) => { if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(false); }}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files.length) importFiles(e.dataTransfer.files); }}>
        {dragOver && <div className="drop-hint" aria-hidden>Dépose ton fichier STL, OBJ, 3MF ou SVG ici</div>}
        <Viewport store={store} displayMode={displayMode} onReady={setApi} onStatus={setStatus} />
        <button type="button" className="panel-toggle left" onClick={() => setLeftOpen((v) => !v)} aria-label="Afficher/masquer les formes" title="Formes">
          <LuPanelLeft size={18} /> <span>Formes</span>
        </button>
        <button type="button" className="panel-toggle right" onClick={() => setRightOpen((v) => !v)} aria-label="Afficher/masquer les propriétés" title="Propriétés">
          <span>Propriétés</span> <LuPanelRight size={18} />
        </button>
        {status && <div className="status-bubble" role="status">{status}</div>}
        {importPrompt && state.doc.objects.length === 0 ? (
          <div className="empty-hint import-prompt">
            <LuFileUp size={28} aria-hidden />
            <p><strong>Importe le modèle à modifier.</strong> Choisis un fichier .stl, .obj ou .3mf sur ton appareil, ou glisse-le sur cette zone.</p>
            <button type="button" className="btn primary" onClick={() => { setImportPrompt(false); openImport(); }} data-testid="import-prompt">Choisir un fichier</button>
          </div>
        ) : state.doc.objects.length === 0 && (
          <div className="empty-hint">
            <LuSquareDashed size={28} aria-hidden />
            <p><strong>Le plateau est vide.</strong> Choisis une forme dans la bibliothèque pour commencer.</p>
          </div>
        )}
        {runner && tutoActive && (
          <TutorialPanel runner={runner} getState={store.getState} onQuit={leaveTutorial} onFinish={leaveTutorial}
            nextTitle="les autres tutoriels" onNext={() => navigate('#/tutoriels')} />
        )}
        {s.helpOpen && !(runner && tutoActive) && <HelpPanel topic={helpTopic} onClose={() => settings.update({ helpOpen: false })} onShortcuts={() => setShortcutsOpen(true)} />}
      </main>

      <aside className="right-panel" aria-label="Propriétés">
        <div className="tabs" role="tablist">
          <button role="tab" type="button" aria-selected={tab === 'props'} onClick={() => setTab('props')}><LuSlidersHorizontal size={16} /> Propriétés</button>
          <button role="tab" type="button" aria-selected={tab === 'objects'} onClick={() => setTab('objects')} data-testid="tab-objects"><LuLayers size={16} /> Objets ({state.doc.objects.length})</button>
          <button role="tab" type="button" aria-selected={tab === 'check'} onClick={() => { setTab('check'); runner?.emit('check-tab', store.getState()); }} data-testid="tab-check"><LuShieldCheck size={16} /> Vérifier</button>
          <button role="tab" type="button" aria-selected={tab === 'history'} onClick={() => setTab('history')} data-testid="tab-history"><LuHistory size={16} /> Historique</button>
        </div>
        <div className="tab-body">
          {guidedInst && tab !== 'check' && <GuidedBanner inst={guidedInst} onOpen={() => setGuidedEdit(guidedInst.id)} />}
          {tab === 'props' && <PropertiesPanel store={store} state={state} level={s.level} onHelp={help} onEditRecipe={(o) => setGen({ kind: o.recipe?.type === 'svg' ? 'svg' : o.recipe?.type === 'technical' ? 'tech' : 'text', edit: o })} />}
          {tab === 'objects' && <ObjectList store={store} state={state} />}
          {tab === 'history' && <HistoryPanel store={store} state={state} />}
          {tab === 'check' && (
            <PrintCheckPanel report={report} stale={stale} busy={checkBusy} printer={settings.activePrinter()} activeId={activeIssue}
              booleanReady={booleans.state === 'ready'} onRun={runCheck} onFocus={focusIssue} onFix={fixIssue} />
          )}
        </div>
      </aside>

      {exportOpen && <ExportDialog report={stale ? null : report} onCheck={() => { setExportOpen(false); setTab('check'); runCheck(); }} hasSelection={hasSel} onClose={() => setExportOpen(false)} onExport={doExport} />}
      {busy && (
        <div className="busy-bar" role="status" aria-live="polite" data-testid="busy-bar">
          <span>{busy.label}</span>
          {busy.progress !== null ? <progress value={busy.progress} max={1} /> : <span className="spinner" aria-hidden />}
          <button type="button" className="btn small" onClick={busy.cancel} data-testid="busy-cancel">Annuler</button>
        </div>
      )}
      {gen?.kind === 'text' && <TextDialog store={store} edit={gen.edit} onClose={() => setGen(null)} onDone={(m) => { setGen(null); setTab('props'); ui.toast(m, 'success'); requestAnimationFrame(() => frame()); }} />}
      {gen?.kind === 'tech' && <TechnicalDialog store={store} edit={gen.edit} clearance={settings.activePrinter().clearance} onClose={() => setGen(null)} onDone={(m) => { setGen(null); setTab('props'); ui.toast(m, 'success'); requestAnimationFrame(() => frame()); }} />}
      {gen?.kind === 'svg' && <SvgDialog store={store} edit={gen.edit} initialFile={gen.file} onClose={() => setGen(null)} onDone={(m) => { setGen(null); setTab('props'); ui.toast(m, 'success'); requestAnimationFrame(() => frame()); }} />}
      {editingInst && <GuidedEditDialog store={store} inst={editingInst} onClose={() => setGuidedEdit(null)} onDone={(m) => { setGuidedEdit(null); ui.toast(m, 'success'); }} />}
      {shortcutsOpen && <ShortcutsDialog onClose={() => setShortcutsOpen(false)} />}
    </div>
  );
}

type ExportFormat = 'binary' | 'ascii' | 'obj' | '3mf';

function ExportDialog({ report, onCheck, hasSelection, onClose, onExport }: { report: CheckReport | null; onCheck: () => void; hasSelection: boolean; onClose: () => void; onExport: (s: 'all' | 'selection', f: ExportFormat) => void }) {
  const [scope, setScope] = useState<'all' | 'selection'>(hasSelection ? 'selection' : 'all');
  const [format, setFormat] = useState<ExportFormat>('binary');
  const dlgRef = useDialogFocus<HTMLDivElement>(onClose);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dlgRef} tabIndex={-1} className="modal" role="dialog" aria-modal="true" aria-labelledby="exp-title">
        <h2 id="exp-title">Exporter le modèle</h2>
        <fieldset className="radio-group">
          <legend>Que veux-tu exporter ?</legend>
          <label><input type="radio" checked={scope === 'all'} onChange={() => setScope('all')} /> Tout le projet (objets visibles)</label>
          <label><input type="radio" checked={scope === 'selection'} disabled={!hasSelection} onChange={() => setScope('selection')} /> Uniquement la sélection</label>
        </fieldset>
        <fieldset className="radio-group">
          <legend>Format</legend>
          <label><input type="radio" checked={format === 'binary'} onChange={() => setFormat('binary')} /> STL binaire <span className="muted">(conseillé, plus léger)</span></label>
          <label><input type="radio" checked={format === 'ascii'} onChange={() => setFormat('ascii')} /> STL ASCII <span className="muted">(texte lisible)</span></label>
          <label><input type="radio" checked={format === '3mf'} onChange={() => setFormat('3mf')} data-testid="fmt-3mf" /> 3MF <span className="muted">(un objet par forme, en mm ; non testé dans un slicer réel)</span></label>
          <label><input type="radio" checked={format === 'obj'} onChange={() => setFormat('obj')} data-testid="fmt-obj" /> OBJ <span className="muted">(texte, pour d’autres logiciels 3D ; non testé dans un slicer réel)</span></label>
        </fieldset>
        <div className="modal-body small">
          <p>Unités : millimètres, axe Z vers le haut (convention attendue par OrcaSlicer, Cura, PrusaSlicer et Elegoo Cura). Pour imprimer, le STL reste le format le plus sûr.</p>
          <p>Les objets qui se chevauchent restent des volumes séparés dans le fichier : ils ne sont <strong>pas fusionnés</strong>. Certains slicers les combinent correctement, d’autres non : contrôle l’aperçu des couches.</p>
          {report ? (
            <p data-testid="export-check-summary">Dernière vérification avant impression : <strong>{report.summary.errors} erreur(s)</strong>, {report.summary.warnings} avertissement(s). {report.summary.errors > 0 ? 'Consulte l’onglet « Vérifier » avant d’imprimer. ' : ''}Cela ne garantit pas que l’objet soit imprimable.</p>
          ) : (
            <p>Tu n’as pas encore vérifié ce projet à jour. <button type="button" className="link-btn" onClick={onCheck} data-testid="export-run-check">Lancer la vérification avant impression</button></p>
          )}
          <p>Ce fichier ne remplace pas ton projet : garde le projet FormaLab pour pouvoir le modifier.</p>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>Annuler</button>
          <button type="button" className="btn primary" autoFocus data-testid="export-confirm" onClick={() => onExport(scope, format)}>Télécharger le fichier</button>
        </div>
      </div>
    </div>
  );
}

const SHORTCUTS: [string, string][] = [
  ['Ctrl + Z / Ctrl + Y', 'Annuler / Rétablir'], ['Ctrl + S', 'Enregistrer'], ['Ctrl + D', 'Dupliquer'],
  ['Ctrl + C / Ctrl + V', 'Copier / Coller'], ['Ctrl + A', 'Tout sélectionner'], ['Suppr', 'Supprimer'],
  ['Échap', 'Désélectionner'], ['M / R / E', 'Déplacer / Tourner / Échelle'], ['Flèches', 'Déplacer de 1 pas (Maj : ×10)'],
  ['Page haut / bas', 'Monter / descendre'], ['Fin', 'Poser sur le plateau'], ['F', 'Recadrer la vue'],
  ['1 à 6', 'Face, arrière, gauche, droite, dessus, dessous'], ['7', 'Perspective'], ['O', 'Orthographique / perspective'],
  ['G', 'Grille'], ['Clic sur le fond + glisser', 'Tourner la vue'], ['Clic droit ou Maj + glisser', 'Déplacer la vue'],
  ['Molette / pincement', 'Zoom'], ['Double-clic', 'Recadrer sur un objet'], ['Maj + clic', 'Ajouter à la sélection'],
  ['Alt pendant un glisser', 'Désactiver le magnétisme'],
];

function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const dlgRef = useDialogFocus<HTMLDivElement>(onClose);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dlgRef} tabIndex={-1} className="modal wide" role="dialog" aria-modal="true" aria-labelledby="sc-title">
        <h2 id="sc-title">Raccourcis clavier et souris</h2>
        <table className="shortcuts"><tbody>
          {SHORTCUTS.map(([k, v]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{v}</td></tr>)}
        </tbody></table>
        <div className="modal-actions"><button type="button" className="btn primary" autoFocus onClick={onClose}>Fermer</button></div>
      </div>
    </div>
  );
}
