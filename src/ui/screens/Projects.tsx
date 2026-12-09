import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LuArrowLeft, LuFilePlus2, LuSearch, LuStar, LuCopy, LuPencil, LuTrash2, LuArchiveRestore, LuDownload,
  LuUpload, LuFolder, LuBox, LuDatabase,
} from 'react-icons/lu';
import type { ProjectMeta } from '../../core/project/model';
import { createBackup, restoreBackup } from '../../core/storage/backup';
import { backend, downloadBlob, formatDate, projects, safeFileName, settings } from '../services';
import { useUi } from '../components/common';
import { TRASH_RETENTION_MS } from '../../core/storage/projects';

type Filter = 'all' | 'favorites' | 'trash' | { folder: string };

export function Projects({ navigate, autoImport }: { navigate: (h: string) => void; autoImport?: boolean }) {
  const ui = useUi();
  const [list, setList] = useState<ProjectMeta[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<'updated' | 'created' | 'name'>('updated');
  const fileRef = useRef<HTMLInputElement>(null);
  const backupRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(() => projects.list().then(setList).catch((e) => ui.toast(e.message, 'error')), [ui]);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => { if (autoImport) setTimeout(() => fileRef.current?.click(), 50); }, [autoImport]);

  const folders = Array.from(new Set(list.filter((p) => !p.deletedAt && p.folder).map((p): string => p.folder as string))).sort((a, b) => a.localeCompare(b, 'fr'));
  const q = query.trim().toLowerCase();
  const shown = list
    .filter((p) => (filter === 'trash' ? p.deletedAt !== null : p.deletedAt === null))
    .filter((p) => filter !== 'favorites' || p.favorite)
    .filter((p) => typeof filter !== 'object' || p.folder === filter.folder)
    .filter((p) => !q || p.name.toLowerCase().includes(q) || p.folder.toLowerCase().includes(q))
    .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name, 'fr') : sort === 'created' ? b.createdAt - a.createdAt : b.updatedAt - a.updatedAt);

  const act = async (fn: () => Promise<unknown>, msg?: string) => {
    try { await fn(); if (msg) ui.toast(msg, 'success'); } catch (e) { ui.toast((e as Error).message, 'error'); }
    refresh();
  };

  const create = async () => {
    const name = await ui.prompt({ title: 'Nouveau projet', defaultValue: 'Mon projet', confirmLabel: 'Créer' });
    if (name === null) return;
    const rec = await projects.create(name.trim() || 'Mon projet');
    if (typeof filter === 'object') await projects.updateMeta(rec.id, { folder: filter.folder });
    navigate('#/editeur/' + rec.id);
  };

  const rename = async (p: ProjectMeta) => {
    const name = await ui.prompt({ title: 'Renommer le projet', defaultValue: p.name, confirmLabel: 'Renommer' });
    if (name !== null && name.trim()) act(() => projects.updateMeta(p.id, { name }), 'Projet renommé.');
  };
  const moveFolder = async (p: ProjectMeta) => {
    const folder = await ui.prompt({ title: 'Classer dans un dossier', message: `Dossiers existants : ${folders.join(', ') || 'aucun'}. Laisse vide pour retirer du dossier.`, defaultValue: p.folder, confirmLabel: 'Classer' });
    if (folder !== null) act(() => projects.updateMeta(p.id, { folder: folder.trim().slice(0, 60) }), 'Projet classé.');
  };
  const trash = async (p: ProjectMeta) => {
    act(() => projects.moveToTrash(p.id), `« ${p.name} » a été placé dans la corbeille (conservé 30 jours).`);
  };
  const destroy = async (p: ProjectMeta) => {
    const ok = await ui.confirm({ title: 'Supprimer définitivement ?', message: `« ${p.name} » sera effacé pour toujours. Cette action est irréversible.`, confirmLabel: 'Supprimer définitivement', danger: true });
    if (ok) act(() => projects.deleteForever(p.id), 'Projet supprimé définitivement.');
  };
  const emptyTrash = async () => {
    const items = list.filter((p) => p.deletedAt !== null);
    if (!items.length) return;
    const ok = await ui.confirm({ title: 'Vider la corbeille ?', message: `${items.length} projet(s) seront effacés définitivement.`, confirmLabel: 'Vider la corbeille', danger: true });
    if (ok) act(async () => { for (const p of items) await projects.deleteForever(p.id); }, 'Corbeille vidée.');
  };
  const exportOne = async (p: ProjectMeta) => {
    try {
      downloadBlob(await projects.exportProject(p.id), safeFileName(p.name) + '.formalab.json', 'application/json');
    } catch (e) { ui.toast((e as Error).message, 'error'); }
  };
  const importFiles = async (files: FileList | null) => {
    for (const f of Array.from(files ?? [])) {
      try {
        const { record, warnings } = await projects.importProject(await f.text());
        ui.toast(`Projet « ${record.name} » importé.`, 'success');
        warnings.forEach((w) => ui.toast(w, 'error'));
      } catch (e) { ui.toast(`${f.name} : ${(e as Error).message}`, 'error'); }
    }
    if (fileRef.current) fileRef.current.value = '';
    refresh();
  };
  const exportBackup = async () => {
    const data = await createBackup(backend);
    downloadBlob(JSON.stringify(data), `formalab_sauvegarde_${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
    ui.toast(`Sauvegarde générale exportée (${data.projects.length} projets).`, 'success');
  };
  const importBackup = async (files: FileList | null) => {
    const f = files?.[0];
    if (backupRef.current) backupRef.current.value = '';
    if (!f) return;
    const withSettings = await ui.confirm({ title: 'Restaurer aussi les préférences ?', message: 'Les projets existants ne sont jamais écrasés : une version différente est ajoutée en copie « (restauré) ». Veux-tu aussi remplacer tes préférences (thème, niveau, imprimantes) par celles de la sauvegarde ?', confirmLabel: 'Oui, avec les préférences' });
    try {
      const r = await restoreBackup(backend, await f.text(), withSettings);
      if (r.settingsRestored) await settings.init();
      ui.toast(`Restauration : ${r.added} ajouté(s), ${r.copies} copie(s), ${r.identical} déjà présent(s).`, 'success');
    } catch (e) { ui.toast((e as Error).message, 'error'); }
    refresh();
  };

  const trashCount = list.filter((p) => p.deletedAt !== null).length;
  const isTrash = filter === 'trash';
  const daysLeft = (p: ProjectMeta) => Math.max(0, Math.ceil(((p.deletedAt ?? 0) + TRASH_RETENTION_MS - Date.now()) / 86400000));

  return (
    <div className="page projects">
      <header className="page-header">
        <button type="button" className="btn ghost" onClick={() => navigate('#/')}><LuArrowLeft size={18} /> Accueil</button>
        <h1>Mes projets</h1>
        <div className="header-actions">
          <button type="button" className="btn primary" onClick={create} data-testid="projects-new"><LuFilePlus2 size={18} /> Nouveau projet</button>
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}><LuUpload size={18} /> Importer un projet</button>
          <input ref={fileRef} type="file" accept=".json,application/json" multiple hidden onChange={(e) => importFiles(e.target.files)} />
        </div>
      </header>

      <div className="projects-layout">
        <nav className="side-filters" aria-label="Filtres">
          <button type="button" className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}><LuBox size={16} /> Tous les projets</button>
          <button type="button" className={filter === 'favorites' ? 'active' : ''} onClick={() => setFilter('favorites')}><LuStar size={16} /> Favoris</button>
          {folders.length > 0 && <p className="panel-subtitle">Dossiers</p>}
          {folders.map((f) => (
            <button key={f} type="button" className={typeof filter === 'object' && filter.folder === f ? 'active' : ''} onClick={() => setFilter({ folder: f })}><LuFolder size={16} /> {f}</button>
          ))}
          <button type="button" className={isTrash ? 'active' : ''} onClick={() => setFilter('trash')}><LuTrash2 size={16} /> Corbeille ({trashCount})</button>
          <div className="backup-box">
            <p className="panel-subtitle"><LuDatabase size={14} /> Sauvegarde générale</p>
            <button type="button" className="btn small" onClick={exportBackup}><LuDownload size={16} /> Exporter tout</button>
            <button type="button" className="btn small" onClick={() => backupRef.current?.click()}><LuUpload size={16} /> Restaurer</button>
            <input ref={backupRef} type="file" accept=".json,application/json" hidden onChange={(e) => importBackup(e.target.files)} />
            <p className="muted small">Projets et préférences dans un seul fichier. Une restauration n’écrase jamais un projet existant.</p>
          </div>
        </nav>

        <section className="projects-main">
          <div className="search-row">
            <label className="search">
              <LuSearch size={18} aria-hidden />
              <input type="search" placeholder="Rechercher un projet ou un dossier…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Rechercher" />
            </label>
            <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Trier par">
              <option value="updated">Dernière modification</option>
              <option value="created">Date de création</option>
              <option value="name">Nom</option>
            </select>
            {isTrash && trashCount > 0 && <button type="button" className="btn danger" onClick={emptyTrash}>Vider la corbeille</button>}
          </div>
          {shown.length === 0 ? (
            <div className="empty-state"><p>{isTrash ? 'La corbeille est vide.' : q ? 'Aucun projet ne correspond à ta recherche.' : 'Aucun projet ici.'}</p></div>
          ) : (
            <ul className="project-rows">
              {shown.map((p) => (
                <li key={p.id} className="project-row" data-testid="project-row">
                  <button type="button" className="pr-open" disabled={isTrash} onClick={() => navigate('#/editeur/' + p.id)} title={isTrash ? 'Restaure le projet pour l’ouvrir' : 'Ouvrir'}>
                    <span className="thumb small">{p.thumbnail ? <img src={p.thumbnail} alt="" /> : <LuBox size={24} aria-hidden />}</span>
                    <span className="pr-text">
                      <span className="pc-name">{p.favorite && <LuStar size={14} className="fav-inline" aria-label="Favori" />} {p.name}</span>
                      <span className="muted small">
                        {p.folder && <>📁 {p.folder} · </>}{p.objectCount} objet(s) · modifié le {formatDate(p.updatedAt)} · créé le {formatDate(p.createdAt)}
                        {isTrash && <> · suppression automatique dans {daysLeft(p)} j</>}
                      </span>
                    </span>
                  </button>
                  <div className="pr-actions">
                    {isTrash ? (
                      <>
                        <button type="button" className="btn small" onClick={() => act(() => projects.restore(p.id), 'Projet restauré.')}><LuArchiveRestore size={16} /> Restaurer</button>
                        <button type="button" className="btn small danger" onClick={() => destroy(p)}><LuTrash2 size={16} /> Supprimer définitivement</button>
                      </>
                    ) : (
                      <>
                        <button type="button" className="icon-btn" title={p.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'} aria-label="Favori" onClick={() => act(() => projects.updateMeta(p.id, { favorite: !p.favorite }))}><LuStar size={16} className={p.favorite ? 'filled' : ''} /><span>Favori</span></button>
                        <button type="button" className="icon-btn" title="Renommer" onClick={() => rename(p)}><LuPencil size={16} /><span>Renommer</span></button>
                        <button type="button" className="icon-btn" title="Classer dans un dossier" onClick={() => moveFolder(p)}><LuFolder size={16} /><span>Dossier</span></button>
                        <button type="button" className="icon-btn" title="Dupliquer" onClick={() => act(() => projects.duplicate(p.id), 'Projet dupliqué.')}><LuCopy size={16} /><span>Dupliquer</span></button>
                        <button type="button" className="icon-btn" title="Exporter le projet (.formalab.json)" onClick={() => exportOne(p)}><LuDownload size={16} /><span>Exporter</span></button>
                        <button type="button" className="icon-btn danger" title="Mettre à la corbeille" onClick={() => trash(p)}><LuTrash2 size={16} /><span>Corbeille</span></button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
