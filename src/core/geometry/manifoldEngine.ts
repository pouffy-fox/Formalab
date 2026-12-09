import type { Mesh } from './mesh';
import type { BooleanEngine, BooleanOp } from './boolean';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __MANIFOLD_URL__: string | undefined;

let enginePromise: Promise<BooleanEngine> | null = null;

/** Charge le WebAssembly (une seule fois). Rejette si la bibliothèque est absente ou ne démarre pas. */
export function loadManifoldEngine(): Promise<BooleanEngine> {
  if (!enginePromise) enginePromise = init().catch((e) => { enginePromise = null; throw e; });
  return enginePromise;
}

async function loadModule(): Promise<{ factory: any; opts: Record<string, unknown> }> {
  if (typeof document !== 'undefined') {
    // Navigateur : fichiers copiés dans dist/manifold/ par le build.
    const rel = typeof __MANIFOLD_URL__ === 'string' ? __MANIFOLD_URL__ : '';
    if (!rel) throw new Error('La bibliothèque Manifold n’est pas incluse dans cette version de l’application.');
    const url = new URL(rel, document.baseURI).href;
    const mod: any = await import(/* @vite-ignore */ url);
    return { factory: mod.default ?? mod, opts: { locateFile: (p: string) => new URL(p, url).href } };
  }
  // Node (tests) : paquet npm.
  const name = 'manifold-3d';
  const mod: any = await import(/* @vite-ignore */ name);
  return { factory: mod.default ?? mod, opts: {} };
}

async function init(): Promise<BooleanEngine> {
  const { factory, opts } = await loadModule();
  const wasm: any = await factory(opts);
  wasm.setup();
  const { Manifold, Mesh: WMesh } = wasm;

  const toManifold = (m: Mesh) => {
    const mesh = new WMesh({ numProp: 3, vertProperties: new Float32Array(m.positions), triVerts: new Uint32Array(m.indices) });
    return typeof Manifold.ofMesh === 'function' ? Manifold.ofMesh(mesh) : new Manifold(mesh);
  };

  return {
    name: 'Manifold',
    async compute(op: BooleanOp, meshes: Mesh[]): Promise<Mesh> {
      const owned: any[] = [];
      try {
        const ms = meshes.map((m) => { const x = toManifold(m); owned.push(x); return x; });
        let acc = ms[0];
        for (let i = 1; i < ms.length; i++) {
          acc = op === 'union' ? acc.add(ms[i]) : op === 'subtract' ? acc.subtract(ms[i]) : acc.intersect(ms[i]);
          owned.push(acc);
        }
        const out = acc.getMesh();
        const n = out.numProp as number;
        const vp: Float32Array = out.vertProperties;
        const positions = new Float32Array((vp.length / n) * 3);
        for (let i = 0, j = 0; i < vp.length; i += n, j += 3) { positions[j] = vp[i]; positions[j + 1] = vp[i + 1]; positions[j + 2] = vp[i + 2]; }
        return { positions, indices: new Uint32Array(out.triVerts) };
      } finally {
        for (const o of owned) { try { o.delete(); } catch { /* déjà libéré */ } }
      }
    },
  };
}
