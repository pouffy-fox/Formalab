import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { settings } from './ui/services';
import './styles.css';

async function start() {
  await settings.init();
  createRoot(document.getElementById('root')!).render(<App />);
  document.getElementById('boot')?.remove();

  // PWA : le service worker met en cache l'application pour un usage hors connexion.
  // Il ne touche jamais aux données (IndexedDB) : une mise à jour ne peut pas effacer les projets.
  // En local (développement), il n'est activé qu'avec ?sw dans l'adresse.
  const allowSW = 'serviceWorker' in navigator &&
    (location.protocol === 'https:' || new URLSearchParams(location.search).has('sw'));
  if (allowSW) {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service worker non enregistré :', e));
  }
}

start().catch((e) => {
  const el = document.getElementById('boot');
  if (el) el.textContent = 'Impossible de démarrer FormaLab 3D : ' + (e?.message ?? e);
});
