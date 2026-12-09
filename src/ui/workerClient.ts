/**
 * Client du Web Worker géométrique : exécution hors du fil principal, progression, ANNULATION (le worker est arrêté).
 * Si les Workers sont indisponibles ou échouent au démarrage, repli sur le fil principal (sans annulation possible).
 */
import type { WorkerRequest, WorkerResponse } from '../workers/geometry.worker';
import { importModelFile } from '../core/io/importMesh';
import { checkPrint } from '../core/print/checks';

export interface Job<T> { promise: Promise<T>; cancel: () => void; }
export class CancelledError extends Error { constructor() { super('Opération annulée.'); this.name = 'CancelledError'; } }

let seq = 0;

type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;

function run<T>(req: DistributiveOmit<WorkerRequest, 'id'>, transfer: Transferable[], onProgress: ((done: number, total: number) => void) | undefined, fallback: () => T | Promise<T>): Job<T> {
  let worker: Worker | null = null;
  let settled = false;
  let rejectFn: (e: Error) => void = () => {};
  const promise = new Promise<T>((resolve, reject) => {
    rejectFn = reject;
    try {
      worker = new Worker(new URL('./worker.js', document.baseURI), { type: 'module' });
    } catch { worker = null; }
    if (!worker) {
      setTimeout(() => { Promise.resolve().then(fallback).then(resolve, reject); }, 20);
      return;
    }
    const id = ++seq;
    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const m = e.data;
      if (m.id !== id) return;
      if (m.type === 'progress') onProgress?.(m.done, m.total);
      else if (m.type === 'result') { settled = true; worker?.terminate(); resolve(m.value as T); }
      else { settled = true; worker?.terminate(); reject(new Error(m.message)); }
    };
    worker.onerror = () => {
      // Le worker n'a pas pu démarrer : repli sur le fil principal.
      worker?.terminate(); worker = null;
      if (settled) return;
      settled = true;
      Promise.resolve().then(fallback).then(resolve, reject);
    };
    worker.postMessage({ ...req, id } as WorkerRequest, transfer);
  });
  return {
    promise,
    cancel: () => { if (settled) return; settled = true; worker?.terminate(); rejectFn(new CancelledError()); },
  };
}

export function importModelInWorker(fileName: string, buffer: ArrayBuffer): Job<Awaited<ReturnType<typeof importModelFile>>> {
  const copy = buffer.slice(0); // le fallback garde l'original utilisable
  return run({ type: 'import', fileName, buffer: copy }, [copy], undefined, () => importModelFile(fileName, buffer));
}

export function checkInWorker(objects: Parameters<typeof checkPrint>[0], printer: Parameters<typeof checkPrint>[1]['printer'], onProgress: (d: number, t: number) => void): Job<ReturnType<typeof checkPrint>> {
  return run({ type: 'check', objects, printer }, [], onProgress, () => checkPrint(objects, { printer, onProgress }));
}
