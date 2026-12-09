import { useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import {
  LuFilePlus2, LuFolderOpen, LuGraduationCap, LuWand, LuPencil, LuLibrary, LuShieldCheck, LuSettings,
  LuStar, LuClock, LuBox, LuFileUp, LuBookOpen,
} from 'react-icons/lu';
import type { ProjectMeta } from '../../core/project/model';
import { formatDate, projects, settings } from '../services';
import { TUTORIALS } from '../../pedagogy/tutorials';
import { useSettings, useUi } from '../components/common';

type IconType = ComponentType<{ size?: number; 'aria-hidden'?: boolean }>;

interface Card { icon: IconType; title: string; text: string; action?: () => void; phase?: string; testId?: string }

export function Home({ navigate }: { navigate: (h: string) => void }) {
  const ui = useUi();
  const s = useSettings();
  const [list, setList] = useState<ProjectMeta[] | null>(null);

  useEffect(() => {
    projects.purgeExpiredTrash().catch(() => 0);
    projects.list().then(setList).catch((e) => { ui.toast('Lecture des projets impossible : ' + e.message, 'error'); setList([]); });
  }, [ui]);

  const newProject = async () => {
    const name = await ui.prompt({ title: 'Nouveau projet', message: 'Donne un nom à ton projet (modifiable plus tard).', defaultValue: 'Mon projet', confirmLabel: 'Créer' });
    if (name === null) return;
    const rec = await projects.create(name.trim() || 'Mon projet');
    navigate('#/editeur/' + rec.id);
  };

  const importModel = async () => {
    const rec = await projects.create('Modèle importé');
    navigate('#/editeur/' + rec.id + '?import=1');
  };

  const active = (list ?? []).filter((p) => p.deletedAt === null);
  const recent = active.slice(0, 6);
  const favorites = active.filter((p) => p.favorite);
  const printer = settings.activePrinter();

  const checkPrint = () => {
    if (recent[0]) navigate('#/editeur/' + recent[0].id + '?onglet=verifier');
    else ui.toast('Crée ou importe d’abord un modèle : la vérification s’applique à un projet.', 'info');
  };

  const cards: Card[] = [
    { icon: LuFilePlus2, title: 'Nouveau projet', text: 'Partir d’un plateau vide.', action: newProject, testId: 'new-project' },
    { icon: LuFolderOpen, title: 'Mes projets', text: 'Ouvrir, rechercher, classer, restaurer.', action: () => navigate('#/projets') },
    { icon: LuBox, title: 'Création libre', text: 'Modéliser librement avec les formes de base.', action: newProject },
    { icon: LuFileUp, title: 'Importer un projet', text: 'Ouvrir un fichier .formalab.json.', action: () => navigate('#/projets?import=1') },
    { icon: LuGraduationCap, title: 'Apprendre la modélisation', text: 'Parcours interactifs dans le vrai éditeur.', action: () => navigate('#/tutoriels'), testId: 'tutorials' },
    { icon: LuWand, title: 'Création guidée', text: 'Porte-clés, boîte, support… en quelques questions.', action: () => navigate('#/creation'), testId: 'guided' },
    { icon: LuPencil, title: 'Modifier un modèle existant', text: 'Importer un STL et le retoucher.', action: importModel, testId: 'import-model' },
    { icon: LuLibrary, title: 'Bibliothèque de modèles', text: 'Tes formes et créations réutilisables (pas encore développée).', phase: 'à venir' },
    { icon: LuShieldCheck, title: 'Vérification avant impression', text: 'Analyser un projet : plateau, volume, maillage, parois fines.', action: checkPrint, testId: 'check-print' },
    { icon: LuBookOpen, title: 'Glossaire', text: 'Les mots de la 3D et de l’impression, expliqués simplement.', action: () => navigate('#/glossaire'), testId: 'glossary' },
    { icon: LuSettings, title: 'Paramètres', text: 'Thème, texte, niveau, imprimante.', action: () => navigate('#/parametres') },
  ];

  return (
    <div className="page home">
      <header className="page-header">
        <div className="brand">
          <img src="icons/icon.svg" alt="" width={40} height={40} />
          <div>
            <h1>FormaLab 3D</h1>
            <p className="muted">Modéliser pour l’impression 3D, pas à pas.</p>
          </div>
        </div>
        <div className="header-info">
          <span className="chip" title="Niveau d'utilisation">Niveau : {s.level === 'debutant' ? 'débutant' : s.level === 'intermediaire' ? 'intermédiaire' : 'avancé'}</span>
          <span className="chip" title="Imprimante active">{printer.name} — {printer.bedX} × {printer.bedY} × {printer.maxZ} mm</span>
        </div>
      </header>

      <section aria-labelledby="h-actions">
        <h2 id="h-actions" className="section-title">Que veux-tu faire ?</h2>
        <div className="card-grid">
          {cards.map((c) => {
            const Icon = c.icon;
            const disabled = !c.action;
            return (
              <button key={c.title} type="button" className={`action-card ${disabled ? 'soon' : ''}`} disabled={disabled}
                onClick={c.action} data-testid={c.testId} title={disabled ? `Disponible en ${c.phase} — voir la feuille de route` : c.text}>
                <Icon size={28} aria-hidden />
                <span className="ac-title">{c.title}</span>
                <span className="ac-text">{c.text}</span>
                {disabled && <span className="badge">Bientôt · {c.phase}</span>}
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="h-recent">
        <h2 id="h-recent" className="section-title"><LuClock size={18} aria-hidden /> Projets récents</h2>
        {list === null ? <p className="muted">Chargement…</p> : recent.length === 0 ? (
          <div className="empty-state">
            <p>Aucun projet pour l’instant.</p>
            <button type="button" className="btn primary" onClick={newProject}>Créer mon premier projet</button>
          </div>
        ) : (
          <div className="project-grid">{recent.map((p) => <ProjectCard key={p.id} p={p} onOpen={() => navigate('#/editeur/' + p.id)} />)}</div>
        )}
      </section>

      {favorites.length > 0 && (
        <section aria-labelledby="h-fav">
          <h2 id="h-fav" className="section-title"><LuStar size={18} aria-hidden /> Favoris</h2>
          <div className="project-grid">{favorites.map((p) => <ProjectCard key={p.id} p={p} onOpen={() => navigate('#/editeur/' + p.id)} />)}</div>
        </section>
      )}

      <section aria-labelledby="h-progress" className="two-cols">
        <div className="panel-card">
          <h2 id="h-progress" className="section-title">Ta progression</h2>
          <p><strong>{active.length}</strong> projet(s) créé(s).</p>
          <p><strong>{TUTORIALS.filter((t) => s.tutorials[t.id]?.done).length}</strong> tutoriel(s) terminé(s) sur {TUTORIALS.length}.</p>
          {TUTORIALS.filter((t) => s.tutorials[t.id] && !s.tutorials[t.id].done && s.tutorials[t.id].projectId).map((t) => (
            <p key={t.id}>En cours : <button type="button" className="link-btn" onClick={() => navigate(`#/editeur/${s.tutorials[t.id].projectId}?tuto=${t.id}`)}>{t.title}</button></p>
          ))}
          <p className="muted small">Les compétences et les défis ne sont pas encore développés.</p>
        </div>
        <div className="panel-card">
          <h2 className="section-title">Suggestion pour débuter</h2>
          <p>Crée une <strong>plaque de 60 × 25 × 4 mm</strong> : ajoute un « Pavé droit », puis saisis ses dimensions dans le panneau de droite. Exporte-la en STL et ouvre-la dans ton slicer.</p>
        </div>
      </section>

      <footer className="page-footer muted small">
        Tes projets sont enregistrés dans ce navigateur. Pense à exporter une sauvegarde depuis « Mes projets ».
      </footer>
    </div>
  );
}

export function ProjectCard({ p, onOpen }: { p: ProjectMeta; onOpen: () => void }) {
  return (
    <button type="button" className="project-card" onClick={onOpen} data-testid="project-card">
      <div className="thumb">
        {p.thumbnail ? <img src={p.thumbnail} alt="" /> : <LuBox size={36} aria-hidden />}
        {p.favorite && <LuStar className="fav-star" size={16} aria-label="Favori" />}
      </div>
      <span className="pc-name">{p.name}</span>
      <span className="pc-meta muted">{p.objectCount} objet(s) · {formatDate(p.updatedAt)}</span>
    </button>
  );
}
