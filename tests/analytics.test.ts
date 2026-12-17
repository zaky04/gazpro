import { describe, expect, it } from 'vitest';
import {
  analyzeProducts,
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

  it('profil par jour de semaine (lundi = 0)', () => {
    const monday = new Date(2026, 11, 14, 10).toISOString();
    const p = weekdayProfile([sale(1, monday, 2000)], [item(1, 1, 3, 2000, 1840)]);
    expect(p[0]).toBe(3);
    expect(p.reduce((a, b) => a + b, 0)).toBe(3);
  });
});
