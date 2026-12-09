import type { BooleanEngine } from './boolean';

export type BooleanAvailability = { state: 'loading' } | { state: 'ready'; engine: BooleanEngine } | { state: 'unavailable'; reason: string };

let current: BooleanAvailability = { state: 'loading' };
let started = false;
const listeners = new Set<() => void>();

/** Lance le chargement (une seule fois). Le WebAssembly n'est téléchargé qu'à la première demande. */
export function initBooleans(loader: () => Promise<BooleanEngine> = () => import('./manifoldEngine').then((m) => m.loadManifoldEngine())) {
  if (started) return;
  started = true;
  loader()
    .then((engine) => { current = { state: 'ready', engine }; })
    .catch((e) => { current = { state: 'unavailable', reason: String((e as Error)?.message ?? e) }; })
    .finally(() => listeners.forEach((l) => l()));
}
export const getBooleanAvailability = () => current;
export const subscribeBooleans = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
