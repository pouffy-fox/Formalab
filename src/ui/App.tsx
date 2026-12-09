import { useEffect, useState, useSyncExternalStore } from 'react';
import { Component } from 'react';
import type { ReactNode } from 'react';
import { settings } from './services';
import { UiProvider } from './components/common';
import { Home } from './screens/Home';
import { Projects } from './screens/Projects';
import { Editor } from './screens/Editor';
import { SettingsScreen } from './screens/Settings';
import { Glossary } from './screens/Glossary';
import { Tutorials } from './screens/Tutorials';
import { Guided } from './screens/Guided';

function useHash(): string {
  const [hash, setHash] = useState(location.hash || '#/');
  useEffect(() => {
    const on = () => setHash(location.hash || '#/');
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return hash;
}

const navigate = (h: string) => { location.hash = h; };

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error(error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="center-message" role="alert">
        <h2>Une erreur inattendue s’est produite</h2>
        <p className="muted">{this.state.error.message}</p>
        <p>Tes projets sont enregistrés automatiquement : rien n’est perdu.</p>
        <button type="button" className="btn primary" onClick={() => { this.setState({ error: null }); navigate('#/'); }}>Revenir à l’accueil</button>
      </div>
    );
  }
}

export function App() {
  const hash = useHash();
  useSyncExternalStore(settings.subscribe, settings.get);
  const [path, query = ''] = hash.slice(1).split('?');
  const params = new URLSearchParams(query);
  const parts = path.split('/').filter(Boolean);
  let screen: ReactNode;
  if (parts[0] === 'editeur' && parts[1]) screen = <Editor projectId={decodeURIComponent(parts[1])} navigate={navigate} autoImport={params.get('import') === '1'} tutorialId={params.get('tuto') ?? undefined} initialTab={params.get('onglet') === 'verifier' ? 'check' : undefined} />;
  else if (parts[0] === 'projets') screen = <Projects navigate={navigate} autoImport={params.get('import') === '1'} />;
  else if (parts[0] === 'creation') screen = <Guided navigate={navigate} />;
  else if (parts[0] === 'tutoriels') screen = <Tutorials navigate={navigate} />;
  else if (parts[0] === 'parametres') screen = <SettingsScreen navigate={navigate} />;
  else if (parts[0] === 'glossaire') screen = <Glossary navigate={navigate} initialTerm={parts[1] ? decodeURIComponent(parts[1]) : undefined} />;
  else screen = <Home navigate={navigate} />;
  return (
    <UiProvider>
      <ErrorBoundary key={parts[0] ?? 'home'}>{screen}</ErrorBoundary>
    </UiProvider>
  );
}
