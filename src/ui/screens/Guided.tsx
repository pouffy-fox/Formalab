import { useMemo, useState } from 'react';
import { LuArrowLeft, LuTriangleAlert, LuWand } from 'react-icons/lu';
import { EditorStore } from '../../core/editor/store';
import { emptyDoc } from '../../core/project/model';
import { objectsBBox } from '../../core/project/scene';
import { bboxSize } from '../../core/geometry/mesh';
import type { GuidedTemplate } from '../../core/guided/templates';
import { GUIDED_TEMPLATES, buildTemplate, defaultValues, sanitizeValues } from '../../core/guided/templates';
import { projects, settings } from '../services';
import { NumberField, useSettings, useUi } from '../components/common';

/** Construit l'assemblage dans un éditeur temporaire : dimensions réelles et document à enregistrer. */
function assemble(t: GuidedTemplate, values: Record<string, number>) {
  const store = new EditorStore(emptyDoc());
  store.addParts(buildTemplate(t, values), t.title, { templateId: t.id, values });
  const doc = store.getState().doc;
  return { doc, size: bboxSize(objectsBBox(doc.objects)) };
}

export function Guided({ navigate }: { navigate: (h: string) => void }) {
  useSettings();
  const ui = useUi();
  const [tplId, setTplId] = useState<string | null>(null);
  const tpl = GUIDED_TEMPLATES.find((t) => t.id === tplId) ?? null;
  const [values, setValues] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);

  const pick = (t: GuidedTemplate) => { setTplId(t.id); setValues(defaultValues(t)); };
  const clean = useMemo(() => (tpl ? sanitizeValues(tpl, values) : {}), [tpl, values]);
  const result = useMemo(() => (tpl ? assemble(tpl, clean) : null), [tpl, clean]);
  const printer = settings.activePrinter();
  const tooBig = result && (result.size[0] > printer.bedX || result.size[1] > printer.bedY || result.size[2] > printer.maxZ);

  const create = async () => {
    if (!tpl || !result) return;
    setBusy(true);
    try {
      const rec = await projects.create(tpl.title);
      await projects.saveDoc(rec.id, result.doc);
      navigate('#/editeur/' + rec.id);
    } catch (e) {
      ui.toast('Création impossible : ' + (e as Error).message, 'error');
      setBusy(false);
    }
  };

  return (
    <div className="page guided">
      <header className="page-header">
        <button type="button" className="btn ghost" onClick={() => (tpl ? setTplId(null) : navigate('#/'))}><LuArrowLeft size={18} /> {tpl ? 'Autres modèles' : 'Accueil'}</button>
        <h1>Création guidée</h1>
      </header>
      {!tpl ? (
        <>
          <p className="muted">Réponds à quelques questions : FormaLab assemble de vraies formes que tu pourras ensuite modifier librement dans l’éditeur.</p>
          <ul className="glossary-list" data-testid="guided-list">
            {GUIDED_TEMPLATES.map((t) => (
              <li key={t.id} className="panel-card glossary-entry">
                <h2>{t.title}</h2>
                <p>{t.summary}</p>
                <div className="btn-row"><button type="button" className="btn primary" onClick={() => pick(t)} data-testid={`guided-${t.id}`}><LuWand size={16} aria-hidden /> Choisir</button></div>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="guided-form" data-testid="guided-form">
          <h2>{tpl.title}</h2>
          <p className="muted">{tpl.summary}</p>
          <div className="guided-fields">
            {tpl.questions.map((x) => (
              <div key={x.key} className="guided-field">
                <NumberField label={x.label} value={values[x.key] ?? x.default} unit={x.unit} min={x.min} max={x.max} step={x.step}
                  decimals={x.integer ? 0 : 2} testId={`guided-q-${x.key}`}
                  onCommit={(v) => setValues((p) => ({ ...p, [x.key]: Math.min(x.max, Math.max(x.min, v)) }))} />
                <p className="muted small">{x.help} (entre {x.min} et {x.max}{x.unit ? ' ' + x.unit : ''})</p>
              </div>
            ))}
          </div>
          {result && (
            <div className="notice" data-testid="guided-summary">
              <p><strong>Dimensions finales :</strong> {result.size.map((v) => v.toFixed(1).replace('.', ',')).join(' × ')} mm — {result.doc.objects.length} pièces.</p>
              {tooBig && <p className="warn-text"><LuTriangleAlert size={15} aria-hidden /> Dépasse le volume d’impression de « {printer.name} » ({printer.bedX} × {printer.bedY} × {printer.maxZ} mm). Réduis une dimension.</p>}
            </div>
          )}
          <div className="notice small">
            <strong>Conseils d’impression</strong>
            <ul>{tpl.printTips.map((tip) => <li key={tip}>{tip}</li>)}</ul>
            <p className="muted">Les pièces se touchent ou se chevauchent : ce sont des formes séparées, pas un solide fusionné. Certains slicers les combinent, d’autres non : vérifie l’aperçu des couches (l’onglet « Vérifier » de l’éditeur signale ces recouvrements).</p>
          </div>
          <div className="btn-row">
            <button type="button" className="btn primary" disabled={busy} onClick={create} data-testid="guided-create">Créer le modèle dans l’éditeur</button>
          </div>
        </div>
      )}
    </div>
  );
}
