import { db, ensureDefaultWarehouse, saveSettings, DEFAULT_SETTINGS } from './db';

/**
 * Initialise la base au premier lancement.
 *
 * Aucun fournisseur, produit ou prix n'est créé automatiquement : chaque
 * dépôt saisit son propre catalogue dans Paramètres. Cela évite d'imposer
 * des noms commerciaux qui ne correspondent pas à l'activité du client.
 */
export async function ensureSeeded(): Promise<void> {
  await db.open();
  await ensureDefaultWarehouse();
  const marker = await db.settings.get('seeded');
  if (marker) return;

  await saveSettings({
    storeName: DEFAULT_SETTINGS.storeName,
    ownerName: '',
    phone: '',
    address: '',
    labels: DEFAULT_SETTINGS.labels,
  });
  await db.settings.put({ key: 'seeded', value: '1' });
}
