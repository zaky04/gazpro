import { beforeEach, describe, expect, it } from 'vitest';
import { db, dbm, fundCash, resetDb, seedProduct } from './helpers';
import * as voids from '../src/db/voids';
import { closeBrandSwap, loadBrandSwaps } from '../src/db/db';
import { buildBackup, importBackup } from '../src/lib/backup';

const admin = { name: 'admin', role: 'admin' as const };
let oryx: number; // produit B6 Oryx
let petro: number; // produit B6 Petro Ivoire
let customerId: number;

async function stockOf(productId: number) {
  return dbm.getProductStock(productId);
}

beforeEach(async () => {
  await resetDb();
  ({ productId: oryx } = await seedProduct(10));
  const now = new Date().toISOString();
  const brand2 = (await db.brands.add({ name: 'Petro Ivoire', active: true, createdAt: now } as never)) as number;
  petro = (await db.products.add({
    brandId: brand2, name: 'B6', purchasePrice: 1840, salePrice: 2000, depositPrice: 6000,
    lowStock: 3, active: true, createdAt: now,
  } as never)) as number;
  const supplierId = (await db.suppliers.toArray())[0].id!;
  await fundCash(10 * 1840);
  await dbm.savePurchase({ supplierId, lines: [{ productId: petro, qty: 10, unitCost: 1840, emptiesReturned: 0 }], createdBy: 'admin' } as never);
  customerId = (await dbm.saveCustomer({ name: 'Awa' } as never)) as number;
});

describe('P6b : échange de marque', () => {
  it('un échange de même marque ne crée aucun écart', async () => {
    await dbm.saveSale({ mode: 'exchange', customerId, lines: [{ productId: oryx, qty: 2 }], createdBy: 'admin' } as never);
    expect(await loadBrandSwaps()).toHaveLength(0);
    expect((await stockOf(oryx)).empty).toBe(2);
  });

  it('le vide rapporté entre en stock sous sa marque et l’écart est suivi sans toucher la caisse', async () => {
    const cashBefore = (await db.cashMovements.toArray()).length;
    // Le client rapporte un vide Petro Ivoire et reçoit une Oryx.
    const saleId = await dbm.saveSale({
      mode: 'exchange', customerId, lines: [{ productId: oryx, qty: 2, returnedProductId: petro }], createdBy: 'admin',
    } as never);
    expect(await stockOf(oryx)).toMatchObject({ full: 8, empty: 0 });
    expect(await stockOf(petro)).toMatchObject({ full: 10, empty: 2 });
    const swaps = await loadBrandSwaps();
    expect(swaps).toHaveLength(1);
    expect(swaps[0]).toMatchObject({ saleId, qty: 2, open: 2, customerLabel: 'Awa' });
    expect(swaps[0].givenLabel).toContain('Oryx');
    expect(swaps[0].receivedLabel).toContain('Petro Ivoire');
    // Une seule écriture de caisse : le prix de la vente, rien pour l'écart de marque.
    expect((await db.cashMovements.toArray()).length).toBe(cashBefore + 1);
  });

  it('rétablit automatiquement quand le client rapporte la marque reçue et reprend la sienne', async () => {
    await dbm.saveSale({ mode: 'exchange', customerId, lines: [{ productId: oryx, qty: 3, returnedProductId: petro }], createdBy: 'admin' } as never);
    // Plus tard : il rapporte l'Oryx et reçoit sa Petro Ivoire (2 sur 3).
    await dbm.saveSale({ mode: 'exchange', customerId, lines: [{ productId: petro, qty: 2, returnedProductId: oryx }], createdBy: 'admin' } as never);
    const rows = await loadBrandSwaps();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ qty: 3, settledQty: 2, open: 1 });
    // Le rétablissement ne crée pas un nouvel écart dans l'autre sens.
    expect((await db.brandSwaps.toArray()).length).toBe(1);
  });

  it('annuler la vente de rétablissement rouvre l’écart ; annuler l’origine est refusé tant qu’il est rétabli', async () => {
    const first = await dbm.saveSale({ mode: 'exchange', customerId, lines: [{ productId: oryx, qty: 1, returnedProductId: petro }], createdBy: 'admin' } as never);
    const second = await dbm.saveSale({ mode: 'exchange', customerId, lines: [{ productId: petro, qty: 1, returnedProductId: oryx }], createdBy: 'admin' } as never);
    expect(await loadBrandSwaps()).toHaveLength(0);
    await expect(voids.voidSale(first, { reason: 'Erreur de saisie', actor: admin })).rejects.toThrow(/rétabli/);
    await voids.voidSale(second, { reason: 'Erreur de saisie', actor: admin });
    expect((await loadBrandSwaps())[0].open).toBe(1);
    await voids.voidSale(first, { reason: 'Erreur de saisie', actor: admin });
    expect(await loadBrandSwaps()).toHaveLength(0);
    expect(await stockOf(petro)).toMatchObject({ full: 10, empty: 0 });
    expect(await stockOf(oryx)).toMatchObject({ full: 10, empty: 0 });
  });

  it('clôture manuelle avec motif obligatoire', async () => {
    await dbm.saveSale({ mode: 'exchange', customerId, lines: [{ productId: oryx, qty: 1, returnedProductId: petro }], createdBy: 'admin' } as never);
    const id = (await loadBrandSwaps())[0].id!;
    await expect(closeBrandSwap(id, { reason: 'x', closedBy: 'admin' })).rejects.toThrow(/motif/);
    await closeBrandSwap(id, { reason: 'Rétabli hors application', closedBy: 'admin' });
    expect(await loadBrandSwaps()).toHaveLength(0);
    expect(await db.auditLog.count()).toBe(1);
  });

  it('un client de passage est suivi par son nom, sans fiche', async () => {
    await dbm.saveSale({ mode: 'exchange', customer: 'Kouassi', lines: [{ productId: oryx, qty: 1, returnedProductId: petro }], createdBy: 'admin' } as never);
    await dbm.saveSale({ mode: 'exchange', customer: 'kouassi', lines: [{ productId: petro, qty: 1, returnedProductId: oryx }], createdBy: 'admin' } as never);
    expect(await loadBrandSwaps()).toHaveLength(0);
  });

  it('les écarts de marque sont sauvegardés et restaurés', async () => {
    await dbm.saveSale({ mode: 'exchange', customerId, lines: [{ productId: oryx, qty: 1, returnedProductId: petro }], createdBy: 'admin' } as never);
    await db.users.add({ name: 'Admin', role: 'admin', pinHash: 'x', pinSalt: 'y', active: true, createdAt: new Date().toISOString() } as never);
    const raw = JSON.stringify(await buildBackup());
    await resetDb();
    await importBackup(raw);
    expect(await db.brandSwaps.count()).toBe(1);
  });
});
