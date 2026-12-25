import { beforeEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { db, DEFAULT_LABELS } from '../src/db/db';
import { loadSearchIndex, searchEntries } from '../src/db/search';

const all = { can: () => true };

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  const date = '2026-12-25T10:00:00.000Z';
  await db.sales.add({
    number: 'VTE-2026-000007',
    date,
    mode: 'exchange',
    customer: 'Kouamé',
    gasTotal: 22000,
    depositTotal: 0,
    total: 22000,
    costTotal: 1,
    createdAt: date,
  });
  await db.deliveries.add({
    number: 'LIV-2026-000001',
    date,
    status: 'pending',
    customerName: 'Awa',
    mode: 'exchange',
    paymentMode: 'cash',
    paymentTiming: 'delivery',
    items: [],
    fee: 0,
    total: 5000,
    prepaid: 0,
    driverId: 3,
    createdAt: date,
  });
});

describe('recherche générale', () => {
  it('retrouve une vente par numéro, client, montant ou date', async () => {
    const index = await loadSearchIndex(all, DEFAULT_LABELS);
    for (const term of ['VTE-2026-000007', 'kouame', '22 000', '22000', '25/12/2026']) {
      expect(searchEntries(index, term).map((row) => row.kind), term).toContain('sale');
    }
    expect(searchEntries(index, 'k')).toEqual([]);
  });

  it('ne montre que ce que la session peut voir', async () => {
    const none = await loadSearchIndex({ can: () => false }, DEFAULT_LABELS);
    expect(none).toEqual([]);
    const driver = await loadSearchIndex(
      { can: (p) => p === 'delivery.view', driverOnly: { userId: 3 } },
      DEFAULT_LABELS,
      new Date('2026-12-25T12:00:00.000Z'),
    );
    expect(driver.map((row) => row.kind)).toEqual(['delivery']);
    const other = await loadSearchIndex(
      { can: (p) => p === 'delivery.view', driverOnly: { userId: 4 } },
      DEFAULT_LABELS,
    );
    expect(other).toEqual([]);
  });
});
