import { beforeEach, describe, expect, it } from 'vitest';
import { db, dbm, fundCash, resetDb, seedProduct } from './helpers';
import * as voids from '../src/db/voids';

beforeEach(resetDb);

const admin = { id: 1, name: 'admin', role: 'admin' as const };

/** Référence : le calcul complet, tel qu'il se faisait avant le cache. */
async function referenceStock(productId: number, warehouseId: number) {
  const rows = await db.stockMovements.where('warehouseId').equals(warehouseId).toArray();
  return rows
    .filter((m) => m.productId === productId)
    .reduce((acc, m) => ({ full: acc.full + m.fullDelta, empty: acc.empty + m.emptyDelta }), { full: 0, empty: 0 });
}
async function referenceCash(): Promise<Map<string, number>> {
  const sums = new Map<string, number>();
  for (const m of await db.cashMovements.toArray()) sums.set(m.method || 'cash', (sums.get(m.method || 'cash') ?? 0) + m.amount);
  return sums;
}
async function referenceCredit(): Promise<Map<number, number>> {
  const sums = new Map<number, number>();
  for (const m of await db.creditMovements.toArray()) sums.set(m.customerId, (sums.get(m.customerId) ?? 0) + m.amount);
  return sums;
}

async function expectConsistent(productId: number) {
  const wh = await dbm.resolveActiveWarehouseId();
  expect(await dbm.getProductStock(productId, wh)).toEqual(await referenceStock(productId, wh));
  const cash = await referenceCash();
  expect(await dbm.loadCashBalance()).toBe(cash.get('cash') ?? 0);
  for (const row of await dbm.loadMethodBalances()) expect(row.amount).toBe(cash.get(row.code) ?? 0);
  const credit = await referenceCredit();
  const balances = await dbm.loadCustomerBalances();
  for (const [customerId, amount] of credit) expect(balances.get(customerId) ?? 0).toBe(amount);
}

describe('H2 : soldes incrémentaux identiques au calcul complet', () => {
  it('reste exact au fil des ventes, achats, dépenses, crédits et annulations', async () => {
    const { productId, supplierId } = await seedProduct(40);
    const customerId = (await dbm.saveCustomer({ name: 'Awa' } as never)) as number;
    await expectConsistent(productId);
    const sales: number[] = [];
    for (let i = 0; i < 12; i++) {
      sales.push(await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 + (i % 2) }], createdBy: 'admin' } as never));
      await expectConsistent(productId); // lecture entre chaque écriture : le cache avance
    }
    const credit = await dbm.saveSale({ mode: 'exchange', paymentMode: 'credit', customerId, lines: [{ productId, qty: 2 }], createdBy: 'admin' } as never);
    await expectConsistent(productId);
    await dbm.recordCreditPayment({ customerId, amount: 1500, createdBy: 'admin' } as never);
    await dbm.saveExpense({ category: 'Transport', amount: 1000, createdBy: 'admin' } as never);
    await fundCash(50_000);
    await dbm.savePurchase({ supplierId, lines: [{ productId, qty: 5, unitCost: 1840, emptiesReturned: 0 }], createdBy: 'admin' } as never);
    await expectConsistent(productId);
    await voids.voidSale(sales[3], { reason: 'erreur de saisie', actor: admin } as never);
    await expectConsistent(productId);
    await voids.voidSale(credit, { reason: 'erreur', actor: admin } as never).catch(() => undefined);
    await expectConsistent(productId);
  });

  it('suit un autre dépôt et un transfert, puis sa suppression (lignes supprimées)', async () => {
    const { productId } = await seedProduct(10);
    const w1 = await dbm.resolveActiveWarehouseId();
    const w2 = (await dbm.saveWarehouse({ name: 'Annexe' } as never)) as number;
    await dbm.getProductStock(productId, w1); // amorce le cache
    const transferId = await dbm.saveTransfer({ fromWarehouseId: w1, toWarehouseId: w2, lines: [{ productId, qty: 4, emptyQty: 0 }], createdBy: 'admin' } as never);
    expect((await dbm.getProductStock(productId, w1)).full).toBe(6);
    expect((await dbm.getProductStock(productId, w2)).full).toBe(4);
    await dbm.deleteTransfer(transferId);
    expect((await dbm.getProductStock(productId, w1)).full).toBe(10);
    expect((await dbm.getProductStock(productId, w2)).full).toBe(0);
  });

  it('une transaction annulée ne laisse aucune ligne fantôme dans le cache', async () => {
    const { productId } = await seedProduct(10);
    const wh = await dbm.resolveActiveWarehouseId();
    expect((await dbm.getProductStock(productId, wh)).full).toBe(10); // cache chaud
    await expect(
      db.transaction('rw', [db.stockMovements], async () => {
        await db.stockMovements.add({ date: new Date().toISOString(), productId, fullDelta: 7, emptyDelta: 0, type: 'adjustment', warehouseId: wh, createdAt: '' } as never);
        // Lu dans la transaction : la ligne non validée y est visible…
        expect((await dbm.getProductStock(productId, wh)).full).toBe(17);
        throw new Error('annulation volontaire');
      }),
    ).rejects.toThrow('annulation volontaire');
    // …mais pas après l'annulation.
    expect((await dbm.getProductStock(productId, wh)).full).toBe(10);
    expect(await referenceStock(productId, wh)).toEqual({ full: 10, empty: 0 });
  });

  it('une transaction validée n’est comptée qu’une fois', async () => {
    const { productId } = await seedProduct(10);
    const wh = await dbm.resolveActiveWarehouseId();
    await dbm.getProductStock(productId, wh);
    await db.transaction('rw', [db.stockMovements], async () => {
      await db.stockMovements.add({ date: new Date().toISOString(), productId, fullDelta: 3, emptyDelta: 0, type: 'adjustment', warehouseId: wh, createdAt: '' } as never);
      expect((await dbm.getProductStock(productId, wh)).full).toBe(13);
    });
    expect((await dbm.getProductStock(productId, wh)).full).toBe(13);
  });

  it('des lectures simultanées pendant des écritures ne comptent jamais deux fois', async () => {
    const { productId } = await seedProduct(60);
    const wh = await dbm.resolveActiveWarehouseId();
    await dbm.getProductStock(productId, wh);
    const jobs: Promise<unknown>[] = [];
    for (let i = 0; i < 10; i++) {
      jobs.push(dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 }], createdBy: 'admin' } as never));
      jobs.push(dbm.getProductStock(productId, wh), dbm.loadCashBalance(), dbm.loadStock());
    }
    await Promise.all(jobs);
    expect(await dbm.getProductStock(productId, wh)).toEqual(await referenceStock(productId, wh));
    expect(await dbm.loadCashBalance()).toBe((await referenceCash()).get('cash') ?? 0);
  });

  it('détecte un effacement ou un remplacement fait hors de l’application (autre onglet, import)', async () => {
    const { productId } = await seedProduct(10);
    const wh = await dbm.resolveActiveWarehouseId();
    expect((await dbm.getProductStock(productId, wh)).full).toBe(10);
    expect(await dbm.loadCashBalance()).toBe(0);
    // `clear()` ne déclenche aucun crochet : seul le contrôle du cache peut le voir.
    await db.stockMovements.clear();
    await db.cashMovements.clear();
    await db.stockMovements.add({ date: new Date().toISOString(), productId, fullDelta: 2, emptyDelta: 0, type: 'adjustment', warehouseId: wh, createdAt: '' } as never);
    await db.cashMovements.add({ date: new Date().toISOString(), type: 'cash_in', amount: 777, label: 'x', createdAt: '' } as never);
    expect((await dbm.getProductStock(productId, wh)).full).toBe(2);
    expect(await dbm.loadCashBalance()).toBe(777);
  });

  it('un montant modifié sur place invalide le cache', async () => {
    await seedProduct(0);
    await fundCash(1000);
    expect(await dbm.loadCashBalance()).toBe(1000);
    const row = (await db.cashMovements.toArray())[0];
    await db.cashMovements.update(row.id!, { amount: 400 });
    expect(await dbm.loadCashBalance()).toBe(400);
  });
});

describe('H2 : situation patrimoniale', () => {
  it('donne les mêmes chiffres que le calcul sur toutes les lignes', async () => {
    const { loadFinanceData, position } = await import('../src/lib/results');
    const { productId, supplierId } = await seedProduct(30);
    const customerId = (await dbm.saveCustomer({ name: 'Awa' } as never)) as number;
    await fundCash(20_000);
    await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 3 }], createdBy: 'admin' } as never);
    await dbm.saveSale({ mode: 'exchange', paymentMode: 'credit', customerId, lines: [{ productId, qty: 2 }], createdBy: 'admin' } as never);
    await dbm.savePurchase({ supplierId, paymentMode: 'credit', lines: [{ productId, qty: 4, unitCost: 1840, emptiesReturned: 0 }], createdBy: 'admin' } as never);
    const result = position(await loadFinanceData());
    const cash = (await db.cashMovements.toArray()).reduce((s, m) => s + m.amount, 0);
    const full = (await db.stockMovements.toArray()).reduce((s, m) => s + m.fullDelta, 0);
    const credit = (await db.creditMovements.toArray()).reduce((s, m) => s + m.amount, 0);
    expect(result.cash).toBe(cash);
    expect(result.stockValue).toBe(full * 1840);
    expect(result.receivables).toBe(credit);
    expect(result.digital).toBe(0);
  });
});

describe('M3 : inventaire', () => {
  it('une vente entre le comptage et la clôture ne crée pas de faux écart', async () => {
    const { productId } = await seedProduct(10);
    const inventoryId = await dbm.createInventory({ createdBy: 'admin' });
    await dbm.updateInventoryCounts(inventoryId, [{ productId, countedFull: 10, countedEmpty: 0 }]);
    await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 2 }], createdBy: 'admin' } as never);
    await dbm.closeInventory(inventoryId, { createdBy: 'admin' });
    const wh = await dbm.resolveActiveWarehouseId();
    // Compté 10 avant la vente de 2 : aucun écart, il reste 8.
    expect((await db.adjustments.toArray()).length).toBe(0);
    expect((await dbm.getProductStock(productId, wh)).full).toBe(8);
  });

  it('un vrai écart de comptage est ajusté sans toucher à la vente postérieure', async () => {
    const { productId } = await seedProduct(10);
    const inventoryId = await dbm.createInventory({ createdBy: 'admin' });
    await dbm.updateInventoryCounts(inventoryId, [{ productId, countedFull: 9, countedEmpty: 0 }]);
    await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 2 }], createdBy: 'admin' } as never);
    await dbm.closeInventory(inventoryId, { createdBy: 'admin' });
    const wh = await dbm.resolveActiveWarehouseId();
    expect((await dbm.getProductStock(productId, wh)).full).toBe(7); // 9 comptées - 2 vendues
  });

  it('une double clôture simultanée n’écrit les ajustements qu’une fois', async () => {
    const { productId } = await seedProduct(10);
    const inventoryId = await dbm.createInventory({ createdBy: 'admin' });
    await dbm.updateInventoryCounts(inventoryId, [{ productId, countedFull: 8, countedEmpty: 0 }]);
    await Promise.allSettled([dbm.closeInventory(inventoryId, {}), dbm.closeInventory(inventoryId, {})]);
    expect((await db.adjustments.toArray()).length).toBe(1);
    const wh = await dbm.resolveActiveWarehouseId();
    expect((await dbm.getProductStock(productId, wh)).full).toBe(8);
  });

  it('refuse la clôture à un vendeur', async () => {
    const { productId } = await seedProduct(10);
    const inventoryId = await dbm.createInventory({ createdBy: 'admin' });
    await dbm.updateInventoryCounts(inventoryId, [{ productId, countedFull: 10, countedEmpty: 0 }]);
    await expect(dbm.closeInventory(inventoryId, { actorRole: 'seller' })).rejects.toThrow(/droit/);
  });
});

describe('M4 : coût moyen pondéré', () => {
  it('mélange le stock existant et l’arrivage, et mémorise le dernier prix', async () => {
    const { productId, supplierId } = await seedProduct(10); // 10 à 1 840
    await fundCash(100000);
    await dbm.savePurchase({ supplierId, lines: [{ productId, qty: 10, unitCost: 2040, emptiesReturned: 0 }], createdBy: 'admin' } as never);
    const product = (await db.products.get(productId))!;
    expect(product.purchasePrice).toBe(1940); // (10×1840 + 10×2040) / 20
    expect(product.lastPurchasePrice).toBe(2040);
    // Une vente fige le coût moyen sur sa ligne.
    const saleId = await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 }], createdBy: 'admin' } as never);
    expect((await db.sales.get(saleId))!.costTotal).toBe(1940);
  });

  it('stock épuisé : le coût repart du prix payé', async () => {
    const { productId, supplierId } = await seedProduct(2);
    await fundCash(20000);
    await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 2 }], createdBy: 'admin' } as never);
    await dbm.savePurchase({ supplierId, lines: [{ productId, qty: 5, unitCost: 2000, emptiesReturned: 0 }], createdBy: 'admin' } as never);
    expect((await db.products.get(productId))!.purchasePrice).toBe(2000);
  });
});
