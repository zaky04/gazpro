import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { DbErrorScreen } from './components/DbErrorScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';
import './themes.css';
import { db } from './db/db';
import { ensureSeeded } from './db/seed';
import { markDbOutdated } from './lib/dbstatus';
import { requireActor } from './lib/actor';
import { setupPwa } from './lib/pwa';
import { backClose } from './lib/back-close';
import { applyTheme, readDeviceTheme } from './lib/theme';
import { requestPersistence } from './lib/storage';

async function start() {
  applyTheme(readDeviceTheme());
  const root = createRoot(document.getElementById('root')!);
  try {
    await ensureSeeded();
  } catch (error) {
    // M6 : sans base, l'application ne peut rien faire de fiable. On l'explique au lieu
    // d'afficher une interface vide qui laisserait croire que les données ont disparu.
    console.error('Initialisation de la base impossible :', error);
    root.render(<DbErrorScreen error={error} />);
    return;
  }
  // H4 : un autre onglet (ou une autre fenêtre installée) vient de mettre la base à une
  // version plus récente. La connexion de cet onglet doit se fermer (le comportement par
  // défaut de Dexie, conservé : ne surtout pas renvoyer `false`, cela bloquerait la mise à
  // niveau dans l'autre onglet) ; on prévient simplement l'utilisateur de recharger.
  db.on('versionchange', () => {
    markDbOutdated();
  });
  // Dans l'application, aucune opération protégée ne s'exécute sans session ouverte.
  requireActor();
  void requestPersistence();
  root.render(
    <StrictMode>
      <ErrorBoundary scope="app">
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );
  setupPwa();
  backClose();
}

void start();
