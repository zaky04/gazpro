import { beforeEach, describe, expect, it } from 'vitest';
import { cashTotal, db, dbm, fundCash, resetDb, seedProduct } from './helpers';
import * as voids from '../src/db/voids';
import { buildBackup, importBackup } from '../src/lib/backup';
import { computeReport } from '../src/lib/report';
import { canVoidDocument } from '../src/lib/permissions';

const admin = { name: 'admin', role: 'admin' as const };
const why = { reason: 'Erreur de saisie', actor: admin };

let productId: number;
beforeEach(async () => {
  await resetDb();
  ({ productId } = await seedProduct(20));
});

describe('annulation d’une vente comptant', () => {
  it('rend la caisse et le stock, conserve l’historique et journalise', async () => {
    const cashBefore = await cashTotal();
    const stockBefore = await dbm.getProductStock(productId);
    const id = await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 2 }], createdBy: 'admin' } as never);
    await voids.voidSale(id, why);

    expect(await cashTotal()).toBe(cashBefore);
    expect(await dbm.getProductStock(productId)).toEqual(stockBefore);
    const sale = await db.sales.get(id);
    expect(sale?.voidedAt).toBeTruthy();
    expect(sale?.voidReason).toBe('Erreur de saisie');
    const movements = await db.cashMovements.toArray();
    expect(movements.filter((m) => m.ref === `sale:${id}`)).toHaveLength(1); // jamais supprimé
    expect(movements.filter((m) => m.type === 'void')).toHaveLength(1);
    const log = await db.auditLog.toArray();
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ action: 'void', entity: 'sale', entityId: id, reason: 'Erreur de saisie' });
  });

  it('refuse une seconde annulation et un motif vide', async () => {
    const id = await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 }], createdBy: 'admin' } as never);
    await expect(voids.voidSale(id, { reason: ' ', actor: admin })).rejects.toThrow(/motif/);
    await voids.voidSale(id, why);
    await expect(voids.voidSale(id, why)).rejects.toThrow(/déjà annulée/);
    expect(await db.auditLog.count()).toBe(1);
  });

  it('exclut la vente annulée des rapports', async () => {
    const before = await computeReport('today');
    const id = await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 3 }], createdBy: 'admin' } as never);
    await voids.voidSale(id, why);
    const after = await computeReport('today');
    expect(after.revenue).toBe(before.revenue);
    expect(after.salesCount).toBe(before.salesCount);
    expect(after.cashSales).toBe(before.cashSales);
    expect(after.cashBalance).toBe(before.cashBalance);
  });

  it('une journée d’origine clôturée reste figée : l’annulation est datée d’aujourd’hui', async () => {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    const id = await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 }], date: yesterday, createdBy: 'admin' } as never);
    await dbm.closeDay({ day: yesterday.slice(0, 10), countedCash: 0, createdBy: 'admin' } as never);
    await voids.voidSale(id, why);
    const reversal = (await db.cashMovements.toArray()).find((m) => m.type === 'void')!;
    expect(reversal.date.slice(0, 10)).toBe(new Date().toISOString().slice(0, 10));
  });

  it('refuse d’annuler quand aujourd’hui est clôturé', async () => {
    const id = await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 }], createdBy: 'admin' } as never);
    await dbm.closeDay({ day: new Date().toISOString().slice(0, 10), countedCash: 0, createdBy: 'admin' } as never);
    await expect(voids.voidSale(id, why)).rejects.toThrow(/clôturée/);
  });
});

describe('droits d’annulation', () => {
  it('règle de rôle : gérant le jour même, propriétaire/admin toujours, vendeur jamais', () => {
    const old = new Date(Date.now() - 3 * 86_400_000);
    expect(canVoidDocument('manager', new Date())).toBe(true);
    expect(canVoidDocument('manager', old)).toBe(false);
    expect(canVoidDocument('owner', old)).toBe(true);
    expect(canVoidDocument('admin', old)).toBe(true);
    expect(canVoidDocument('seller', new Date())).toBe(false);
    expect(canVoidDocument('driver', new Date())).toBe(false);
  });

  it('la couche données applique la règle quand le rôle est transmis', async () => {
    const old = new Date(Date.now() - 3 * 86_400_000).toISOString();
    const oldId = await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 }], date: old, createdBy: 'admin' } as never);
    await expect(voids.voidSale(oldId, { reason: 'test', actor: { name: 'g', role: 'manager' } })).rejects.toThrow(/jour/);
    const todayId = await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 }], createdBy: 'admin' } as never);
    await expect(voids.voidSale(todayId, { reason: 'test', actor: { name: 'v', role: 'seller' } })).rejects.toThrow(/droit/);
    await voids.voidSale(todayId, { reason: 'test', actor: { name: 'g', role: 'manager' } });
  });
});

describe('crédit et règlements', () => {
  it('annuler un règlement rétablit la dette ; annuler la vente est alors possible', async () => {
    const customerId = await dbm.saveCustomer({ name: 'Koffi' } as never);
    const saleId = await dbm.saveSale({ mode: 'exchange', paymentMode: 'credit', customerId, lines: [{ productId, qty: 2 }], createdBy: 'admin' } as never);
    const payId = await dbm.recordCreditPayment({ customerId, amount: 3000, createdBy: 'admin' } as never);
    expect(await dbm.getCustomerBalance(customerId)).toBe(1000);
    await expect(voids.voidSale(saleId, why)).rejects.toThrow(/réglé en partie/);
    await voids.voidCreditPayment(payId, why);
    expect(await dbm.getCustomerBalance(customerId)).toBe(4000);
    await voids.voidSale(saleId, why);
    expect(await dbm.getCustomerBalance(customerId)).toBe(0);
  });

  it('plafonne les règlements client et fournisseur et arrondit', async () => {
    const customerId = await dbm.saveCustomer({ name: 'Awa' } as never);
    await dbm.saveSale({ mode: 'exchange', paymentMode: 'credit', customerId, lines: [{ productId, qty: 1 }], createdBy: 'admin' } as never);
    await expect(dbm.recordCreditPayment({ customerId, amount: 2000.5 + 1, createdBy: 'admin' } as never)).rejects.toThrow(/dépasse/);
    const id = await dbm.recordCreditPayment({ customerId, amount: 1999.6, createdBy: 'admin' } as never);
    expect((await db.creditMovements.get(id))?.amount).toBe(-2000);
    const supplier = (await db.suppliers.toArray())[0];
    await expect(dbm.recordSupplierPayment({ supplierId: supplier.id!, amount: 500, createdBy: 'admin' } as never)).rejects.toThrow(/dépasse/);
  });

  it('annuler un approvisionnement à crédit déjà réglé en partie est refusé', async () => {
    const supplier = (await db.suppliers.toArray())[0];
    const purchaseId = await dbm.savePurchase({
      supplierId: supplier.id!, paymentMode: 'credit', lines: [{ productId, qty: 5, unitCost: 1840, emptiesReturned: 0 }], createdBy: 'admin',
    } as never);
    await fundCash(3000);
    await dbm.recordSupplierPayment({ supplierId: supplier.id!, amount: 3000, createdBy: 'admin' } as never);
    await expect(voids.voidPurchase(purchaseId, why)).rejects.toThrow(/réglé en partie/);
  });
});

describe('reprises de vides (S9, B13)', () => {
  it('rembourse au plus la consigne détenue, puis l’annulation remet stock et caisse', async () => {
    const customerId = await dbm.saveCustomer({ name: 'Awa' } as never);
    await dbm.saveSale({ mode: 'with_bottle', customerId, lines: [{ productId, qty: 2 }], createdBy: 'admin' } as never);
    await expect(dbm.saveEmptyReturn({ productId, qty: 3, depositRefund: 18000, customerId, createdBy: 'admin' } as never)).rejects.toThrow(/détient/);
    await expect(dbm.saveEmptyReturn({ productId, qty: 1, depositRefund: 9000, customerId, createdBy: 'admin' } as never)).rejects.toThrow(/dépasse/);
    const cash = await cashTotal();
    const id = await dbm.saveEmptyReturn({ productId, qty: 1, depositRefund: 6000, customerId, createdBy: 'admin' } as never);
    expect(await cashTotal()).toBe(cash - 6000);
    await voids.voidEmptyReturn(id, why);
    expect(await cashTotal()).toBe(cash);
    const holdings = await dbm.loadCustomerHoldings(customerId);
    expect(holdings.bottles).toBe(2);
  });

  it('reprise anonyme : plafonnée à la consigne du produit', async () => {
    await expect(dbm.saveEmptyReturn({ productId, qty: 1, depositRefund: 6001, createdBy: 'admin' } as never)).rejects.toThrow(/dépasse/);
    await fundCash(6000);
    await dbm.saveEmptyReturn({ productId, qty: 1, depositRefund: 6000, createdBy: 'admin' } as never);
  });
});

describe('dépenses, caisse, commissions', () => {
  it('annule une dépense et un mouvement de caisse sans rien supprimer', async () => {
    await fundCash(1500);
    const cash = await cashTotal();
    const exp = await dbm.saveExpense({ category: 'Transport', amount: 1500.4, createdBy: 'admin' } as never);
    expect((await db.expenses.get(exp))?.amount).toBe(1500);
    const entry = await dbm.saveCashEntry({ direction: 'in', amount: 5000, label: 'Apport', createdBy: 'admin' } as never);
    await voids.voidExpense(exp, why);
    await voids.voidCashEntry(entry, why);
    expect(await cashTotal()).toBe(cash);
    expect(await db.cashMovements.count()).toBeGreaterThanOrEqual(5);
    expect(await db.auditLog.count()).toBe(2);
  });

  it('annuler une commission la rend à nouveau due', async () => {
    const userId = (await db.users.add({
      name: 'Nadia', role: 'seller', pinHash: 'x', pinSalt: 'y', active: true,
      createdAt: new Date().toISOString(), commissionRate: 10, salesTarget: 100000,
    } as never)) as number;
    await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 5 }], createdBy: 'Nadia' } as never);
    const payId = await dbm.saveCommissionPayment({ userId, period: dbm.monthKeyOf(), amount: 1000, createdBy: 'admin' } as never);
    const row = async () => (await dbm.loadSellerPerformance(dbm.monthKeyOf())).find((r) => r.name === 'Nadia')!;
    expect((await row()).paid).toBe(1000);
    await voids.voidCommissionPayment(payId, why);
    expect((await row()).paid).toBe(0);
    expect((await row()).remaining).toBe(1000);
  });
});

describe('sauvegarde v10', () => {
  it('conserve le journal d’audit et les documents annulés, et journalise l’import', async () => {
    const id = await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 }], createdBy: 'admin' } as never);
    await voids.voidSale(id, why);
    await db.users.add({ name: 'Admin', role: 'admin', pinHash: 'x', pinSalt: 'y', active: true, createdAt: new Date().toISOString() } as never);
    const raw = JSON.stringify(await buildBackup());
    expect(JSON.parse(raw).version).toBe(14);
    await resetDb();
    await importBackup(raw);
    expect((await db.sales.get(id))?.voidedAt).toBeTruthy();
    const actions = (await db.auditLog.toArray()).map((e) => e.action).sort();
    expect(actions).toEqual(['import', 'void']);
  });
});

describe('corrections de relecture', () => {
  it('la clôture n’inclut pas les écritures annulées dans ses totaux', async () => {
    const id = await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 2 }], createdBy: 'admin' } as never);
    await voids.voidSale(id, why);
    const closureId = await dbm.closeDay({ day: new Date().toISOString().slice(0, 10), countedCash: 0, createdBy: 'admin' } as never);
    const closure = (await db.dayClosures.get(closureId))!;
    expect(closure.salesTotal).toBe(0);
    expect(closure.expectedCash).toBe(0); // caisse attendue inchangée : apport de départ moins achat initial
  });

  it('refuse d’annuler une remise de caisse livreur', async () => {
    const mid = (await db.cashMovements.add({
      date: new Date().toISOString(), type: 'cash_in', amount: 5000, label: 'Remise livreur',
      ref: 'delivery-settlement:1', createdAt: new Date().toISOString(),
    } as never)) as number;
    await expect(voids.voidCashEntry(mid, why)).rejects.toThrow(/caisse livreur/);
  });

  it('refuse toute annulation sans acteur identifié', async () => {
    const id = await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 }], createdBy: 'admin' } as never);
    await expect(voids.voidSale(id, { reason: 'test' } as never)).rejects.toThrow(/non identifié/);
    await expect(voids.voidSale(id, { reason: 'test', actor: { name: 'x' } } as never)).rejects.toThrow(/non identifié/);
    expect((await db.sales.get(id))?.voidedAt).toBeUndefined();
  });

  it('signale le trop-versé de commission après annulation d’une vente', async () => {
    const userId = (await db.users.add({
      name: 'Nadia', role: 'seller', pinHash: 'x', pinSalt: 'y', active: true,
      createdAt: new Date().toISOString(), commissionRate: 10, salesTarget: 100000,
    } as never)) as number;
    const saleId = await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 5 }], createdBy: 'Nadia' } as never);
    await dbm.saveCommissionPayment({ userId, period: dbm.monthKeyOf(), amount: 1000, createdBy: 'admin' } as never);
    await fundCash(2000); // la caisse doit pouvoir rendre la vente (M1)
    await voids.voidSale(saleId, why);
    const row = (await dbm.loadSellerPerformance(dbm.monthKeyOf())).find((r) => r.name === 'Nadia')!;
    expect(row.commissionDue).toBe(0);
    expect(row.overpaid).toBe(1000);
    expect(row.remaining).toBe(0);
  });
});

describe('M1 : une annulation ne rend jamais un portefeuille négatif', () => {
  it('refuse d’annuler une vente comptant dont l’argent a été dépensé, puis accepte après un apport', async () => {
    const saleId = await dbm.saveSale({ mode: 'with_bottle', lines: [{ productId, qty: 2 }], createdBy: 'admin' } as never);
    const cash = await dbm.loadCashBalance();
    await dbm.saveExpense({ category: 'Transport', amount: cash - 100, createdBy: 'admin' } as never);
    await expect(voids.voidSale(saleId, why)).rejects.toThrow(/Annulation impossible/);
    expect((await db.sales.get(saleId))?.voidedAt).toBeUndefined();
    expect(await dbm.loadCashBalance()).toBe(100);
    await fundCash(20000);
    await voids.voidSale(saleId, why);
    expect(await dbm.loadCashBalance()).toBeGreaterThanOrEqual(0);
  });
});

describe('M2 : une dépense antidatée ne rend aucun solde passé négatif', () => {
  it('refuse une sortie datée d’avant une grosse dépense, accepte celle qui reste couverte', async () => {
    const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    await dbm.saveCashEntry({ direction: 'in', amount: 10000, label: 'Apport', date: day(3), createdBy: 'admin' } as never);
    await dbm.saveExpense({ category: 'Loyer', amount: 9000, date: day(0), createdBy: 'admin' } as never);
    // Le solde est de 1 000 aujourd'hui, mais il était de 10 000 hier soir : une sortie hier de 5 000
    // ferait passer le solde d'aujourd'hui à -4 000.
    await expect(
      dbm.saveExpense({ category: 'Transport', amount: 5000, date: day(2), createdBy: 'admin' } as never),
    ).rejects.toThrow(/Solde insuffisant/);
    await dbm.saveExpense({ category: 'Transport', amount: 800, date: day(2), createdBy: 'admin' } as never);
    expect(await dbm.loadCashBalance()).toBe(200);
  });
});

describe('M9 : reprise de vide sans client, libre mais tracée', () => {
  it('rembourse sans client et laisse une trace au journal ; avec client, pas de ligne', async () => {
    await fundCash(20000);
    const id = await dbm.saveEmptyReturn({ productId, qty: 1, depositRefund: 6000, createdBy: 'Awa', note: 'client de passage' } as never);
    const log = (await db.auditLog.toArray()).filter((entry) => entry.action === 'anonymous_refund');
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ entityId: id, userName: 'Awa', reason: 'client de passage' });
    await dbm.saveEmptyReturn({ productId, qty: 1, depositRefund: 0, createdBy: 'Awa' } as never);
    expect((await db.auditLog.toArray()).filter((entry) => entry.action === 'anonymous_refund')).toHaveLength(1);
  });
});

describe('Sécurité : le rôle de la session s’applique même si l’appelant ne le transmet pas', () => {
  it('un vendeur connecté ne peut ni dépenser ni acheter ni clôturer, même sans actorRole', async () => {
    const { setActorRole } = await import('../src/lib/actor');
    await fundCash(10000);
    setActorRole('seller');
    try {
      await expect(dbm.saveExpense({ category: 'Transport', amount: 500, createdBy: 'x' } as never)).rejects.toThrow(/droit/);
      await expect(dbm.saveCashEntry({ direction: 'out', amount: 500, label: 'x' } as never)).rejects.toThrow(/droit/);
      await expect(dbm.closeDay({ day: '2026-01-01', countedCash: 0 })).rejects.toThrow(/droit/);
      await expect(dbm.savePurchase({ supplierId: 1, lines: [] } as never)).rejects.toThrow(/droit/);
    } finally {
      setActorRole(undefined);
    }
    await dbm.saveExpense({ category: 'Transport', amount: 500, createdBy: 'x' } as never); // sans session : libre (tests, import)
  });
  it('un gérant connecté garde ses droits de dépense', async () => {
    const { setActorRole } = await import('../src/lib/actor');
    await fundCash(10000);
    setActorRole('manager');
    try {
      await dbm.saveExpense({ category: 'Transport', amount: 500, createdBy: 'x' } as never);
    } finally {
      setActorRole(undefined);
    }
  });
});
