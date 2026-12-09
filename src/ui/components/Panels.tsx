import { useState, useSyncExternalStore } from 'react';
import type { ComponentType } from 'react';
import {
  LuBox, LuSquare, LuCircle, LuCylinder, LuCone, LuPyramid, LuTriangle, LuTorus, LuCircleDot,
  LuPill, LuHexagon, LuStar, LuHeart, LuArrowRight, LuEye, LuEyeOff, LuLock, LuLockOpen,
  LuArrowDownToLine, LuCrosshair, LuCopy, LuTrash2, LuInfo, LuX, LuRotateCcw, LuKeyboard, LuFlipHorizontal2, LuFileBox, LuFileUp, LuBookOpen, LuType, LuPenTool, LuWrench,
} from 'react-icons/lu';
import type { EditorState, EditorStore } from '../../core/editor/store';
import type { Level, ShapeType } from '../../core/geometry/shapes';
import { SHAPES, SHAPE_MAP, levelAllows } from '../../core/geometry/shapes';
import { PALETTE } from '../../core/project/model';
import type { MeshObject, PrimitiveObject } from '../../core/project/model';
import { objectWorldBBox } from '../../core/project/scene';
import { bboxSize, meshBBox } from '../../core/geometry/mesh';
import type { Vec3 } from '../../core/math/vec3';
import { TOOL_HELP } from '../../pedagogy/help';
import { NumberField, ToolButton, useUi } from './common';
import { BOOLEAN_LABELS } from '../../core/geometry/boolean';
import type { BooleanOp } from '../../core/geometry/boolean';
import { getBooleanAvailability, initBooleans, subscribeBooleans } from '../../core/geometry/booleanService';

type IconType = ComponentType<{ size?: number; 'aria-hidden'?: boolean }>;

export const SHAPE_ICONS: Record<ShapeType, IconType> = {
  cube: LuBox, box: LuSquare, roundedBox: LuSquare, sphere: LuCircle, hemisphere: LuCircle, cylinder: LuCylinder,
  cone: LuCone, pyramid: LuPyramid, prism: LuTriangle, torus: LuTorus, tube: LuCircleDot, ring: LuCircleDot,
  capsule: LuPill, polygon: LuHexagon, star: LuStar, heart: LuHeart, arrow: LuArrowRight,
};

const CATEGORIES: { id: 'base' | 'arrondies' | 'decoratives'; label: string }[] = [
  { id: 'base', label: 'Formes de base' },
  { id: 'arrondies', label: 'Formes arrondies' },
  { id: 'decoratives', label: 'Décoratives' },
];

export function ShapeLibrary({ level, onAdd, onHelp, onImport, onText, onSvg, onTech }: { level: Level; onAdd: (t: ShapeType) => void; onHelp: (k: string) => void; onImport: () => void; onText: () => void; onSvg: () => void; onTech: () => void }) {
  const hidden = SHAPES.filter((s) => !levelAllows(level, s.level)).length;
  return (
    <div className="shape-library" onMouseEnter={() => onHelp('addShape')}>
      <button type="button" className="btn import-btn" onClick={onImport} onMouseEnter={() => onHelp('importStl')} data-testid="import-stl">
        <LuFileUp size={18} aria-hidden /> Importer STL, OBJ ou 3MF
      </button>
      <div className="btn-row gen-buttons">
        <button type="button" className="btn" onClick={onText} onMouseEnter={() => onHelp('text')} data-testid="add-text"><LuType size={16} aria-hidden /> Texte en relief</button>
        <button type="button" className="btn" onClick={onSvg} onMouseEnter={() => onHelp('svg')} data-testid="add-svg"><LuPenTool size={16} aria-hidden /> Importer un SVG</button>
        <button type="button" className="btn" onClick={onTech} onMouseEnter={() => onHelp('technical')} data-testid="add-tech"><LuWrench size={16} aria-hidden /> Éléments techniques</button>
      </div>
      {CATEGORIES.map((c) => {
        const list = SHAPES.filter((s) => s.category === c.id && levelAllows(level, s.level));
        if (!list.length) return null;
        return (
          <section key={c.id}>
            <h3 className="panel-subtitle">{c.label}</h3>
            <div className="shape-grid">
              {list.map((s) => {
                const Icon = SHAPE_ICONS[s.type];
                return (
                  <button key={s.type} type="button" className="shape-tile" onClick={() => onAdd(s.type)}
                    title={s.description} data-testid={`add-${s.type}`}>
                    <Icon size={26} aria-hidden />
                    <span>{s.label}</span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
      {hidden > 0 && <p className="hint">{hidden} forme(s) supplémentaire(s) au niveau intermédiaire.</p>}
      <p className="hint muted">Astuce : tu peux aussi glisser un fichier .stl sur la zone 3D. Texte, profils 2D et éléments techniques : phases suivantes.</p>
    </div>
  );
}

function Vec3Fields(props: { label: string; value: Vec3; unit: string; step: number; onCommit: (v: Vec3) => void; disabled?: boolean; testPrefix: string; min?: number; max?: number }) {
  const { label, value, unit, step, onCommit, disabled, testPrefix, min, max } = props;
  return (
    <fieldset className="vec3">
      <legend>{label}</legend>
      {(['X', 'Y', 'Z'] as const).map((a, i) => (
        <NumberField key={a} label={a} value={value[i]} unit={unit} step={step} disabled={disabled} min={min} max={max}
          testId={`${testPrefix}-${a.toLowerCase()}`}
          onCommit={(v) => { const n = [...value] as Vec3; n[i] = v; onCommit(n); }} />
      ))}
    </fieldset>
  );
}

export function PropertiesPanel({ store, state, level, onHelp, onEditRecipe }: { store: EditorStore; state: EditorState; level: Level; onHelp: (k: string) => void; onEditRecipe: (o: MeshObject) => void }) {
  const sel = store.selectedObjects;
  if (!sel.length) {
    return (
      <div className="empty-panel">
        <LuInfo size={22} aria-hidden />
        <p>Aucun objet sélectionné.</p>
        <p className="muted">Clique sur un objet dans la zone 3D ou dans l’onglet « Objets » pour afficher ses propriétés.</p>
      </div>
    );
  }
  if (sel.length > 1) {
    return (
      <div className="props">
        <p className="props-title">{sel.length} objets sélectionnés</p>
        <p className="muted small">Déplace-les ensemble avec les flèches ou en glissant. La rotation et l’échelle se font objet par objet.</p>
        <div className="btn-row">
          <ToolButton icon={LuCopy} label="Dupliquer" onClick={() => store.duplicateSelected()} />
          <ToolButton icon={LuArrowDownToLine} label="Poser" onClick={() => store.dropSelectedToPlate()} />
          <ToolButton icon={LuCrosshair} label="Centrer" onClick={() => store.centerSelectedOnPlate()} />
          <ToolButton icon={LuTrash2} label="Supprimer" variant="danger" onClick={() => store.deleteSelected()} />
        </div>
        <BooleanTools store={store} onHelp={onHelp} />
        <AlignTools store={store} count={sel.length} onHelp={onHelp} />
        <MirrorTools store={store} onHelp={onHelp} />
        <ColorPicker value={sel[0].color} onPick={(c) => store.setColor(sel.map((o) => o.id), c)} />
      </div>
    );
  }
  if (sel[0].kind === 'mesh') return <MeshProps key={sel[0].id} o={sel[0]} store={store} onHelp={onHelp} onEditRecipe={onEditRecipe} revision={state.revision} />;
  return <SingleProps key={sel[0].id} o={sel[0]} store={store} level={level} onHelp={onHelp} revision={state.revision} />;
}

function ColorPicker({ value, onPick }: { value: string; onPick: (c: string) => void }) {
  return (
    <fieldset className="colors">
      <legend>Couleur (affichage uniquement)</legend>
      <div className="swatches">
        {PALETTE.map((c) => (
          <button key={c} type="button" className={`swatch ${c === value ? 'active' : ''}`} style={{ background: c }}
            aria-label={`Couleur ${c}`} onClick={() => onPick(c)} />
        ))}
        <input type="color" value={value} onChange={(e) => onPick(e.target.value)} aria-label="Autre couleur" />
      </div>
    </fieldset>
  );
}

const AXES = ['X', 'Y', 'Z'] as const;

function BooleanTools({ store, onHelp }: { store: EditorStore; onHelp: (k: string) => void }) {
  const ui = useUi();
  const av = useSyncExternalStore(subscribeBooleans, getBooleanAvailability);
  const [busy, setBusy] = useState(false);
  initBooleans();
  const ready = av.state === 'ready' && !busy;
  const run = async (op: BooleanOp) => {
    if (av.state !== 'ready') return;
    setBusy(true);
    try {
      await store.booleanSelected(op, av.engine);
      ui.toast(`${BOOLEAN_LABELS[op]} réussie : un seul solide fermé a remplacé la sélection (annulable avec Ctrl + Z).`, 'success');
    } catch (e) {
      ui.toast((e as Error).message, 'error');
    } finally { setBusy(false); }
  };
  const ops: [BooleanOp, string, string][] = [
    ['union', 'Union', 'Fusionne les objets en un seul solide.'],
    ['subtract', 'Soustraire', 'Retire les objets suivants du premier objet sélectionné (pour percer ou creuser).'],
    ['intersect', 'Intersection', 'Garde uniquement la partie commune.'],
  ];
  return (
    <fieldset onMouseEnter={() => onHelp('boolean')} data-testid="boolean-tools" data-status={av.state}>
      <legend>Combiner les objets</legend>
      <div className="btn-row">
        {ops.map(([op, label, title]) => (
          <button key={op} type="button" className="btn small" disabled={!ready} title={ready ? title : undefined} data-testid={`bool-${op}`} onClick={() => run(op)}>{label}</button>
        ))}
      </div>
      {av.state === 'loading' && <p className="muted small">Chargement du moteur de calcul…</p>}
      {av.state === 'unavailable' && <p className="notice small warn-text">Indisponible dans cette version : {av.reason}</p>}
      {busy && <p className="muted small">Calcul en cours…</p>}
    </fieldset>
  );
}

function MirrorTools({ store, onHelp }: { store: EditorStore; onHelp: (k: string) => void }) {
  return (
    <fieldset onMouseEnter={() => onHelp('mirror')}>
      <legend>Symétrie (miroir)</legend>
      <div className="btn-row">
        {AXES.map((a, i) => (
          <button key={a} type="button" className="btn small" data-testid={`mirror-${a.toLowerCase()}`} onClick={() => store.mirrorSelected(i as 0 | 1 | 2)}>
            <LuFlipHorizontal2 size={15} aria-hidden /> Selon {a}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function AlignTools({ store, count, onHelp }: { store: EditorStore; count: number; onHelp: (k: string) => void }) {
  const names: [string, string, string][] = [['Gauche', 'Centre', 'Droite'], ['Avant', 'Centre', 'Arrière'], ['Bas', 'Centre', 'Haut']];
  return (
    <fieldset onMouseEnter={() => onHelp('align')}>
      <legend>Aligner la sélection</legend>
      <table className="align-table"><tbody>
        {AXES.map((a, i) => (
          <tr key={a}>
            <th scope="row">{a}</th>
            {(['min', 'center', 'max'] as const).map((m, j) => (
              <td key={m}><button type="button" className="btn small" data-testid={`align-${a.toLowerCase()}-${m}`}
                onClick={() => store.alignSelected(i as 0 | 1 | 2, m)}>{names[i][j]}</button></td>
            ))}
            <td><button type="button" className="btn small" disabled={count < 3} title={count < 3 ? 'Sélectionne au moins 3 objets' : `Espacer régulièrement selon ${a}`}
              onClick={() => store.distributeSelected(i as 0 | 1 | 2)}>Répartir</button></td>
          </tr>
        ))}
      </tbody></table>
    </fieldset>
  );
}

function MeshProps({ o, store, onHelp, onEditRecipe }: { o: MeshObject; store: EditorStore; onHelp: (k: string) => void; onEditRecipe: (o: MeshObject) => void; revision: number }) {
  const local = bboxSize(meshBBox(o.mesh));
  const t = o.transform;
  // Taille selon les axes propres de l'objet (avant rotation), cohérente avec l'échelle modifiée.
  const size = local.map((v, i) => v * Math.abs(t.scale[i])) as Vec3;
  const [name, setName] = useState(o.name);
  const [keepRatio, setKeepRatio] = useState(true);
  const setSize = (axis: number, mm: number) => {
    const base = local[axis] || 1;
    const k = mm / (base * Math.abs(t.scale[axis] || 1));
    const sc = t.scale.map((v, i) => (keepRatio || i === axis ? v * k : v)) as Vec3;
    store.updateTransform(o.id, { scale: sc }, 'Taille');
  };
  return (
    <div className="props" data-testid="properties">
      <label className="text-field">
        <span>Nom</span>
        <input className="text-input" value={name} onChange={(e) => setName(e.target.value)}
          onBlur={() => store.rename(o.id, name)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      </label>
      {o.recipe?.type === 'boolean' && <BooleanRecipeBanner o={o} store={store} />}
      {o.recipe && o.recipe.type !== 'boolean' && (
        <div className="notice small" data-testid="recipe-banner">
          <p><strong>{o.recipe.type === 'text' ? `Texte « ${o.recipe.text.split('\n')[0].slice(0, 24)} »` : o.recipe.type === 'svg' ? 'Profil SVG extrudé' : 'Élément technique'}</strong> — modifiable : position, rotation et échelle sont conservées.</p>
          <button type="button" className="btn small" disabled={o.locked} onClick={() => onEditRecipe(o)} data-testid="edit-recipe">{o.recipe.type === 'text' ? 'Modifier le texte' : o.recipe.type === 'svg' ? 'Modifier l’extrusion' : 'Modifier les cotes'}</button>
        </div>
      )}
      <div className="notice small" onMouseEnter={() => onHelp('importStl')}>
        <p><strong>{o.recipe ? 'Maillage généré' : 'Modèle importé'}</strong> — {o.source.fileName}, {o.source.triangles.toLocaleString('fr-FR')} triangles.</p>
        <p className={o.source.watertight ? 'ok-text' : 'warn-text'}>{o.source.watertight ? '✓ Maillage fermé et cohérent.' : '⚠ Maillage ouvert ou incohérent : vérifie-le dans ton slicer.'}</p>
        <p className="muted">{o.recipe ? 'Tu peux le déplacer, le tourner, le redimensionner, le dupliquer et l’exporter. Pour changer ses réglages d’origine, utilise le bouton ci-dessus.' : 'Un STL est un maillage (des triangles) : il ne contient pas l’historique de conception. Tu peux le déplacer, le tourner, le redimensionner, le dupliquer et l’exporter, mais pas modifier ses cotes d’origine une par une.'}</p>
      </div>
      {o.locked && <p className="notice">🔒 Objet verrouillé : déverrouille-le pour le modifier.</p>}
      <fieldset onMouseEnter={() => onHelp('scale')}>
        <legend>Taille (mm, avant rotation)</legend>
        {AXES.map((a, i) => (
          <NumberField key={a} label={a} value={size[i]} unit="mm" min={0.1} max={5000} step={1} disabled={o.locked} testId={`msize-${a.toLowerCase()}`}
            onCommit={(v) => setSize(i, v)} />
        ))}
        <label className="check small"><input type="checkbox" checked={keepRatio} onChange={(e) => setKeepRatio(e.target.checked)} /> Garder les proportions</label>
      </fieldset>
      <div onMouseEnter={() => onHelp('move')}>
        <Vec3Fields label="Position du centre (mm)" value={t.position} unit="mm" step={1} disabled={o.locked} testPrefix="pos"
          onCommit={(v) => store.updateTransform(o.id, { position: v }, 'Position')} />
      </div>
      <div onMouseEnter={() => onHelp('rotate')}>
        <Vec3Fields label="Rotation (degrés)" value={t.rotation} unit="°" step={15} disabled={o.locked} testPrefix="rot" min={-360} max={360}
          onCommit={(v) => store.updateTransform(o.id, { rotation: v }, 'Rotation')} />
      </div>
      <MirrorTools store={store} onHelp={onHelp} />
      <ColorPicker value={o.color} onPick={(c) => store.setColor([o.id], c)} />
      <div className="btn-row">
        <ToolButton icon={o.locked ? LuLockOpen : LuLock} label={o.locked ? 'Déverrouiller' : 'Verrouiller'} onClick={() => store.setLocked([o.id], !o.locked)} />
        <ToolButton icon={LuEyeOff} label="Masquer" onClick={() => store.setVisible([o.id], false)} />
      </div>
    </div>
  );
}

function SingleProps({ o, store, level, onHelp }: { o: PrimitiveObject; store: EditorStore; level: Level; onHelp: (k: string) => void; revision: number }) {
  const def = SHAPE_MAP[o.shape];
  const size = bboxSize(objectWorldBBox(o));
  const t = o.transform;
  const hiddenParams = def.params.filter((p) => !levelAllows(level, p.level));
  const [name, setName] = useState(o.name);
  return (
    <div className="props" data-testid="properties">
      <label className="text-field">
        <span>Nom</span>
        <input className="text-input" value={name} onChange={(e) => setName(e.target.value)}
          onBlur={() => store.rename(o.id, name)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      </label>
      <p className="muted small">{def.label} — {def.description}</p>
      {o.locked && <p className="notice">🔒 Objet verrouillé : déverrouille-le pour le modifier.</p>}

      <fieldset className="params" onMouseEnter={() => onHelp('dimensions')}>
        <legend>Dimensions de la forme</legend>
        {def.params.filter((p) => levelAllows(level, p.level)).map((p) => (
          <NumberField key={p.key} label={p.label} value={o.params[p.key]} unit={p.unit === 'segments' ? '' : p.unit}
            min={p.min} max={p.max} step={p.integer ? 1 : level === 'debutant' ? 1 : p.step} help={p.help}
            disabled={o.locked} decimals={p.integer ? 0 : 3} testId={`param-${p.key}`}
            onCommit={(v) => store.updateParams(o.id, { [p.key]: v })} />
        ))}
        {hiddenParams.length > 0 && <p className="hint">Réglages avancés ({hiddenParams.map((p) => p.label.toLowerCase()).join(', ')}) : niveau intermédiaire.</p>}
      </fieldset>

      <p className="final-size" data-testid="final-size">
        Taille finale : <strong>{[0, 1, 2].map((i) => (Math.round(size[i] * 100) / 100).toLocaleString('fr-FR')).join(' × ')} mm</strong>
      </p>

      <div onMouseEnter={() => onHelp('move')}>
        <Vec3Fields label="Position du centre (mm)" value={t.position} unit="mm" step={1} disabled={o.locked} testPrefix="pos"
          onCommit={(v) => store.updateTransform(o.id, { position: v }, 'Position')} />
      </div>
      <div onMouseEnter={() => onHelp('rotate')}>
        <Vec3Fields label="Rotation (degrés)" value={t.rotation} unit="°" step={15} disabled={o.locked} testPrefix="rot" min={-360} max={360}
          onCommit={(v) => store.updateTransform(o.id, { rotation: v }, 'Rotation')} />
      </div>
      {levelAllows(level, 'intermediaire') || t.scale.some((v) => v !== 1) ? (
        <div onMouseEnter={() => onHelp('scale')}>
          <Vec3Fields label="Échelle (%)" value={t.scale.map((v) => v * 100) as Vec3} unit="%" step={5} disabled={o.locked} testPrefix="scale" min={-10000} max={10000}
            onCommit={(v) => store.updateTransform(o.id, { scale: v.map((x) => (Math.abs(x) < 0.01 ? 0.01 : x) / 100) as Vec3 }, 'Échelle')} />
          {t.scale.some((v) => v !== 1) && (
            <button type="button" className="link-btn" onClick={() => store.updateTransform(o.id, { scale: [1, 1, 1] }, 'Échelle réinitialisée')}>
              <LuRotateCcw size={14} aria-hidden /> Revenir à 100 %
            </button>
          )}
        </div>
      ) : null}

      <MirrorTools store={store} onHelp={onHelp} />
      <ColorPicker value={o.color} onPick={(c) => store.setColor([o.id], c)} />
      <div className="btn-row">
        <ToolButton icon={o.locked ? LuLockOpen : LuLock} label={o.locked ? 'Déverrouiller' : 'Verrouiller'} onClick={() => store.setLocked([o.id], !o.locked)} />
        <ToolButton icon={LuEyeOff} label="Masquer" onClick={() => store.setVisible([o.id], false)} />
      </div>
    </div>
  );
}

export function ObjectList({ store, state }: { store: EditorStore; state: EditorState }) {
  const objs = state.doc.objects;
  if (!objs.length) return <div className="empty-panel"><p>Le projet est vide.</p><p className="muted">Ajoute une forme depuis la bibliothèque.</p></div>;
  const sel = new Set(state.selection);
  return (
    <ul className="object-list" data-testid="object-list">
      {objs.slice().reverse().map((o) => {
        const Icon = o.kind === 'mesh' ? LuFileBox : SHAPE_ICONS[o.shape];
        return (
          <li key={o.id} className={`${sel.has(o.id) ? 'selected' : ''} ${o.visible ? '' : 'hidden-obj'}`}>
            <button type="button" className="obj-main" onClick={(e) => store.select([o.id], e.shiftKey || e.ctrlKey || e.metaKey ? 'toggle' : 'replace')}>
              <span className="obj-color" style={{ background: o.color }} />
              <Icon size={16} aria-hidden />
              <span className="obj-name">{o.name}</span>
            </button>
            <button type="button" className="icon-only" title={o.visible ? 'Masquer' : 'Afficher'} aria-label={o.visible ? 'Masquer' : 'Afficher'}
              onClick={() => store.setVisible([o.id], !o.visible)}>{o.visible ? <LuEye size={16} /> : <LuEyeOff size={16} />}</button>
            <button type="button" className="icon-only" title={o.locked ? 'Déverrouiller' : 'Verrouiller'} aria-label={o.locked ? 'Déverrouiller' : 'Verrouiller'}
              onClick={() => store.setLocked([o.id], !o.locked)}>{o.locked ? <LuLock size={16} /> : <LuLockOpen size={16} />}</button>
          </li>
        );
      })}
    </ul>
  );
}

export function HistoryPanel({ store, state }: { store: EditorStore; state: EditorState }) {
  const time = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return (
    <div className="history" data-testid="history">
      <p className="muted small">Clique sur une étape pour revenir à cet état. Rien n’est perdu : tu peux rétablir ensuite.</p>
      <ol>
        <li><button type="button" className={state.past.length === 0 ? 'current' : ''} onClick={() => store.jumpTo(-1)}>Ouverture du projet</button></li>
        {state.past.map((h, i) => (
          <li key={'p' + i}>
            <button type="button" className={i === state.past.length - 1 ? 'current' : ''} onClick={() => store.jumpTo(i)}>
              {h.label} <span className="muted">{time(h.at)}</span>
            </button>
          </li>
        ))}
        {state.future.map((h, i) => (
          <li key={'f' + i} className="future">
            <button type="button" onClick={() => store.redoTo(i + 1)}>{h.label} <span className="muted">(annulé)</span></button>
          </li>
        ))}
      </ol>
      <p className="muted small">L’historique est conservé pendant la session (150 étapes). Le projet lui-même est sauvegardé en continu.</p>
    </div>
  );
}

export function HelpPanel({ topic, onClose, onShortcuts }: { topic: string; onClose: () => void; onShortcuts: () => void }) {
  const h = TOOL_HELP[topic] ?? TOOL_HELP.welcome;
  return (
    <aside className="help-panel" aria-label="Aide pédagogique" data-testid="help-panel">
      <header>
        <LuInfo size={18} aria-hidden />
        <h3>{h.title}</h3>
        <button type="button" className="icon-only" onClick={onClose} aria-label="Fermer l’aide" title="Fermer l’aide"><LuX size={16} /></button>
      </header>
      <dl>
        <dt>À quoi ça sert</dt><dd>{h.what}</dd>
        <dt>Quand l’utiliser</dt><dd>{h.when}</dd>
        <dt>Comment faire</dt><dd>{h.how}</dd>
        <dt>Résultat attendu</dt><dd>{h.result}</dd>
        {h.mistakes && <><dt>Erreur fréquente</dt><dd>{h.mistakes}</dd></>}
        {h.printing && <><dt>Pour l’impression</dt><dd>{h.printing}</dd></>}
        {h.shortcut && <><dt>Raccourci</dt><dd><kbd>{h.shortcut}</kbd></dd></>}
      </dl>
      <div className="help-foot">
        <button type="button" className="link-btn" onClick={onShortcuts}><LuKeyboard size={14} aria-hidden /> Raccourcis clavier (?)</button>
        <a className="link-btn" href="#/glossaire" data-testid="help-glossary"><LuBookOpen size={14} aria-hidden /> Glossaire</a>
      </div>
    </aside>
  );
}

/** Résultat booléen réversible : séparer en objets d'origine, ou recalculer avec une autre opération. */
function BooleanRecipeBanner({ o, store }: { o: MeshObject; store: EditorStore }) {
  const av = useSyncExternalStore(subscribeBooleans, getBooleanAvailability);
  const r = o.recipe as Extract<NonNullable<MeshObject['recipe']>, { type: 'boolean' }>;
  const [err, setErr] = useState('');
  const redo = async (op: BooleanOp) => {
    if (av.state !== 'ready') return;
    setErr('');
    try { await store.recomputeBoolean(o.id, op, av.engine); } catch (e) { setErr((e as Error).message); }
  };
  return (
    <div className="notice small" data-testid="boolean-banner">
      <p><strong>Résultat d’une opération « {BOOLEAN_LABELS[r.op]} »</strong> sur {r.operands.length} objets — fonction <strong>non validée</strong> tant que Manifold n’a pas été testé pour de vrai.</p>
      <p className="muted">Les objets d’origine sont conservés : tu peux les récupérer pour les modifier, puis refaire l’opération.</p>
      <div className="btn-row">
        <button type="button" className="btn small" disabled={o.locked} onClick={() => store.ungroupBoolean(o.id)} data-testid="boolean-ungroup">Séparer en objets d’origine</button>
        {(['union', 'subtract', 'intersect'] as BooleanOp[]).filter((op) => op !== r.op).map((op) => (
          <button key={op} type="button" className="btn small" disabled={av.state !== 'ready' || o.locked} onClick={() => redo(op)} data-testid={`boolean-redo-${op}`}
            title={av.state === 'ready' ? undefined : 'Moteur booléen indisponible dans ce navigateur'}>Recalculer : {BOOLEAN_LABELS[op]}</button>
        ))}
      </div>
      {err && <p className="warn-text">{err}</p>}
    </div>
  );
}
