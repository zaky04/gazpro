import { beforeEach, describe, expect, it } from 'vitest';
import { db, dbm, resetDb, seedProduct } from './helpers';
import { loadAnalytics } from '../src/db/analytics';

beforeEach(resetDb);

describe('loadAnalytics', () => {
  it('suit le dépôt choisi, nomme la marque, retire les réservations et les accessoires', async () => {
    const { productId } = await seedProduct(40);
    const createdAt = new Date().toISOString();
    const accessory = (await db.products.add({
      name: 'Détendeur',
      kind: 'accessory',
      purchasePrice: 2500,
      salePrice: 3500,
      depositPrice: 0,
      lowStock: 1,
      active: true,
      createdAt,
    } as never)) as number;
    const main = await dbm.resolveActiveWarehouseId();
    const north = await dbm.saveWarehouse({ name: 'Nord' });
    await dbm.saveAdjustment({ productId: accessory, fullDelta: 5, emptyDelta: 0, reason: 'départ' });
    await dbm.saveAdjustment({
      productId,
      fullDelta: 30,
      emptyDelta: 0,
      reason: 'départ',
      warehouseId: north,
    });
    const sell = (warehouseId: number, id: number, qty: number) =>
      dbm.saveSale({ mode: 'exchange', warehouseId, lines: [{ productId: id, qty }] } as never);
    await sell(main, productId, 10);
    await sell(main, accessory, 2);
    await sell(north, productId, 4);
    await dbm.saveDelivery({
      customerName: 'Awa',
      mode: 'exchange',
      warehouseId: main,
      items: [{ productId, qty: 6 }],
    } as never);

    const here = await loadAnalytics(90, main);
    const gas = here.rows.find((r) => r.productId === productId)!;
    expect(gas).toMatchObject({ name: 'Oryx · B6', qty: 10, full: 30, reserved: 6, perDay: 10, cover: 2 });
    // Les accessoires restent au tableau mais pas dans les graphiques de bouteilles.
    expect(here.rows.find((r) => r.productId === accessory)).toMatchObject({ accessory: true, qty: 2 });
    expect(here.monthly.at(-1)!.qty).toBe(10);
    expect(here.weekday.reduce((a, b) => a + b, 0)).toBe(10);

    const all = await loadAnalytics(90, 'all');
    expect(all.rows.find((r) => r.productId === productId)).toMatchObject({ qty: 14, full: 56, reserved: 6 });
  });

  it('garde les graphiques quand la période choisie est sans vente', async () => {
    const { productId } = await seedProduct(10);
    const date = new Date(Date.now() - 60 * 86_400_000).toISOString();
    await dbm.saveSale({ mode: 'exchange', date, lines: [{ productId, qty: 3 }] } as never);
    const data = await loadAnalytics(30, undefined);
    expect(data.hasSales).toBe(true);
    expect(data.monthly.reduce((sum, m) => sum + m.qty, 0)).toBe(3);
    expect(data.rows[0]).toMatchObject({ qty: 0, cover: null });
  });
});
