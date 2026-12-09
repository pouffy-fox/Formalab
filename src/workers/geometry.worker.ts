/// Travaux lourds hors du fil principal : import STL et vérification avant impression.
import { importModelFile } from '../core/io/importMesh';
import { checkPrint } from '../core/print/checks';

export type WorkerRequest =
  | { id: number; type: 'import'; fileName: string; buffer: ArrayBuffer }
  | { id: number; type: 'check'; objects: Parameters<typeof checkPrint>[0]; printer: Parameters<typeof checkPrint>[1]['printer'] };
export type WorkerResponse =
  | { id: number; type: 'progress'; done: number; total: number }
  | { id: number; type: 'result'; value: unknown }
  | { id: number; type: 'error'; message: string };

const ctx = self as unknown as { onmessage: ((e: MessageEvent<WorkerRequest>) => void | Promise<void>) | null; postMessage: (m: WorkerResponse, t?: Transferable[]) => void };
ctx.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'import') {
      const r = await importModelFile(m.fileName, m.buffer);
      ctx.postMessage({ id: m.id, type: 'result', value: r }, r.flatMap((x) => [x.result.mesh.positions.buffer, x.result.mesh.indices.buffer]));
    } else if (m.type === 'check') {
      let last = 0;
      const report = checkPrint(m.objects, { printer: m.printer, onProgress: (done, total) => {
        const now = Date.now();
        if (now - last > 50 || done === total) { last = now; ctx.postMessage({ id: m.id, type: 'progress', done, total }); }
      } });
      ctx.postMessage({ id: m.id, type: 'result', value: report });
    }
  } catch (err) {
    ctx.postMessage({ id: m.id, type: 'error', message: (err as Error).message });
  }
};
