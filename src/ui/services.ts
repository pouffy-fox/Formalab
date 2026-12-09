import { IndexedDBBackend, requestPersistentStorage } from '../core/storage/backend';
import type { StorageBackend } from '../core/storage/backend';
import { ProjectRepository } from '../core/storage/projects';
import type { AppSettings } from '../core/storage/settings';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, sanitizeSettings } from '../core/storage/settings';
import type { PrinterProfile } from '../core/printers/profiles';

export const backend: StorageBackend = new IndexedDBBackend();
export const projects = new ProjectRepository(backend);

type Listener = () => void;

/** Préférences de l'application, persistées dans IndexedDB. */
class SettingsStore {
  private value: AppSettings = DEFAULT_SETTINGS;
  private listeners = new Set<Listener>();
  ready = false;

  async init() {
    this.value = await loadSettings(backend);
    this.ready = true;
    applyAppearance(this.value);
    this.listeners.forEach((l) => l());
    requestPersistentStorage();
  }
  get = (): AppSettings => this.value;
  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  update(patch: Partial<AppSettings>) {
    this.value = sanitizeSettings({ ...this.value, ...patch });
    applyAppearance(this.value);
    this.listeners.forEach((l) => l());
    // Écriture immédiate : une préférence ne doit pas être perdue si la page se ferme juste après.
    saveSettings(backend, this.value).catch(console.error);
  }
  activePrinter(): PrinterProfile {
    return this.value.printers.find((p) => p.id === this.value.activePrinterId) ?? this.value.printers[0];
  }
}

export const settings = new SettingsStore();

const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
media?.addEventListener('change', () => applyAppearance(settings.get()));

export function isDark(s: AppSettings): boolean {
  return s.theme === 'dark' || (s.theme === 'system' && !!media?.matches);
}

function applyAppearance(s: AppSettings) {
  const root = document.documentElement;
  root.dataset.theme = isDark(s) ? 'dark' : 'light';
  root.style.setProperty('--text-scale', String(s.textScale));
  root.dataset.reducedMotion = s.reducedMotion ? 'true' : 'false';
  root.dataset.level = s.level;
  try { localStorage.setItem('formalab-theme', root.dataset.theme); } catch { /* stockage indisponible */ }
}

export function downloadBlob(data: BlobPart, filename: string, type: string) {
  const blob = new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function safeFileName(name: string): string {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 _.-]/g, '').trim().replace(/\s+/g, '_') || 'formalab';
}

export const formatDate = (t: number) =>
  new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
