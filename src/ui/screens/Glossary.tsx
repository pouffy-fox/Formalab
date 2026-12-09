import { useMemo, useState } from 'react';
import { LuArrowLeft, LuSearch, LuX } from 'react-icons/lu';
import type { GlossaryCategory } from '../../pedagogy/glossary';
import { CATEGORY_LABELS, GLOSSARY, GLOSSARY_MAP, searchGlossary } from '../../pedagogy/glossary';

const CATS: (GlossaryCategory | 'all')[] = ['all', 'modelisation', 'impression', 'fichiers'];

export function Glossary({ navigate, initialTerm }: { navigate: (h: string) => void; initialTerm?: string }) {
  const [query, setQuery] = useState(() => (initialTerm && GLOSSARY_MAP[initialTerm] ? GLOSSARY_MAP[initialTerm].term : ''));
  const [cat, setCat] = useState<GlossaryCategory | 'all'>('all');
  const results = useMemo(() => searchGlossary(query, cat), [query, cat]);
  const count = (c: GlossaryCategory | 'all') => (c === 'all' ? GLOSSARY.length : GLOSSARY.filter((e) => e.category === c).length);

  const goTo = (id: string) => {
    setCat('all');
    setQuery(GLOSSARY_MAP[id].term);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="page glossary">
      <header className="page-header">
        <button type="button" className="btn ghost" onClick={() => navigate('#/')}><LuArrowLeft size={18} /> Accueil</button>
        <h1>Glossaire</h1>
      </header>
      <p className="muted">Les mots de la 3D et de l’impression, expliqués simplement. {GLOSSARY.length} définitions, consultables hors connexion.</p>

      <div className="search-row">
        <label className="search">
          <LuSearch size={18} aria-hidden />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un mot (ex. : surplomb, STL, échelle)…" aria-label="Rechercher dans le glossaire" data-testid="glossary-search" />
          {query && <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="Effacer la recherche"><LuX size={16} /></button>}
        </label>
      </div>
      <div className="chip-row" role="group" aria-label="Catégories">
        {CATS.map((c) => (
          <button key={c} type="button" className={`chip${cat === c ? ' active' : ''}`} aria-pressed={cat === c} onClick={() => setCat(c)}>
            {c === 'all' ? 'Tout' : CATEGORY_LABELS[c]} ({count(c)})
          </button>
        ))}
      </div>

      {results.length === 0 ? (
        <p className="notice">Aucun mot ne correspond à « {query} ». Essaie un mot plus court ou une autre orthographe.</p>
      ) : (
        <ul className="glossary-list" data-testid="glossary-list">
          {results.map((e) => (
            <li key={e.id} className="panel-card glossary-entry" id={`g-${e.id}`} data-testid="glossary-entry">
              <div className="glossary-head">
                <h2>{e.term}</h2>
                <span className="chip">{CATEGORY_LABELS[e.category]}</span>
              </div>
              <p>{e.definition}</p>
              {e.example && <p className="glossary-example"><strong>Exemple :</strong> {e.example}</p>}
              {e.see?.length ? (
                <p className="glossary-see">Voir aussi :{' '}
                  {e.see.map((s, i) => (
                    <span key={s}>{i > 0 && ', '}<button type="button" className="link-btn" onClick={() => goTo(s)}>{GLOSSARY_MAP[s].term}</button></span>
                  ))}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
