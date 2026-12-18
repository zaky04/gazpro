import { beforeEach, describe, expect, it } from 'vitest';
import { db, dbm, resetDb, seedProduct } from './helpers';
import { getSettings, saveSettings, loadStock } from '../src/db/db';
import { legalIdsLine } from '../src/components/LegalIds';
import { daysSinceBackup } from '../src/components/DashboardNotices';

let gasId: number;
let accessoryId: number;
let brandId: number;

beforeEach(async () => {
  await resetDb();
  const gas = await seedProduct(10);
  gasId = gas.productId;
  brandId = gas.brandId;
  accessoryId = (await db.products.add({
    brandId,
    name: 'Détendeur',
    purchasePrice: 1500,
    salePrice: 2500,
    depositPrice: 0,
    lowStock: 1,
    kind: 'accessory',
    active: true,
    createdAt: new Date().toISOString(),
  })) as number;
  await db.stockMovements.add({
    date: new Date().toISOString(), productId: accessoryId, fullDelta: 5, emptyDelta: 0,
    type: 'purchase', ref: 'seed', warehouseId: (await db.warehouses.toArray())[0].id!, createdAt: new Date().toISOString(),
  } as never);
});

describe('P6d : options activables', () => {
  it('toutes les options sont désactivées par défaut', async () => {
    const s = await getSettings();
    expect(s).toMatchObject({
      accessoriesEnabled: false, showLegalIds: false, officialPriceAlert: false,
      dailySummaryEnabled: false, backupReminderDays: 7, nif: '', rccm: '', lastBackupAt: '',
    });
  });

  it('les options s’enregistrent et se relisent', async () => {
    await saveSettings({ accessoriesEnabled: true, showLegalIds: true, nif: '123', rccm: 'CI-ABJ', backupReminderDays: 0 } as never);
    const s = await getSettings();
    expect(s).toMatchObject({ accessoriesEnabled: true, showLegalIds: true, nif: '123', rccm: 'CI-ABJ', backupReminderDays: 0 });
  });

  it('un accessoire vendu avec consigne ne facture aucune consigne', async () => {
    const id = await dbm.saveSale({
      mode: 'with_bottle', lines: [{ productId: accessoryId, qty: 2 }], createdBy: 'admin',
    } as never);
    const sale = (await db.sales.get(id))!;
    expect(sale.depositTotal).toBe(0);
    expect(sale.total).toBe(5000);
  });

  it('un accessoire vendu en échange ne ramène aucun vide en stock', async () => {
    await dbm.saveSale({ mode: 'exchange', lines: [{ productId: accessoryId, qty: 1 }], createdBy: 'admin' } as never);
    const row = (await loadStock()).find((r) => r.id === accessoryId)!;
    expect(row.full).toBe(4);
    expect(row.empty).toBe(0);
    // la bouteille de gaz, elle, récupère son vide
    await dbm.saveSale({ mode: 'exchange', lines: [{ productId: gasId, qty: 1 }], createdBy: 'admin' } as never);
    expect((await loadStock()).find((r) => r.id === gasId)!.empty).toBe(1);
  });

  it('le prix officiel est conservé sur le produit', async () => {
    await db.products.update(gasId, { officialPrice: 6000 });
    expect((await db.products.get(gasId))?.officialPrice).toBe(6000);
  });

  it('la ligne NIF / RCCM n’apparaît que si l’option est active', () => {
    expect(legalIdsLine({ showLegalIds: false, nif: '1', rccm: '2' })).toBe('');
    expect(legalIdsLine({ showLegalIds: true, nif: '1', rccm: '2' })).toBe('NIF 1 · RCCM 2');
    expect(legalIdsLine({ showLegalIds: true, nif: '', rccm: '2' })).toBe('RCCM 2');
  });

  it('le délai depuis la dernière sauvegarde se calcule', () => {
    const now = Date.parse('2026-12-18T12:00:00Z');
    expect(daysSinceBackup('', now)).toBeNull();
    expect(daysSinceBackup('2026-12-10T12:00:00Z', now)).toBe(8);
    expect(daysSinceBackup('2026-12-18T08:00:00Z', now)).toBe(0);
  });
});
