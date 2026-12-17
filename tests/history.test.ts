import { beforeEach, describe, expect, it } from 'vitest';
import { db, dbm, resetDb, seedProduct } from './helpers';
import * as voids from '../src/db/voids';
import { loadHistory } from '../src/db/history';

const admin = { name: 'Awa', role: 'owner' as const };
let productId: number;
beforeEach(async () => {
  await resetDb();
  ({ productId } = await seedProduct(20));
});

describe('historique d’une opération', () => {
  it('une vente : saisie puis annulation avec auteur et motif', async () => {
    const id = await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 }], createdBy: 'Koffi' } as never);
    await voids.voidSale(id, { reason: 'Doublon', actor: admin });
    const h = await loadHistory('sale', id);
    expect(h.map((i) => i.tone)).toEqual(['create', 'void']);
    expect(h[0].who).toBe('Koffi');
    expect(h[1].who).toBe('Awa');
    expect(h[1].detail).toContain('Doublon');
  });

  it('une clôture : pointage, puis réouverture reliée par le jour', async () => {
    const closureId = await dbm.closeDay({ day: new Date().toISOString().slice(0, 10), countedCash: 0, createdBy: 'Awa' } as never);
    await voids.reopenDay(closureId, { reason: 'Oubli d’une dépense', actor: admin });
    const again = await dbm.closeDay({ day: new Date().toISOString().slice(0, 10), countedCash: 0, createdBy: 'Awa' } as never);
    const h = await loadHistory('dayClosure', again);
    expect(h).toHaveLength(2);
    expect(h.some((i) => i.title.includes('rouverte'))).toBe(true);
    expect(h.some((i) => i.tone === 'check')).toBe(true);
  });

  it('une remise de caisse livreur : détail du pointage', async () => {
    const sid = (await db.deliverySettlements.add({
      date: new Date().toISOString(), driverName: 'Idriss', expected: 10000, counted: 9500, difference: -500,
      count: 3, createdBy: 'Awa', createdAt: new Date().toISOString(),
    } as never)) as number;
    const mid = (await db.cashMovements.add({
      date: new Date().toISOString(), type: 'cash_in', amount: 9500, label: 'Remise', ref: `delivery-settlement:${sid}`,
      createdBy: 'Awa', createdAt: new Date().toISOString(),
    } as never)) as number;
    const [item] = await loadHistory('cashEntry', mid);
    expect(item.tone).toBe('check');
    expect(item.detail).toContain('écart');
  });
});
