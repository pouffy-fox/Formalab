import { useMemo, useState } from 'react';
import { LuTriangleAlert, LuWand } from 'react-icons/lu';
import type { EditorStore } from '../../core/editor/store';
import type { GuidedInstance } from '../../core/project/model';
import { GUIDED_TEMPLATES, sanitizeValues } from '../../core/guided/templates';
import { NumberField, useDialogFocus } from './common';

/** Bandeau « cet objet vient de l'assistant » + bouton pour rouvrir l'assistant. */
export function GuidedBanner({ inst, onOpen }: { inst: GuidedInstance; onOpen: () => void }) {
  const t = GUIDED_TEMPLATES.find((x) => x.id === inst.templateId);
  if (!t) return null;
  return (
    <div className="notice small guided-banner" data-testid="guided-banner">
      <p>Cet objet fait partie de l’assemblage « <strong>{t.title}</strong> » créé par l’assistant.</p>
      <button type="button" className="btn small" onClick={onOpen} data-testid="guided-reopen"><LuWand size={14} aria-hidden /> Modifier avec l’assistant</button>
    </div>
  );
}

/** Rouvre l'assistant : mêmes questions, réponses mémorisées, aperçu des conséquences, confirmation. */
export function GuidedEditDialog({ store, inst, onClose, onDone }: {
  store: EditorStore; inst: GuidedInstance; onClose: () => void; onDone: (msg: string) => void;
}) {
  const t = GUIDED_TEMPLATES.find((x) => x.id === inst.templateId)!;
  const [values, setValues] = useState<Record<string, number>>(() => sanitizeValues(t, inst.values));
  const [mode, setMode] = useState<'preserve' | 'overwrite'>('preserve');
  const clean = useMemo(() => sanitizeValues(t, values), [t, values]);
  const plan = useMemo(() => store.planGuided(inst.id, clean), [store, inst.id, clean]);
  const dialogRef = useDialogFocus<HTMLDivElement>(onClose);
  const changed = t.questions.some((q) => clean[q.key] !== inst.values[q.key]);
  if (!plan) return null;
  const confirm = () => {
    const p = store.regenerateGuided(inst.id, clean, mode);
    if (!p) return;
    onDone(`Assemblage « ${t.title} » régénéré${p.conflicts.length ? (mode === 'preserve' ? ` (${p.conflicts.length} pièce(s) modifiée(s) à la main conservée(s))` : ` (${p.conflicts.length} pièce(s) modifiée(s) à la main écrasée(s))`) : ''}. Ctrl + Z pour annuler.`);
  };
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialogRef} tabIndex={-1} className="modal guided-edit" role="dialog" aria-modal="true" aria-labelledby="ge-title" data-testid="guided-edit">
        <h2 id="ge-title">Modifier « {t.title} »</h2>
        <p className="muted small">Change les réponses : l’assemblage sera régénéré. Tout est annulable d’un seul Ctrl + Z.</p>
        <div className="guided-fields">
          {t.questions.map((x) => (
            <div key={x.key} className="guided-field">
              <NumberField label={x.label} value={values[x.key] ?? x.default} unit={x.unit} min={x.min} max={x.max} step={x.step}
                decimals={x.integer ? 0 : 2} testId={`guided-edit-q-${x.key}`}
                onCommit={(v) => setValues((p) => ({ ...p, [x.key]: Math.min(x.max, Math.max(x.min, v)) }))} />
            </div>
          ))}
        </div>
        <div className="notice small" data-testid="guided-plan">
          <p><strong>Ce qui va se passer :</strong> {plan.updated.length} pièce(s) mise(s) à jour
            {plan.added.length ? `, ${plan.added.length} ajoutée(s)` : ''}{plan.recreated.length ? `, ${plan.recreated.length} recréée(s) (supprimées à la main)` : ''}
            {plan.removed.length ? `, ${plan.removed.length} supprimée(s)` : ''}. Noms, couleurs, visibilité et verrouillage sont conservés.</p>
          {plan.conflicts.length > 0 && (
            <div data-testid="guided-conflicts">
              <p className="warn-text"><LuTriangleAlert size={15} aria-hidden /> Tu as modifié à la main : <strong>{plan.conflicts.join(', ')}</strong>.</p>
              <fieldset className="radio-group">
                <label><input type="radio" checked={mode === 'preserve'} onChange={() => setMode('preserve')} data-testid="guided-mode-preserve" /> Garder mes modifications (les autres pièces suivent les nouvelles réponses ; l’ensemble peut ne plus s’ajuster)</label>
                <label><input type="radio" checked={mode === 'overwrite'} onChange={() => setMode('overwrite')} data-testid="guided-mode-overwrite" /> Écraser mes modifications</label>
              </fieldset>
            </div>
          )}
        </div>
        <div className="btn-row">
          <button type="button" className="btn" onClick={onClose}>Annuler</button>
          <button type="button" className="btn primary" disabled={!changed && plan.conflicts.length === 0} onClick={confirm} data-testid="guided-regenerate">Régénérer</button>
        </div>
      </div>
    </div>
  );
}
