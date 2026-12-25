import { describe, expect, it } from 'vitest';
import {
  analyzeProducts,
  coveredDays,
  daysOfCover,
  monthlySeries,
  weekdayProfile,
} from '../src/lib/analytics';
import type { Sale, SaleItem } from '../src/db/types';

const sale = (id: number, date: string, gasTotal: number) => ({ id, date, gasTotal }) as Sale;
const item = (saleId: number, productId: number, qty: number, unitPrice: number, unitCost: number) =>
  ({ saleId, productId, qty, unitPrice, unitCost }) as SaleItem;

describe('analytics', () => {
  it('calcule marge, taux et cadence par produit', () => {
    const rows = analyzeProducts(
      [sale(1, '2026-12-01T10:00:00'), sale(2, '2026-12-02T10:00:00')],
      [item(1, 1, 10, 2000, 1840), item(2, 1, 10, 2000, 1840), item(9, 1, 5, 2000, 1840)],
      10,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].qty).toBe(20);
    expect(rows[0].margin).toBe(20 * 160);
    expect(rows[0].marginRate).toBeCloseTo(0.08);
    expect(rows[0].perDay).toBe(2);
  });

  it('jours de couverture', () => {
    expect(daysOfCover(20, 2)).toBe(10);
    expect(daysOfCover(20, 0)).toBeNull();
    expect(daysOfCover(-3, 2)).toBe(0);
  });

  it('série mensuelle avec mois vides', () => {
    const now = new Date(2026, 11, 17);
    const s = [sale(1, new Date(2026, 11, 3).toISOString(), 4000)];
    const series = monthlySeries(s, [item(1, 1, 2, 2000, 1840)], 3, now);
    expect(series.map((p) => p.month)).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(series[2]).toMatchObject({ qty: 2, revenue: 4000 });
    expect(series[0].qty).toBe(0);
  });

  it('profil par jour de semaine : moyenne par occurrence (lundi = 0)', () => {
    const monday = new Date(2026, 11, 14, 10).toISOString();
    // Du lundi 7 au lundi 14 : deux lundis, un seul de chacun des autres jours.
    const p = weekdayProfile(
      [sale(1, monday, 2000)],
      [item(1, 1, 3, 2000, 1840)],
      new Date(2026, 11, 7),
      new Date(2026, 11, 14, 18),
    );
    expect(p[0]).toBe(1.5);
    expect(p.reduce((a, b) => a + b, 0)).toBe(1.5);
  });

  it('cadence sur les seuls jours d’activité, et produits sans vente listés', () => {
    const now = new Date(2026, 11, 20, 18);
    const start = new Date(2026, 11, 1, 10).toISOString();
    expect(coveredDays(90, [start, undefined], now)).toBe(20);
    expect(coveredDays(90, [start, new Date(2026, 11, 16).toISOString()], now)).toBe(5);
    expect(coveredDays(7, [start], now)).toBe(7);
    expect(coveredDays(30, [], now)).toBe(30);

    const rows = analyzeProducts([sale(1, start, 4000)], [item(1, 1, 100, 2000, 1840)], 90, {
      productIds: [1, 2],
      spanOf: () => 20,
    });
    expect(rows.map((r) => [r.productId, r.qty, r.perDay])).toEqual([
      [1, 100, 5],
      [2, 0, 0],
    ]);
  });
});
