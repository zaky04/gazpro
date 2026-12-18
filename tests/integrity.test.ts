import { beforeEach, describe, expect, it } from 'vitest';
import { cashTotal, db, dbm, fundCash, resetDb, seedProduct } from './helpers';
import * as voids from '../src/db/voids';

const admin = { name: 'admin', role: 'admin' as const };
const why = { reason: 'Erreur de saisie', actor: admin };

// Chaque test décrit le comportement CORRECT attendu. Les bugs connus d'AUDIT.md
// font échouer ces tests tant qu'ils ne sont pas corrigés (phases P1 à P4).

let productId: number;
let supplierId: number;

beforeEach(async () => {
  await resetDb();
  ({ productId, supplierId } = await seedProduct(20));
});

const stock = () => dbm.getProductStock(productId);

describe('B8 : chiffre d’affaires et commissions hors consigne', () => {
  it('la commission se calcule sur le gaz, pas sur la consigne', async () => {
    await db.users.add({
      name: 'Nadia', role: 'seller', pinHash: 'x', pinSalt: 'y', active: true,
      createdAt: new Date().toISOString(), commissionRate: 3, salesTarget: 100000,
    } as never);
    await dbm.saveSale({ mode: 'with_bottle', lines: [{ productId, qty: 2 }], createdBy: 'Nadia' } as never);
    const perf = (await dbm.loadSellerPerformance(dbm.monthKeyOf())).find((r) => r.name === 'Nadia')!;
    expect(perf.revenue).toBe(4000); // gaz seulement (consigne 12 000 exclue)
    expect(perf.commissionDue).toBe(120); // 3 % de 4 000
  });
});

describe('B9 : frais de livraison hors marge gaz, dans le résultat', () => {
  it('le rapport isole les frais de livraison et les compte dans le résultat net', async () => {
    const rep = await import('../src/lib/report');
    const before = await rep.computeReport('today');
    await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 }], createdBy: 'admin', deliveryFee: 500 } as never);
    const after = await rep.computeReport('today');
    expect(after.revenue - before.revenue).toBe(2000); // gaz seul
    expect(after.deliveryFees - before.deliveryFees).toBe(500);
    expect(after.net - before.net).toBe(2000 - 1840 + 500); // marge gaz + frais
  });
});

describe('B1 : annulation tracée de la caisse', () => {
  it('supprimer une vente laisse une trace en caisse (écriture inverse)', async () => {
    const before = (await db.cashMovements.toArray()).length;
    const id = await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 }], createdBy: 'admin' } as never);
    await voids.voidSale(id, why);
    expect((await db.cashMovements.toArray()).length).toBeGreaterThan(before);
  });

  it('rouvrir une journée clôturée laisse une trace', async () => {
    const day = new Date().toISOString().slice(0, 10);
    await dbm.closeDay({ day, countedCash: 0, createdBy: 'admin' } as never);
    const [closure] = await db.dayClosures.toArray();
    await voids.reopenDay(closure.id!, why);
    const tables = db.tables.map((t) => t.name);
    expect(tables).toContain('auditLog');
    expect(await (db as never as { auditLog: { count(): Promise<number> } }).auditLog.count()).toBeGreaterThan(0);
  });
});

describe('B2 : cohérence des suppressions', () => {
  it('annuler une vente à crédit déjà partiellement réglée ne laisse pas un solde négatif', async () => {
    const customerId = await dbm.saveCustomer({ name: 'Koffi' } as never);
    const saleId = await dbm.saveSale({
      mode: 'exchange', paymentMode: 'credit', customerId, lines: [{ productId, qty: 2 }], createdBy: 'admin',
    } as never);
    await dbm.recordCreditPayment({ customerId, amount: 3000, createdBy: 'admin' } as never);
    let refused = false;
    try { await voids.voidSale(saleId, why); } catch { refused = true; }
    const balance = await dbm.getCustomerBalance(customerId);
    expect(refused || balance >= 0).toBe(true);
  });

  it('B2b : supprimer un achat dont les bouteilles sont vendues ne rend pas le stock négatif', async () => {
    await fundCash(10 * 1840);
    const purchaseId = await dbm.savePurchase({
      supplierId, lines: [{ productId, qty: 10, unitCost: 1840, emptiesReturned: 0 }], createdBy: 'admin',
    } as never);
    const { full } = await stock();
    await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: full - 2 }], createdBy: 'admin' } as never);
    await expect(voids.voidPurchase(purchaseId, why)).rejects.toThrow(/déjà vendues/);
    expect((await stock()).full).toBeGreaterThanOrEqual(0);
  });
});

describe('B6 : règlements plafonnés et arrondis', () => {
  it('refuse un règlement supérieur à la dette', async () => {
    const customerId = await dbm.saveCustomer({ name: 'Koffi' } as never);
    await dbm.saveSale({
      mode: 'exchange', paymentMode: 'credit', customerId, lines: [{ productId, qty: 1 }], createdBy: 'admin',
    } as never);
    await expect(
      dbm.recordCreditPayment({ customerId, amount: 12345.67, createdBy: 'admin' } as never),
    ).rejects.toThrow();
  });
});

describe('B13 : reprise de vide', () => {
  it('refuse un remboursement de consigne sans consigne détenue', async () => {
    const customerId = await dbm.saveCustomer({ name: 'Awa' } as never);
    await expect(
      dbm.saveEmptyReturn({ productId, qty: 5, depositRefund: 30000, customerId, createdBy: 'admin' } as never),
    ).rejects.toThrow();
  });
});

describe('B3 : concurrence', () => {
  it('deux livraisons de 4 sur un stock de 5 : une seule est acceptée', async () => {
    await db.stockMovements.clear();
    await db.cashMovements.clear();
    await fundCash(5 * 1840);
    await dbm.savePurchase({
      supplierId, lines: [{ productId, qty: 5, unitCost: 1840, emptiesReturned: 0 }], createdBy: 'admin',
    } as never);
    const customerId = await dbm.saveCustomer({ name: 'Concurrent' } as never);
    const mk = () => dbm.saveDelivery({
      mode: 'exchange', customerId, area: 'Angré', items: [{ productId, qty: 4 }], createdBy: 'admin',
    } as never);
    const res = await Promise.allSettled([mk(), mk()]);
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  it('deux transferts de 4 sur un stock de 5 : le stock source reste ≥ 0', async () => {
    await db.stockMovements.clear();
    await fundCash(5 * 1840);
    await dbm.savePurchase({
      supplierId, lines: [{ productId, qty: 5, unitCost: 1840, emptiesReturned: 0 }], createdBy: 'admin',
    } as never);
    const w2 = await dbm.saveWarehouse({ name: 'Annexe' } as never);
    const w1 = await dbm.resolveActiveWarehouseId();
    await Promise.allSettled([1, 2].map(() => dbm.saveTransfer({
      fromWarehouseId: w1, toWarehouseId: w2, lines: [{ productId, qty: 4, emptyQty: 0 }], createdBy: 'admin',
    } as never)));
    expect((await dbm.getProductStock(productId, w1)).full).toBeGreaterThanOrEqual(0);
  });
});

describe('B5 : commissions rattachées à l’identité, pas au nom', () => {
  it('renommer un compte conserve son historique de ventes', async () => {
    const userId = (await db.users.add({
      name: 'Nadia', role: 'seller', pinHash: 'x', pinSalt: 'y', active: true,
      createdAt: new Date().toISOString(), commissionRate: 3, salesTarget: 100000,
    } as never)) as number;
    await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 }], createdBy: 'Nadia' } as never);
    const auth = await import('../src/lib/auth');
    await auth.updateUser(userId, { name: 'Nadia S.' } as never);
    const row = (await dbm.loadSellerPerformance(dbm.monthKeyOf())).find((r) => r.name === 'Nadia S.');
    expect(row?.revenue).toBe(2000);
  });
});

describe('B24 : import sans administrateur', () => {
  it('refuse une sauvegarde sans administrateur actif', async () => {
    await db.users.add({
      name: 'Admin', role: 'admin', pinHash: 'x', pinSalt: 'y', active: true, createdAt: new Date().toISOString(),
    } as never);
    const backup = await import('../src/lib/backup');
    const b = await backup.buildBackup();
    b.users = b.users.map((u: { role: string }) => ({ ...u, role: 'seller' }));
    await expect(backup.importBackup(JSON.stringify(b))).rejects.toThrow();
    expect(await dbm.countAdmins()).toBeGreaterThan(0);
  });
});

describe('S2 : la sauvegarde n’expose pas les empreintes de PIN', () => {
  it('pinHash et pinSalt absents ou chiffrés', async () => {
    await db.users.add({
      name: 'Admin', role: 'admin', pinHash: 'secret-hash', pinSalt: 'secret-salt', active: true,
      createdAt: new Date().toISOString(),
    } as never);
    const backup = await import('../src/lib/backup');
    const raw = JSON.stringify(await backup.buildBackup());
    expect(raw).not.toContain('secret-hash');
    expect(raw).not.toContain('secret-salt');
  });
});

describe('B25 : inventaire sans stock fantôme', () => {
  it('une vente survenue pendant l’inventaire n’est pas réinjectée à la clôture', async () => {
    const invId = await dbm.createInventory({ createdBy: 'admin' } as never);
    await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 2 }], createdBy: 'admin' } as never);
    const afterSale = await stock();
    try { await dbm.closeInventory(invId, { createdBy: 'admin' } as never); } catch { /* refus accepté : comptage incomplet */ }
    const afterClose = await stock();
    expect(afterClose.full).toBe(afterSale.full);
    expect(afterClose.empty).toBe(afterSale.empty);
  });
});

describe('B27 : la démonstration ne touche pas aux données réelles', () => {
  it('ne modifie pas le catalogue, n’ajoute ni caisse fictive ni compte', async () => {
    const before = await db.products.get(productId);
    const usersBefore = await db.users.count();
    const cashBefore = await cashTotal();
    const demo = await import('../src/db/demo');
    try { await demo.loadDemoData('admin'); } catch { /* refus accepté sur base non vide */ }
    const after = await db.products.get(productId);
    expect(after?.wholesalePrice).toBe(before?.wholesalePrice);
    expect(await db.users.count()).toBe(usersBefore);
    expect(await cashTotal()).toBe(cashBefore);
  });
});
