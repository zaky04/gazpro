import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';
import { ensureSeeded } from './db/seed';
import { setupPwa } from './lib/pwa';

/** Demande au navigateur de ne pas évincer les données locales (IndexedDB). */
async function requestPersistentStorage() {
  try {
    if (!navigator.storage?.persist) return;
    const already = (await navigator.storage.persisted?.()) ?? false;
    if (!already) await navigator.storage.persist();
  } catch {
    // Refusé ou non pris en charge : l'application reste utilisable.
  }
}

async function start() {
  try {
    await ensureSeeded();
  } catch (error) {
    console.error('Initialisation de la base impossible :', error);
  }
  void requestPersistentStorage();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  setupPwa();
}

void start();
