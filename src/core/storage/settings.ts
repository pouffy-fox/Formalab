import type { StorageBackend } from './backend';
import type { Level } from '../geometry/shapes';
import type { PrinterProfile } from '../printers/profiles';
import { DEFAULT_PROFILES, NEPTUNE_4_PRO, sanitizeProfile } from '../printers/profiles';

export type ThemePref = 'system' | 'light' | 'dark';

export interface AppSettings {
  theme: ThemePref;
  /** Facteur de taille du texte (1 = 100 %). */
  textScale: number;
  level: Level;
  /** Affiche automatiquement les explications des outils. */
  autoExplain: boolean;
  reducedMotion: boolean;
  gridStep: number;
  snap: boolean;
  rotationStep: number;
  showGrid: boolean;
  showAxes: boolean;
  showDimensions: boolean;
  printers: PrinterProfile[];
  activePrinterId: string;
  helpOpen: boolean;
  /** Progression des tutoriels : étape en cours, terminé ou non, projet d'entraînement. */
  tutorials: Record<string, TutorialProgress>;
}

export interface TutorialProgress { step: number; done: boolean; projectId?: string; updatedAt: number }

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  textScale: 1,
  level: 'debutant',
  autoExplain: true,
  reducedMotion: false,
  gridStep: 1,
  snap: true,
  rotationStep: 15,
  showGrid: true,
  showAxes: true,
  showDimensions: true,
  printers: DEFAULT_PROFILES,
  activePrinterId: NEPTUNE_4_PRO.id,
  helpOpen: true,
  tutorials: {},
};

function sanitizeTutorials(raw: unknown): Record<string, TutorialProgress> {
  const out: Record<string, TutorialProgress> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, v] of Object.entries(raw as Record<string, Partial<TutorialProgress>>)) {
    if (!v || typeof v !== 'object') continue;
    const step = Math.max(0, Math.floor(Number(v.step)));
    out[id] = {
      step: Number.isFinite(step) ? step : 0,
      done: v.done === true,
      projectId: typeof v.projectId === 'string' ? v.projectId : undefined,
      updatedAt: Number.isFinite(Number(v.updatedAt)) ? Number(v.updatedAt) : 0,
    };
  }
  return out;
}

export function sanitizeSettings(raw: Partial<AppSettings> | undefined): AppSettings {
  const r = { ...DEFAULT_SETTINGS, ...(raw ?? {}) };
  const printers = Array.isArray(r.printers) && r.printers.length
    ? r.printers.map((p) => sanitizeProfile(p))
    : DEFAULT_PROFILES;
  if (!printers.some((p) => p.id === NEPTUNE_4_PRO.id)) printers.unshift(NEPTUNE_4_PRO);
  const num = (v: unknown, d: number, min: number, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
  };
  return {
    theme: ['system', 'light', 'dark'].includes(r.theme) ? r.theme : 'system',
    textScale: num(r.textScale, 1, 0.85, 1.5),
    level: ['debutant', 'intermediaire', 'avance'].includes(r.level) ? r.level : 'debutant',
    autoExplain: r.autoExplain !== false,
    reducedMotion: !!r.reducedMotion,
    gridStep: num(r.gridStep, 1, 0.01, 50),
    snap: r.snap !== false,
    rotationStep: num(r.rotationStep, 15, 0.1, 90),
    showGrid: r.showGrid !== false,
    showAxes: r.showAxes !== false,
    showDimensions: r.showDimensions !== false,
    printers,
    activePrinterId: printers.some((p) => p.id === r.activePrinterId) ? r.activePrinterId : printers[0].id,
    helpOpen: r.helpOpen !== false,
    tutorials: sanitizeTutorials(r.tutorials),
  };
}

export async function loadSettings(b: StorageBackend): Promise<AppSettings> {
  try {
    return sanitizeSettings(await b.get<Partial<AppSettings>>('settings', 'app'));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(b: StorageBackend, s: AppSettings): Promise<void> {
  await b.put('settings', 'app', s);
}
