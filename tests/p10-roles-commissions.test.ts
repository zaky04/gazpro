import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db, dbm, fundCash, resetDb, seedProduct } from './helpers';
import * as voids from '../src/db/voids';
import { changeOwnPin, createFirstAdmin, verifyUserPin } from '../src/lib/auth';
import { requireActor, setActorRole } from '../src/lib/actor';

beforeEach(resetDb);
afterEach(() => {
  requireActor(false);
  setActorRole(undefined);
});

const admin = { id: 1, name: 'admin', role: 'admin' as const };
const lastMonth = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() - 1, 15, 12).toISOString();
};

describe('Rôle obligatoire dans l’application', () => {
  it('sans session, une opération protégée est refusée ; la première mise en service reste possible', async () => {
    requireActor();
    await expect(dbm.saveExpense({ category: 'Transport', amount: 1, createdBy: 'x' } as never)).rejects.toThrow(/droit/);
    const first = await createFirstAdmin('Chef', '483920');
    expect(first.role).toBe('admin');
  });

  it('un gérant change son propre PIN, à condition de connaître l’actuel', async () => {
    const first = await createFirstAdmin('Chef', '483920');
    requireActor();
    setActorRole('manager');
    await expect(changeOwnPin(first.id!, '000111', '592837')).rejects.toThrow(/incorrect/);
    await changeOwnPin(first.id!, '483920', '592837');
    expect(await verifyUserPin((await db.users.get(first.id!))!, '592837')).toBe(true);
  });
});

describe('M5 : commissions d’un mois terminé', () => {
  async function setup() {
    const { productId } = await seedProduct(40);
    const userId = (await db.users.add({
      name: 'Nadia', role: 'seller', pinHash: 'x', pinSalt: 'y', active: true,
      createdAt: new Date().toISOString(), commissionRate: 10,
    } as never)) as number;
    const date = lastMonth();
    const saleId = await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 5 }], createdBy: 'Nadia', date } as never);
    const period = dbm.monthKeyOf(date);
    const row = async () => (await dbm.loadSellerPerformance(period)).find((r) => r.name === 'Nadia')!;
    return { userId, saleId, period, row };
  }

  it('figé : ni l’annulation d’une vente ni un nouveau taux ne changent le dû', async () => {
    const { userId, saleId, period, row } = await setup();
    await dbm.freezeCommissionMonth(period, { createdBy: 'admin' });
    await fundCash(5000);
    await voids.voidSale(saleId, { reason: 'erreur de saisie', actor: admin } as never);
    await db.users.update(userId, { commissionRate: 50 });
    expect(await row()).toMatchObject({ commissionDue: 1000, frozen: true });
    await dbm.unfreezeCommissionMonth(period, { reason: 'correction' });
    expect((await row()).commissionDue).toBe(0);
  });

  it('un versement fige le mois, et le mois en cours ne peut pas l’être', async () => {
    const { userId, period, row } = await setup();
    await dbm.saveCommissionPayment({ userId, period, amount: 400, createdBy: 'admin' } as never);
    expect(await row()).toMatchObject({ frozen: true, paid: 400, remaining: 600 });
    await expect(dbm.freezeCommissionMonth(dbm.monthKeyOf())).rejects.toThrow(/terminé/);
    expect((await db.auditLog.toArray()).filter((e) => e.action === 'commission_freeze')).toHaveLength(1);
  });
});

describe('M10 : bénéfice réalisé en premier entré, premier sorti', () => {
  it('les règlements soldent les achats les plus anciens et les ventes consomment les arrivages dans l’ordre', async () => {
    const { purchaseLots, unpaidCostBetween } = await import('../src/lib/results');
    const purchase = (id: number, total: number, paymentMode: 'cash' | 'credit' = 'credit') =>
      ({ id, date: `2026-01-0${id}`, supplierId: 1, paymentMode, total });
    const lots = purchaseLots(
      [purchase(3, 300), purchase(1, 100), purchase(2, 200, 'cash')],
      [{ supplierId: 1, amount: 250 }],
    );
    // Règlement de 250 : 100 sur l'achat 1, puis 150 sur l'achat 3 (l'achat 2 était comptant).
    expect(lots).toEqual([{ total: 100, unpaid: 0 }, { total: 200, unpaid: 0 }, { total: 300, unpaid: 150 }]);
    expect(unpaidCostBetween(lots, 0, 300)).toBe(0); // les premières ventes sont payées
    expect(unpaidCostBetween(lots, 300, 100)).toBe(50); // un tiers du 3e arrivage, à moitié dû
    expect(unpaidCostBetween(lots, 0, 10_000)).toBe(150); // au-delà des achats connus : payé
  });
});
