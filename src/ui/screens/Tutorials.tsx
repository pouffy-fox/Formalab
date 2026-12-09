import { useEffect, useSyncExternalStore } from 'react';
import { LuArrowLeft, LuCircleCheck, LuLock } from 'react-icons/lu';
import { TUTORIALS, tutorialAvailability } from '../../pedagogy/tutorials';
import type { Tutorial } from '../../pedagogy/tutorials';
import { getBooleanAvailability, initBooleans, subscribeBooleans } from '../../core/geometry/booleanService';
import { projects, settings } from '../services';
import { useSettings, useUi } from '../components/common';

const LEVEL: Record<Tutorial['level'], string> = { debutant: 'Débutant', intermediaire: 'Intermédiaire' };

export function Tutorials({ navigate }: { navigate: (h: string) => void }) {
  const s = useSettings();
  const ui = useUi();
  const av = useSyncExternalStore(subscribeBooleans, getBooleanAvailability);
  useEffect(() => { initBooleans(); }, []);

  const start = async (t: Tutorial, restart: boolean) => {
    try {
      const prog = s.tutorials[t.id];
      if (!restart && prog && !prog.done && prog.projectId && (await projects.get(prog.projectId))) {
        navigate(`#/editeur/${prog.projectId}?tuto=${t.id}`);
        return;
      }
      const rec = await projects.create(`Tutoriel — ${t.title}`);
      settings.update({ tutorials: { ...settings.get().tutorials, [t.id]: { step: 0, done: false, projectId: rec.id, updatedAt: Date.now() } } });
      navigate(`#/editeur/${rec.id}?tuto=${t.id}`);
    } catch (e) {
      ui.toast('Impossible de démarrer le tutoriel : ' + (e as Error).message, 'error');
    }
  };

  const doneCount = TUTORIALS.filter((t) => s.tutorials[t.id]?.done).length;
  return (
    <div className="page tutorials">
      <header className="page-header">
        <button type="button" className="btn ghost" onClick={() => navigate('#/')}><LuArrowLeft size={18} /> Accueil</button>
        <h1>Apprendre la modélisation</h1>
      </header>
      <p className="muted">Des parcours à faire directement dans l’éditeur : l’application vérifie chaque manipulation, met en évidence le bouton à utiliser et propose des indices. Ta progression est enregistrée. {doneCount}/{TUTORIALS.length} terminé(s).</p>
      <ol className="tuto-list" data-testid="tutorial-list">
        {TUTORIALS.map((t, i) => {
          const a = tutorialAvailability(t, av.state === 'unavailable' ? { state: 'unavailable', reason: av.reason } : { state: av.state });
          const prog = s.tutorials[t.id];
          const inProgress = !!prog && !prog.done && prog.step > 0;
          return (
            <li key={t.id} className={`panel-card tuto-item${a.available ? '' : ' unavailable'}`} data-testid={`tutorial-${t.id}`}>
              <div className="glossary-head">
                <h2>{i + 1}. {t.title}</h2>
                <span className="chip">{LEVEL[t.level]} · {t.minutes} min</span>
              </div>
              <p>{t.summary}</p>
              <p className="muted small">{t.steps.length} étapes{prog?.done ? '' : inProgress ? ` — en cours : étape ${Math.min(prog!.step + 1, t.steps.length)}/${t.steps.length}` : ''}</p>
              {prog?.done && <p className="ok-text"><LuCircleCheck size={15} aria-hidden /> Terminé</p>}
              {!a.available && <p className="notice small" data-testid="tutorial-unavailable"><LuLock size={14} aria-hidden /> {a.reason}</p>}
              <div className="btn-row">
                <button type="button" className="btn primary" disabled={!a.available} onClick={() => start(t, false)} data-testid={`start-${t.id}`}>
                  {inProgress ? 'Reprendre' : prog?.done ? 'Refaire' : 'Commencer'}
                </button>
                {inProgress && a.available && <button type="button" className="btn" onClick={() => start(t, true)}>Recommencer</button>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
