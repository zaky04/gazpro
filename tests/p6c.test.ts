import { beforeEach, describe, expect, it } from 'vitest';
import { db, dbm, resetDb, seedProduct } from './helpers';
import * as voids from '../src/db/voids';
import {
  closeDay,
  getSettings,
  loadCashBalance,
  loadMethodBalances,
  readPaymentMethods,
  recordCreditPayment,
  saveCashEntry,
  saveSettings,
} from '../src/db/db';
import { computeReport } from '../src/lib/report';
import { dayKey } from '../src/lib/dates';

const admin = { name: 'admin', role: 'admin' as const };
let productId: number;

async function enable(...codes: string[]) {
  const methods = readPaymentMethods(undefined).map((m) => (codes.includes(m.code) ? { ...m, enabled: true } : m));
  await saveSettings({ paymentMethods: methods } as never);
}

beforeEach(async () => {
  await resetDb();
  ({ productId } = await seedProduct(20));
});

describe('P6c : modes de paiement', () => {
  it('par défaut seuls les espèces sont actifs et un autre mode est refusé', async () => {
    const methods = (await getSettings()).paymentMethods;
    expect(methods.filter((m) => m.enabled).map((m) => m.code)).toEqual(['cash']);
    await expect(
      dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 }], paymentMethod: 'wave', paymentRef: 'TX1' } as never),
    ).rejects.toThrow(/pas activé/);
  });

  it('les espèces ne peuvent pas être désactivées et les modes inconnus conservés', () => {
    const methods = readPaymentMethods(JSON.stringify([
      { code: 'cash', label: 'Cash', enabled: false },
      { code: 'cheque', label: 'Chèque', enabled: true },
    ]));
    expect(methods.find((m) => m.code === 'cash')).toMatchObject({ enabled: true, label: 'Cash' });
    expect(methods.find((m) => m.code === 'cheque')).toMatchObject({ enabled: true });
    expect(methods.some((m) => m.code === 'wave')).toBe(true);
  });

  it('une vente Wave n’entre pas dans la caisse espèces et exige une référence', async () => {
    await enable('wave');
    const cashBefore = await loadCashBalance();
    await expect(
      dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 }], paymentMethod: 'wave' } as never),
    ).rejects.toThrow(/référence/);
    const id = await dbm.saveSale({
      mode: 'exchange', lines: [{ productId, qty: 2 }], paymentMethod: 'wave', paymentRef: 'WV-123', createdBy: 'admin',
    } as never);
    expect(await loadCashBalance()).toBe(cashBefore);
    expect((await db.sales.get(id))).toMatchObject({ paymentMethod: 'wave', paymentRef: 'WV-123' });
    const balances = await loadMethodBalances();
    expect(balances.find((b) => b.code === 'wave')?.amount).toBe(4000);
  });

  it('un règlement de crédit peut être encaissé par mobile money', async () => {
    await enable('orange_money');
    const customerId = (await dbm.saveCustomer({ name: 'Awa' } as never)) as number;
    await dbm.saveSale({ mode: 'exchange', paymentMode: 'credit', customerId, lines: [{ productId, qty: 2 }], createdBy: 'admin' } as never);
    const cash = await loadCashBalance();
    await recordCreditPayment({ customerId, amount: 1500, method: 'orange_money', reference: 'OM-9', createdBy: 'admin' });
    expect(await loadCashBalance()).toBe(cash);
    expect((await loadMethodBalances()).find((b) => b.code === 'orange_money')?.amount).toBe(1500);
  });

  it('annuler une vente mobile money contre-passe sur le même mode', async () => {
    await enable('mtn_momo');
    const id = await dbm.saveSale({
      mode: 'exchange', lines: [{ productId, qty: 1 }], paymentMethod: 'mtn_momo', paymentRef: 'M1', createdBy: 'admin',
    } as never);
    await voids.voidSale(id, { reason: 'Erreur de saisie', actor: admin });
    expect((await loadMethodBalances()).find((b) => b.code === 'mtn_momo')?.amount).toBe(0);
  });

  it('la clôture compte les espèces seules et énumère chaque mode', async () => {
    await enable('wave', 'moov_money');
    await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 }], createdBy: 'admin' } as never); // 2000 espèces
    await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 3 }], paymentMethod: 'wave', paymentRef: 'W1', createdBy: 'admin' } as never); // 6000
    await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 }], paymentMethod: 'moov_money', paymentRef: 'MV1', createdBy: 'admin' } as never); // 2000
    const expectedCash = await loadCashBalance();
    const day = dayKey(new Date());
    const id = await closeDay({ day, countedCash: 0, createdBy: 'admin' });
    const closure = (await db.dayClosures.get(id))!;
    expect(closure.expectedCash).toBe(expectedCash);
    expect(closure.difference).toBe(-expectedCash);
    expect(Object.fromEntries((closure.methodTotals ?? []).map((t) => [t.code, t.amount]))).toEqual({ wave: 6000, moov_money: 2000 });
  });

  it('un retrait Wave vers la caisse se saisit en deux écritures', async () => {
    await enable('wave');
    await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 2 }], paymentMethod: 'wave', paymentRef: 'W2', createdBy: 'admin' } as never);
    const cash = await loadCashBalance();
    await saveCashEntry({ direction: 'out', amount: 4000, label: 'Retrait Wave', method: 'wave', reference: 'RET1' });
    await saveCashEntry({ direction: 'in', amount: 4000, label: 'Retrait Wave' });
    expect(await loadCashBalance()).toBe(cash + 4000);
    expect((await loadMethodBalances()).find((b) => b.code === 'wave')?.amount).toBe(0);
  });

  it('le rapport expose le flux et le solde par mode', async () => {
    await enable('wave');
    await dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1 }], paymentMethod: 'wave', paymentRef: 'W3', createdBy: 'admin' } as never);
    const report = await computeReport('all' as never).catch(() => computeReport('month' as never));
    const wave = report.methods.find((m) => m.code === 'wave');
    expect(wave?.balance).toBe(2000);
    expect(report.methods[0].code).toBe('cash');
  });
});
