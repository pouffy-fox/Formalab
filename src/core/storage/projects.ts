import type { StorageBackend } from './backend';
import type { ProjectDoc, ProjectMeta, ProjectRecord } from '../project/model';
import { fromProjectFile, migrateDoc, newProjectRecord, toProjectFile, uid } from '../project/model';

/** Durée de conservation dans la corbeille avant suppression automatique (30 jours). */
export const TRASH_RETENTION_MS = 30 * 24 * 3600 * 1000;

export class ProjectRepository {
  constructor(private backend: StorageBackend) {}

  async list(): Promise<ProjectMeta[]> {
    const all = await this.backend.getAll<ProjectRecord>('projects');
    return all
      .map(({ doc: _doc, ...meta }) => meta)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async get(id: string): Promise<{ record: ProjectRecord; warnings: string[] } | null> {
    const rec = await this.backend.get<ProjectRecord>('projects', id);
    if (!rec) return null;
    const { doc, warnings } = migrateDoc(rec.doc);
    return { record: { ...rec, doc }, warnings };
  }

  async create(name = 'Nouveau projet'): Promise<ProjectRecord> {
    const rec = newProjectRecord(name);
    await this.backend.put('projects', rec.id, rec);
    return rec;
  }

  async saveDoc(id: string, doc: ProjectDoc, thumbnail?: string | null): Promise<ProjectRecord> {
    const rec = await this.backend.get<ProjectRecord>('projects', id);
    if (!rec) throw new Error('Projet introuvable : il a peut-être été supprimé définitivement.');
    const next: ProjectRecord = {
      ...rec,
      doc,
      objectCount: doc.objects.length,
      updatedAt: Date.now(),
      thumbnail: thumbnail === undefined ? rec.thumbnail : thumbnail,
    };
    await this.backend.put('projects', id, next);
    return next;
  }

  async updateMeta(id: string, patch: Partial<Pick<ProjectMeta, 'name' | 'favorite' | 'folder'>>): Promise<void> {
    const rec = await this.backend.get<ProjectRecord>('projects', id);
    if (!rec) return;
    const name = patch.name !== undefined ? patch.name.trim().slice(0, 120) || rec.name : rec.name;
    await this.backend.put('projects', id, { ...rec, ...patch, name });
  }

  async duplicate(id: string): Promise<ProjectRecord | null> {
    const rec = await this.backend.get<ProjectRecord>('projects', id);
    if (!rec) return null;
    const now = Date.now();
    const copy: ProjectRecord = { ...structuredClone(rec), id: uid(), name: `${rec.name} (copie)`, createdAt: now, updatedAt: now, favorite: false, deletedAt: null };
    await this.backend.put('projects', copy.id, copy);
    return copy;
  }

  async moveToTrash(id: string): Promise<void> {
    const rec = await this.backend.get<ProjectRecord>('projects', id);
    if (rec) await this.backend.put('projects', id, { ...rec, deletedAt: Date.now() });
  }

  async restore(id: string): Promise<void> {
    const rec = await this.backend.get<ProjectRecord>('projects', id);
    if (rec) await this.backend.put('projects', id, { ...rec, deletedAt: null });
  }

  /** Suppression définitive — l'interface doit demander confirmation avant l'appel. */
  async deleteForever(id: string): Promise<void> {
    await this.backend.delete('projects', id);
  }

  async purgeExpiredTrash(now = Date.now()): Promise<number> {
    const all = await this.list();
    const expired = all.filter((p) => p.deletedAt !== null && now - p.deletedAt > TRASH_RETENTION_MS);
    for (const p of expired) await this.backend.delete('projects', p.id);
    return expired.length;
  }

  async exportProject(id: string): Promise<string> {
    const rec = await this.backend.get<ProjectRecord>('projects', id);
    if (!rec) throw new Error('Projet introuvable.');
    return JSON.stringify(toProjectFile(rec), null, 1);
  }

  async importProject(json: string): Promise<{ record: ProjectRecord; warnings: string[] }> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      throw new Error('Le fichier est illisible (JSON invalide).');
    }
    const res = fromProjectFile(parsed);
    await this.backend.put('projects', res.record.id, res.record);
    return res;
  }
}
