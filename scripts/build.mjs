// Build de production : esbuild (JS + CSS) → dist/, copie de public/, génération du service worker.
// Usage : node scripts/build.mjs [--watch] [--serve]
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('..', import.meta.url).pathname;
const dist = join(root, 'dist');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const watch = process.argv.includes('--watch') || process.argv.includes('--serve');
const serve = process.argv.includes('--serve');

// Manifold (opérations booléennes) : dépendance installée par `npm install`. Ses fichiers (glue JS + manifold.wasm)
// sont copiés tels quels dans dist/manifold/ et chargés À LA DEMANDE par le navigateur (import dynamique d'URL) :
// pas de bundling du WebAssembly, pas de téléchargement tant qu'on ne combine pas d'objets, et mise en cache hors ligne
// par le service worker. Si la bibliothèque est absente (environnement sans réseau), les booléens sont signalés indisponibles.
let manifoldEntry = null;
try { manifoldEntry = fileURLToPath(import.meta.resolve('manifold-3d')); } catch { /* absente */ }
const REQUIRE_MANIFOLD = process.env.REQUIRE_MANIFOLD === '1';
if (!manifoldEntry && REQUIRE_MANIFOLD) { console.error('REQUIRE_MANIFOLD=1 mais « manifold-3d » est introuvable : npm install a-t-il réussi ?'); process.exit(1); }
console.log(manifoldEntry ? `Manifold trouvé : ${manifoldEntry}` : 'Manifold ABSENT : les opérations booléennes seront signalées indisponibles.');
const MANIFOLD_URL = manifoldEntry ? './manifold/' + basename(manifoldEntry) : '';

const options = {
  entryPoints: { app: join(root, 'src/main.tsx'), worker: join(root, 'src/workers/geometry.worker.ts') },
  outdir: dist,
  bundle: true,
  format: 'esm',
  target: ['es2020', 'chrome90', 'firefox90', 'safari15'],
  jsx: 'automatic',
  minify: !watch,
  sourcemap: watch ? 'inline' : 'linked',
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __MANIFOLD_URL__: JSON.stringify(MANIFOLD_URL), 'process.env.NODE_ENV': JSON.stringify(watch ? 'development' : 'production') },
  legalComments: 'linked',
  logLevel: 'info',
};

function listFiles(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? listFiles(p) : [p];
  });
}

function finalize() {
  cpSync(join(root, 'public'), dist, { recursive: true });
  if (manifoldEntry) {
    const dir = dirname(manifoldEntry);
    mkdirSync(join(dist, 'manifold'), { recursive: true });
    for (const f of readdirSync(dir)) if (/\.(m?js|wasm)$/.test(f) && statSync(join(dir, f)).isFile()) cpSync(join(dir, f), join(dist, 'manifold', f));
    if (!readdirSync(join(dist, 'manifold')).some((f) => f.endsWith('.wasm'))) { console.error('Aucun fichier .wasm trouvé à côté de ' + manifoldEntry); process.exit(1); }
  }
  // Service worker : liste exacte des fichiers + empreinte de version.
  const files = listFiles(dist).map((f) => relative(dist, f)).filter((f) => !f.endsWith('.map') && f !== 'sw.js' && !f.endsWith('.LEGAL.txt'));
  const hash = createHash('sha256');
  for (const f of files.sort()) hash.update(f).update(readFileSync(join(dist, f)));
  const version = `${pkg.version}-${hash.digest('hex').slice(0, 10)}`;
  const sw = readFileSync(join(root, 'scripts/sw.template.js'), 'utf8')
    .replace('__VERSION__', version)
    .replace('__FILES__', JSON.stringify(['./', ...files.filter((f) => f !== 'index.html').map((f) => './' + f), './index.html']));
  writeFileSync(join(dist, 'sw.js'), sw);
  writeFileSync(join(dist, '.nojekyll'), '');
  console.log(`dist/ prêt — version ${version} — ${files.length} fichiers en cache.`);
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
if (watch) {
  const ctx = await esbuild.context({ ...options, plugins: [{ name: 'finalize', setup(b) { b.onEnd((r) => { if (!r.errors.length) finalize(); }); } }] });
  await ctx.watch();
  if (serve) {
    const { port } = await ctx.serve({ servedir: dist, port: 5173 });
    console.log(`Serveur de développement : http://localhost:${port}/`);
  }
} else {
  await esbuild.build(options);
  finalize();
}
