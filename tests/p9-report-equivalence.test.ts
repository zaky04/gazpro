import { beforeEach, expect, it } from 'vitest';
import { db, dbm, fundCash, resetDb, seedProduct } from './helpers';
import * as voids from '../src/db/voids';
import { computeReport } from '../src/lib/report';
import { computeReportOld } from './reference-report';

beforeEach(resetDb);
const admin = { id: 1, name: 'admin', role: 'admin' as const };

it('rapport identique à l’ancien calcul complet', async () => {
  const { productId, supplierId } = await seedProduct(60);
  const customerId = (await dbm.saveCustomer({ name: 'Awa' } as never)) as number;
  await fundCash(100000);
  const ids: number[] = [];
  const day = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
  for (let i = 0; i < 6; i++) ids.push(await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 }], date: day(i * 3), createdBy: 'admin' } as never));
  for (let i = 0; i < 4; i++) await dbm.saveSale({ mode: 'with_bottle', customer: 'Awa', customerId, lines: [{ productId, qty: 2 }], date: day(i * 2), createdBy: 'admin' } as never);
  await dbm.saveSale({ mode: 'exchange', paymentMode: 'credit', customerId, lines: [{ productId, qty: 2 }], date: day(1), createdBy: 'admin', deliveryFee: 500 } as never);
  await dbm.recordCreditPayment({ customerId, amount: 1000, createdBy: 'admin' } as never);
  await dbm.saveExpense({ category: 'Transport', amount: 1500, date: day(2), createdBy: 'admin' } as never);
  await dbm.savePurchase({ supplierId, lines: [{ productId, qty: 5, unitCost: 1900, emptiesReturned: 0 }], date: day(4), createdBy: 'admin' } as never);
  await dbm.saveEmptyReturn({ productId, qty: 1, depositRefund: 6000, customerId, customer: 'Awa', createdBy: 'admin' } as never).catch(() => undefined);
  await voids.voidSale(ids[2], { reason: 'erreur saisie', actor: admin } as never);
  for (const period of ['today', '7d', '30d', 'month', 'all'] as const) {
    const a = JSON.parse(JSON.stringify(await computeReport(period)));
    const b = JSON.parse(JSON.stringify(await computeReportOld(period)));
    expect(a, period).toEqual(b);
  }
  const range = `range:${new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10)}:${new Date().toISOString().slice(0, 10)}` as never;
  expect(JSON.parse(JSON.stringify(await computeReport(range)))).toEqual(JSON.parse(JSON.stringify(await computeReportOld(range))));
});
