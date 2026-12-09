/** Profils d'imprimantes. Valeurs indicatives : le slicer reste la référence. */
export interface PrinterProfile {
  id: string;
  name: string;
  /** Volume d'impression nominal (mm). */
  bedX: number;
  bedY: number;
  maxZ: number;
  nozzle: number;
  layerHeight: number;
  material: string;
  /** Jeu d'assemblage indicatif conseillé entre deux pièces (mm). */
  clearance: number;
  /** Marge de sécurité sur le bord du plateau (mm). */
  margin: number;
  builtin?: boolean;
}

export const NEPTUNE_4_PRO: PrinterProfile = {
  id: 'elegoo-neptune-4-pro',
  name: 'Elegoo Neptune 4 Pro',
  bedX: 225,
  bedY: 225,
  maxZ: 265,
  nozzle: 0.4,
  layerHeight: 0.2,
  material: 'PLA',
  clearance: 0.2,
  margin: 5,
  builtin: true,
};

export const DEFAULT_PROFILES: PrinterProfile[] = [NEPTUNE_4_PRO];

export function sanitizeProfile(p: Partial<PrinterProfile>, fallback: PrinterProfile = NEPTUNE_4_PRO): PrinterProfile {
  const num = (v: unknown, d: number, min: number, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
  };
  return {
    id: typeof p.id === 'string' && p.id ? p.id : fallback.id,
    name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : fallback.name,
    bedX: num(p.bedX, fallback.bedX, 20, 2000),
    bedY: num(p.bedY, fallback.bedY, 20, 2000),
    maxZ: num(p.maxZ, fallback.maxZ, 20, 2000),
    nozzle: num(p.nozzle, fallback.nozzle, 0.1, 2),
    layerHeight: num(p.layerHeight, fallback.layerHeight, 0.04, 1.2),
    material: typeof p.material === 'string' && p.material ? p.material : fallback.material,
    clearance: num(p.clearance, fallback.clearance, 0, 2),
    margin: num(p.margin, fallback.margin, 0, 50),
    builtin: p.builtin,
  };
}
