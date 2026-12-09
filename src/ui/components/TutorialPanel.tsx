import { useEffect, useRef, useSyncExternalStore } from 'react';
import { LuCircleCheck, LuLightbulb, LuSkipForward, LuX } from 'react-icons/lu';
import type { TutorialRunner } from '../../pedagogy/tutorials';

const HINT_DELAY_MS = 25_000;

/** Carte de tutoriel posée sur la vue 3D : consigne, indice, validation automatique, progression. */
export function TutorialPanel({ runner, getState, onQuit, onFinish, nextTitle, onNext }: {
  runner: TutorialRunner;
  getState: () => import('../../core/editor/store').EditorState;
  onQuit: () => void;
  onFinish: () => void;
  nextTitle?: string;
  onNext?: () => void;
}) {
  const view = useSyncExternalStore(runner.subscribe, runner.getView);
  const step = runner.step;
  const timer = useRef<number | null>(null);

  // Indice automatique si l'élève n'avance pas.
  useEffect(() => {
    if (timer.current) window.clearTimeout(timer.current);
    if (!step) return;
    timer.current = window.setTimeout(() => runner.showHint(), HINT_DELAY_MS);
    return () => { if (timer.current) window.clearTimeout(timer.current); };
  }, [runner, view.stepIndex, step]);

  // Mise en évidence du bouton / champ à utiliser.
  const target = step?.target;
  useEffect(() => {
    if (!target) return;
    let current: Element | null = null;
    const apply = () => {
      const el = document.querySelector(target);
      if (el === current) return;
      current?.classList.remove('tuto-target');
      current = el;
      if (el) { el.classList.add('tuto-target'); el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }
    };
    apply();
    const id = window.setInterval(apply, 400);
    return () => { window.clearInterval(id); current?.classList.remove('tuto-target'); document.querySelectorAll('.tuto-target').forEach((e) => e.classList.remove('tuto-target')); };
  }, [target, view.stepIndex]);

  const pct = Math.round((view.stepIndex / view.total) * 100);

  return (
    <aside className="tuto-panel" role="region" aria-label={`Tutoriel : ${runner.tutorial.title}`} data-testid="tutorial-panel" data-step={view.stepIndex} data-done={view.done}>
      <header>
        <strong>{runner.tutorial.title}</strong>
        <button type="button" className="search-clear" onClick={onQuit} aria-label="Quitter le tutoriel" title="Quitter le tutoriel (ta progression est gardée)" data-testid="tutorial-quit"><LuX size={16} /></button>
      </header>
      <div className="tuto-progress" role="progressbar" aria-valuemin={0} aria-valuemax={view.total} aria-valuenow={view.stepIndex} aria-label="Progression"><span style={{ width: pct + '%' }} /></div>
      {view.done ? (
        <div className="tuto-done" data-testid="tutorial-done">
          <p><LuCircleCheck size={18} aria-hidden /> <strong>Bravo, tutoriel terminé !</strong></p>
          <p className="muted">Tu peux continuer à modeler librement dans ce projet.</p>
          <div className="btn-row">
            <button type="button" className="btn primary" onClick={onFinish}>Continuer à modeler</button>
            {onNext && <button type="button" className="btn" onClick={onNext}>Suivant : {nextTitle}</button>}
          </div>
        </div>
      ) : step && (
        <>
          {view.justCompleted && <p className="tuto-ok" role="status"><LuCircleCheck size={15} aria-hidden /> « {view.justCompleted} » : réussi !</p>}
          <p className="muted small">Étape {view.stepIndex + 1} sur {view.total}</p>
          <h3>{step.title}</h3>
          <p data-testid="tutorial-instruction">{step.instruction}</p>
          {view.hintShown && <p className="tuto-hint" data-testid="tutorial-hint"><LuLightbulb size={15} aria-hidden /> {step.hint}</p>}
          <div className="btn-row">
            {!view.hintShown && <button type="button" className="btn small" onClick={() => runner.showHint()} data-testid="tutorial-hint-btn"><LuLightbulb size={14} aria-hidden /> Un indice</button>}
            <button type="button" className="btn small ghost" onClick={() => runner.skip(getState())} data-testid="tutorial-skip"><LuSkipForward size={14} aria-hidden /> Passer cette étape</button>
          </div>
        </>
      )}
    </aside>
  );
}
