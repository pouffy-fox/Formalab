import type { StorageBackend } from './backend';
import type { ProjectRecord } from '../project/model';
import { PROJECT_FORMAT_VERSION, docToJSON, migrateDoc, uid } from '../project/model';
import type { AppSettings } from './settings';
import { sanitizeSettings } from './settings';

/** Sauvegarde générale : tous les projets (corbeille comprise) + préférences. */
export interface BackupFile {
  app: 'FormaLab 3D';
  type: 'backup';
  formatVersion: number;
  exportedAt: string;
  projects: ProjectRecord[];
  settings: AppSettings;
}

export async function createBackup(b: StorageBackend): Promise<BackupFile> {
  const projects = (await b.getAll<ProjectRecord>('projects')).map((p) => ({ ...p, doc: docToJSON(p.doc) as ProjectRecord['doc'] }));
  const settings = sanitizeSettings(await b.get<Partial<AppSettings>>('settings', 'app'));
  return { app: 'FormaLab 3D', type: 'backup', formatVersion: PROJECT_FORMAT_VERSION, exportedAt: new Date().toISOString(), projects, settings };
}

export interface RestoreReport {
  added: number;
  /** Projets dont une version différente existait déjà : restaurés en copie, rien n'est écrasé. */
  copies: number;
  identical: number;
  settingsRestored: boolean;
  warnings: string[];
}

/**
 * Restauration NON destructive : aucun projet existant n'est écrasé.
 * Un projet déjà présent mais différent est ajouté en copie (« restauré »).
 */
export async function restoreBackup(b: StorageBackend, json: string, restoreSettings: boolean): Promise<RestoreReport> {
  let data: Partial<BackupFile>;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('Le fichier de sauvegarde est illisible (JSON invalide).');
  }
  if (data?.app !== 'FormaLab 3D' || data.type !== 'backup' || !Array.isArray(data.projects)) {
    throw new Error('Ce fichier n’est pas une sauvegarde générale FormaLab 3D.');
  }
  const report: RestoreReport = { added: 0, copies: 0, identical: 0, settingsRestored: false, warnings: [] };
  for (const raw of data.projects) {
    if (!raw || typeof raw.id !== 'string') continue;
    const { doc, warnings } = migrateDoc(raw.doc);
    report.warnings.push(...warnings.map((w) => `${raw.name ?? '?'} : ${w}`));
    const rec: ProjectRecord = { ...raw, doc, objectCount: doc.objects.length };
    const existing = await b.get<ProjectRecord>('projects', rec.id);
    if (!existing) {
      await b.put('projects', rec.id, rec);
      report.added++;
    } else if (existing.updatedAt === rec.updatedAt && JSON.stringify(docToJSON(migrateDoc(existing.doc).doc)) === JSON.stringify(docToJSON(rec.doc))) {
      report.identical++;
    } else {
      const copy = { ...rec, id: uid(), name: `${rec.name} (restauré)` };
      await b.put('projects', copy.id, copy);
      report.copies++;
    }
  }
  if (restoreSettings && data.settings) {
    await b.put('settings', 'app', sanitizeSettings(data.settings));
    report.settingsRestored = true;
  }
  return report;
}
