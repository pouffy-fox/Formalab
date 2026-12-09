import { useState } from 'react';
import { LuCircleAlert, LuCircleCheck, LuEye, LuInfo, LuShieldCheck, LuTriangleAlert, LuWand } from 'react-icons/lu';
import type { PrintIssue, PrintReport, Severity } from '../../core/print/checks';
import { CERTAINTY_LABEL, SEVERITY_LABEL } from '../../core/print/checks';
import type { PrinterProfile } from '../../core/printers/profiles';

export const SEVERITY_COLOR: Record<Severity, [number, number, number, number]> = {
  error: [0.95, 0.2, 0.2, 1],
  warning: [1, 0.62, 0.1, 1],
  info: [0.25, 0.6, 1, 1],
};
const ICON = { error: LuCircleAlert, warning: LuTriangleAlert, info: LuInfo } as const;

export type CheckReport = PrintReport & { revision: number };

export function PrintCheckPanel(props: {
  report: CheckReport | null;
  stale: boolean;
  busy: boolean;
  printer: PrinterProfile;
  activeId: string | null;
  booleanReady: boolean;
  onRun: () => void;
  onFocus: (i: PrintIssue) => void;
  onFix: (i: PrintIssue) => void;
}) {
  const { report, stale, busy, printer, activeId, booleanReady, onRun, onFocus, onFix } = props;
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <div className="print-check" data-testid="print-check">
      <p className="muted small">Vérifie ton projet pour <strong>{printer.name}</strong> ({printer.bedX} × {printer.bedY} × {printer.maxZ} mm, buse {printer.nozzle} mm) avant de l’exporter.</p>
      <button type="button" className="btn primary" onClick={onRun} disabled={busy} data-testid="run-check">
        <LuShieldCheck size={16} aria-hidden /> {busy ? 'Vérification…' : report ? 'Relancer la vérification' : 'Lancer la vérification'}
      </button>

      {report && (
        <>
          {stale && <p className="notice small warn-text" data-testid="check-stale">Le projet a changé depuis cette vérification : relance-la pour avoir un résultat à jour.</p>}
          <div className="check-summary" data-testid="check-summary" data-errors={report.summary.errors} data-warnings={report.summary.warnings}>
            <span className="chk-badge sev-error">{report.summary.errors} erreur(s)</span>
            <span className="chk-badge sev-warning">{report.summary.warnings} avertissement(s)</span>
            <span className="chk-badge sev-info">{report.summary.infos} info(s)</span>
          </div>
          <p className="muted small">
            <strong>Constat certain</strong> = fait mesuré sur le modèle. <strong>Estimation</strong> = approximation : à confirmer dans ton slicer.
          </p>
          {report.issues.length === 0 && (
            <p className="notice small" data-testid="check-clean"><LuCircleCheck size={15} aria-hidden /> Aucun problème détecté par ces vérifications. Cela ne garantit pas que l’objet soit imprimable.</p>
          )}
          <ul className="issue-list">
            {report.issues.map((i) => {
              const Icon = ICON[i.severity];
              const expanded = open[i.id] ?? activeId === i.id;
              return (
                <li key={i.id} className={`issue sev-${i.severity}${activeId === i.id ? ' active' : ''}`} data-testid={`issue-${i.code}`}>
                  <button type="button" className="issue-head" aria-expanded={expanded} onClick={() => { setOpen((p) => ({ ...p, [i.id]: !expanded })); onFocus(i); }}>
                    <Icon size={18} aria-hidden />
                    <span className="issue-title">{i.title}</span>
                  </button>
                  <div className="issue-badges">
                    <span className={`chk-badge sev-${i.severity}`}>{SEVERITY_LABEL[i.severity]}</span>
                    <span className={`chk-badge cert-${i.certainty}`}>{CERTAINTY_LABEL[i.certainty]}</span>
                  </div>
                  {expanded && (
                    <div className="issue-body">
                      <p>{i.explanation}</p>
                      <h4>Pourquoi c’est un problème</h4>
                      <p>{i.why}</p>
                      <h4>Comment corriger</h4>
                      <ol>{i.steps.map((s) => <li key={s}>{s}</li>)}</ol>
                      <div className="btn-row">
                        <button type="button" className="btn small" onClick={() => onFocus(i)} data-testid="focus-issue"><LuEye size={14} aria-hidden /> Voir sur le modèle</button>
                        {i.fix && (
                          <button type="button" className="btn small primary" disabled={i.fix.requiresBoolean && !booleanReady} onClick={() => onFix(i)}
                            title={i.fix.detail} data-testid={`fix-${i.fix.kind}`}>
                            <LuWand size={14} aria-hidden /> {i.fix.requiresBoolean ? i.fix.label : `Corriger automatiquement : ${i.fix.label}`}
                          </button>
                        )}
                      </div>
                      {i.fix && <p className="muted small">{i.fix.detail} {i.fix.requiresBoolean ? (booleanReady ? '' : 'Indisponible : le moteur booléen n’est pas chargé. ') : 'Annulable avec Ctrl + Z.'}</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {report.skipped?.length > 0 && (
            <div className="notice small warn-box" data-testid="check-skipped">
              <p><strong><LuTriangleAlert size={15} aria-hidden /> Analyses NON réalisées</strong> (ce n’est pas un « tout va bien ») :</p>
              <ul>{report.skipped.map((n) => <li key={n}>{n}</li>)}</ul>
            </div>
          )}
          {report.notes.length > 0 && <ul className="muted small">{report.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        </>
      )}
      <p className="notice small" data-testid="check-disclaimer">{report?.disclaimer ?? 'Ces vérifications repèrent des problèmes courants, mais ne garantissent jamais qu’un objet est imprimable. Contrôle toujours le modèle dans ton slicer.'}</p>
    </div>
  );
}
