import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { LuTriangleAlert } from 'react-icons/lu';
import type { EditorStore } from '../../core/editor/store';
import type { MeshObject, MeshRecipe } from '../../core/project/model';
import type { Mesh } from '../../core/geometry/mesh';
import { bboxSize, meshBBox } from '../../core/geometry/mesh';
import { buildText, cleanTextOptions, TEXT_LIMITS } from '../../core/text/text';
import { importSvg } from '../../core/profile/svg';
import { centerXY, extrudeShapes } from '../../core/profile/extrude';
import { NumberField, useDialogFocus } from './common';
import { ELEMENT_MAP, TECHNICAL_ELEMENTS, buildElement, defaultElementValues, sanitizeElementValues } from '../../core/technical/elements';

const fmt = (n: number) => n.toFixed(1).replace('.', ',');

/** Construit le maillage d'une recette (utilisé aussi pour l'aperçu des dimensions). */
export function buildRecipe(r: MeshRecipe): { mesh: Mesh; warnings: string[] } {
  if (r.type === 'text') {
    const t = buildText(r);
    return { mesh: t.mesh, warnings: t.missing.length ? [`Caractères absents de la police (remplacés par « ? ») : ${t.missing.join(' ')}`] : [] };
  }
  if (r.type === 'technical') return { mesh: buildElement(r.element, r.values), warnings: [] };
  if (r.type !== 'svg') throw new Error('Cette recette ne se reconstruit pas ici.');
  const s = importSvg(r.svg, r.width);
  return { mesh: centerXY(extrudeShapes(s.shapes, r.depth)), warnings: s.warnings };
}

function Modal({ title, id, onClose, children }: { title: string; id: string; onClose: () => void; children: ReactNode }) {
  const ref = useDialogFocus<HTMLDivElement>(onClose);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} tabIndex={-1} className="modal gen-dialog" role="dialog" aria-modal="true" aria-labelledby={id}>
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </div>
  );
}

function Preview({ recipe, onMesh }: { recipe: MeshRecipe | null; onMesh: (m: { mesh: Mesh; warnings: string[] } | null) => void }) {
  const [state, setState] = useState<{ dims?: string; warnings: string[]; error?: string; tri?: number }>({ warnings: [] });
  useEffect(() => {
    if (!recipe) { setState({ warnings: [] }); onMesh(null); return; }
    const h = setTimeout(() => {
      try {
        const r = buildRecipe(recipe);
        const s = bboxSize(meshBBox(r.mesh));
        setState({ dims: `${fmt(s[0])} × ${fmt(s[1])} × ${fmt(s[2])} mm`, warnings: r.warnings, tri: r.mesh.indices.length / 3 });
        onMesh(r);
      } catch (e) { setState({ warnings: [], error: (e as Error).message }); onMesh(null); }
    }, 200);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(recipe)]);
  return (
    <div className="notice small" data-testid="gen-preview" aria-live="polite">
      {state.error ? <p className="warn-text"><LuTriangleAlert size={15} aria-hidden /> {state.error}</p>
        : state.dims ? <p><strong>Dimensions finales :</strong> {state.dims} ({state.tri?.toLocaleString('fr-FR')} triangles).</p> : <p className="muted">Aucun aperçu pour le moment.</p>}
      {state.warnings.map((w) => <p key={w} className="warn-text">{w}</p>)}
    </div>
  );
}

export function TextDialog({ store, edit, onClose, onDone }: { store: EditorStore; edit?: MeshObject; onClose: () => void; onDone: (msg: string) => void }) {
  const init = edit?.recipe?.type === 'text' ? edit.recipe : null;
  const [text, setText] = useState(init?.text ?? 'Mon texte');
  const [size, setSize] = useState(init?.size ?? 10);
  const [depth, setDepth] = useState(init?.depth ?? 2);
  const [spacing, setSpacing] = useState(init?.spacing ?? 0);
  const [align, setAlign] = useState<'left' | 'center' | 'right'>(init?.align ?? 'center');
  const built = useRef<{ mesh: Mesh; warnings: string[] } | null>(null);
  const recipe: MeshRecipe | null = useMemo(() => (text.trim() ? { type: 'text', ...cleanTextOptions({ text, size, depth, spacing, align }) } : null), [text, size, depth, spacing, align]);
  const ok = () => {
    if (!recipe || !built.current) return;
    if (edit) { if (!store.updateGenerated(edit.id, built.current.mesh, recipe)) return; onDone('Texte modifié. Ctrl + Z pour annuler.'); }
    else { store.addGenerated(built.current.mesh, `Texte « ${text.trim().split('\n')[0].slice(0, 20)} »`, recipe); onDone('Texte ajouté sur le plateau.'); }
  };
  return (
    <Modal title={edit ? 'Modifier le texte' : 'Texte en relief'} id="txt-title" onClose={onClose}>
      <p className="muted small">Le texte est posé sur le plateau, en relief (lettres pleines). Police intégrée, utilisable hors ligne. Pour l’imprimer collé à une plaque, ajoute un pavé droit dessous.</p>
      <label className="text-field"><span>Texte (Entrée = nouvelle ligne)</span>
        <textarea className="text-input" rows={2} value={text} maxLength={TEXT_LIMITS.maxChars} onChange={(e) => setText(e.target.value)} data-testid="text-input" /></label>
      <div className="guided-fields">
        <NumberField label="Hauteur des majuscules" value={size} unit="mm" min={TEXT_LIMITS.minSize} max={TEXT_LIMITS.maxSize} step={1} testId="text-size" onCommit={setSize} />
        <NumberField label="Épaisseur du relief" value={depth} unit="mm" min={TEXT_LIMITS.minDepth} max={TEXT_LIMITS.maxDepth} step={0.5} testId="text-depth" onCommit={setDepth} />
        <NumberField label="Espacement des lettres" value={spacing} unit="mm" min={-2} max={20} step={0.5} testId="text-spacing" onCommit={setSpacing} />
      </div>
      <fieldset className="radio-group"><legend>Alignement</legend>
        {(['left', 'center', 'right'] as const).map((a) => <label key={a}><input type="radio" checked={align === a} onChange={() => setAlign(a)} /> {{ left: 'Gauche', center: 'Centré', right: 'Droite' }[a]}</label>)}
      </fieldset>
      <p className="muted small">Conseil : garde des traits d’au moins 0,8 mm de large (2 passages de buse) et un relief de 1 mm ou plus. Le texte <em>gravé</em> (en creux) demande une soustraction : indisponible tant que les opérations booléennes ne sont pas validées.</p>
      <Preview recipe={recipe} onMesh={(m) => { built.current = m; }} />
      <div className="modal-actions">
        <button type="button" className="btn" onClick={onClose}>Annuler</button>
        <button type="button" className="btn primary" onClick={ok} data-testid="text-confirm">{edit ? 'Appliquer' : 'Ajouter le texte'}</button>
      </div>
    </Modal>
  );
}

export function SvgDialog({ store, edit, onClose, onDone, initialFile }: { store: EditorStore; edit?: MeshObject; onClose: () => void; onDone: (msg: string) => void; initialFile?: File }) {
  const init = edit?.recipe?.type === 'svg' ? edit.recipe : null;
  const [svg, setSvg] = useState<string | null>(init?.svg ?? null);
  const [fileName, setFileName] = useState(edit?.name ?? '');
  const [width, setWidth] = useState(init?.width ?? 50);
  const [depth, setDepth] = useState(init?.depth ?? 3);
  const [readErr, setReadErr] = useState('');
  const built = useRef<{ mesh: Mesh; warnings: string[] } | null>(null);
  const load = async (f: File) => {
    if (!/\.svg$/i.test(f.name) && f.type !== 'image/svg+xml') { setReadErr(`« ${f.name} » n’est pas un fichier SVG.`); return; }
    if (f.size > 5_000_000) { setReadErr('Fichier trop volumineux (5 Mo maximum).'); return; }
    setReadErr(''); setSvg(await f.text()); setFileName(f.name.replace(/\.svg$/i, ''));
  };
  useEffect(() => { if (initialFile) void load(initialFile); }, [initialFile]);
  const recipe: MeshRecipe | null = svg ? { type: 'svg', svg, width: Math.min(300, Math.max(1, width)), depth: Math.min(100, Math.max(0.4, depth)) } : null;
  const ok = () => {
    if (!recipe || !built.current) return;
    if (edit) { if (!store.updateGenerated(edit.id, built.current.mesh, recipe)) return; onDone('Extrusion modifiée. Ctrl + Z pour annuler.'); }
    else { store.addGenerated(built.current.mesh, fileName || 'Profil SVG', recipe); onDone('Profil SVG extrudé et ajouté sur le plateau.'); }
  };
  return (
    <Modal title={edit ? 'Modifier l’extrusion SVG' : 'Importer un SVG (extrusion)'} id="svg-title" onClose={onClose}>
      <p className="muted small">Un dessin SVG (logo, silhouette) devient une pièce de l’épaisseur choisie. Seules les formes <strong>remplies</strong> sont reprises ; les trous sont conservés. Les traits seuls sont ignorés.</p>
      {!edit && <label className="text-field"><span>Fichier SVG</span>
        <input type="file" accept=".svg,image/svg+xml" data-testid="svg-input" onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); }} /></label>}
      {readErr && <p className="warn-text">{readErr}</p>}
      <div className="guided-fields">
        <NumberField label="Largeur finale" value={width} unit="mm" min={1} max={300} step={1} testId="svg-width" onCommit={setWidth} />
        <NumberField label="Épaisseur d’extrusion" value={depth} unit="mm" min={0.4} max={100} step={0.5} testId="svg-depth" onCommit={setDepth} />
      </div>
      <Preview recipe={recipe} onMesh={(m) => { built.current = m; }} />
      <div className="modal-actions">
        <button type="button" className="btn" onClick={onClose}>Annuler</button>
        <button type="button" className="btn primary" disabled={!svg} onClick={ok} data-testid="svg-confirm">{edit ? 'Appliquer' : 'Ajouter au plateau'}</button>
      </div>
    </Modal>
  );
}

export function TechnicalDialog({ store, edit, clearance, onClose, onDone }: { store: EditorStore; edit?: MeshObject; clearance: number; onClose: () => void; onDone: (msg: string) => void }) {
  const init = edit?.recipe?.type === 'technical' ? edit.recipe : null;
  const [id, setId] = useState(init?.element ?? TECHNICAL_ELEMENTS[0].id);
  const el = ELEMENT_MAP[id] ?? TECHNICAL_ELEMENTS[0];
  const [values, setValues] = useState<Record<string, number>>(() => (init ? sanitizeElementValues(el, init.values) : defaultElementValues(el, clearance)));
  const built = useRef<{ mesh: Mesh; warnings: string[] } | null>(null);
  const recipe: MeshRecipe = useMemo(() => ({ type: 'technical', element: el.id, values: sanitizeElementValues(el, values) }), [el, values]);
  const pick = (next: string) => { setId(next); setValues(defaultElementValues(ELEMENT_MAP[next], clearance)); };
  const ok = () => {
    if (!built.current) return;
    if (edit) { if (!store.updateGenerated(edit.id, built.current.mesh, recipe)) return; onDone('Élément technique modifié. Ctrl + Z pour annuler.'); }
    else { store.addGenerated(built.current.mesh, el.title.replace(/ \(.*\)/, ''), recipe); onDone('Élément technique ajouté sur le plateau.'); }
  };
  return (
    <Modal title={edit ? 'Modifier l’élément technique' : 'Éléments techniques'} id="tech-title" onClose={onClose}>
      {!edit && (
        <label className="text-field"><span>Élément</span>
          <select className="text-input" value={id} onChange={(e) => pick(e.target.value)} data-testid="tech-select">
            {TECHNICAL_ELEMENTS.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
          </select></label>
      )}
      <p className="muted small">{el.summary}</p>
      <div className="guided-fields">
        {el.questions.map((x) => (
          <div key={x.key} className="guided-field">
            <NumberField label={x.label} value={values[x.key] ?? x.default} unit={x.unit} min={x.min} max={x.max} step={x.step} decimals={x.integer ? 0 : 2}
              testId={`tech-q-${x.key}`} onCommit={(v) => setValues((p) => ({ ...p, [x.key]: v }))} />
            <p className="muted small">{x.help}</p>
          </div>
        ))}
      </div>
      <ul className="muted small">{el.tips.map((t) => <li key={t}>{t}</li>)}</ul>
      <Preview recipe={recipe} onMesh={(m) => { built.current = m; }} />
      <div className="modal-actions">
        <button type="button" className="btn" onClick={onClose}>Annuler</button>
        <button type="button" className="btn primary" onClick={ok} data-testid="tech-confirm">{edit ? 'Appliquer' : 'Ajouter au plateau'}</button>
      </div>
    </Modal>
  );
}
