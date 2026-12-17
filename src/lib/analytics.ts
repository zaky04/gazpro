import type { Sale, SaleItem } from '../db/types';

/** Analyses avancées : marge par produit, rotation, saisonnalité. Calculs purs, sans accès base. */

export interface ProductAnalysis {
  productId: number;
  qty: number;
  revenue: number;
  cost: number;
  margin: number;
  /** Marge / chiffre d'affaires, null si pas de ventes */
  marginRate: number | null;
  /** Moyenne de bouteilles vendues par jour sur la période */
  perDay: number;
}

export function analyzeProducts(
  sales: Sale[],
  items: SaleItem[],
  days: number,
): ProductAnalysis[] {
  const saleIds = new Set(sales.map((s) => s.id));
  const map = new Map<number, ProductAnalysis>();
  for (const it of items) {
    if (!saleIds.has(it.saleId)) continue;
    const row =
      map.get(it.productId) ??
      ({
        productId: it.productId,
        qty: 0,
        revenue: 0,
        cost: 0,
        margin: 0,
        marginRate: null,
        perDay: 0,
      } as ProductAnalysis);
    row.qty += it.qty;
    row.revenue += it.qty * it.unitPrice;
    row.cost += it.qty * it.unitCost;
    map.set(it.productId, row);
  }
  const span = Math.max(1, days);
  return [...map.values()]
    .map((r) => ({
      ...r,
      margin: r.revenue - r.cost,
      marginRate: r.revenue > 0 ? (r.revenue - r.cost) / r.revenue : null,
      perDay: r.qty / span,
    }))
    .sort((a, b) => b.margin - a.margin);
}

/** Jours de couverture = stock plein disponible / vente moyenne par jour ; null si aucune vente. */
export function daysOfCover(fullStock: number, perDay: number): number | null {
  if (perDay <= 0) return null;
  return Math.floor(Math.max(0, fullStock) / perDay);
}

export interface MonthPoint {
  month: string; // AAAA-MM
  qty: number;
  revenue: number;
}

function monthOf(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Ventes mensuelles sur les `count` derniers mois (mois courant inclus), mois vides compris. */
export function monthlySeries(
  sales: Sale[],
  items: SaleItem[],
  count = 12,
  now: Date = new Date(),
): MonthPoint[] {
  const points: MonthPoint[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    points.push({
      month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
      qty: 0,
      revenue: 0,
    });
  }
  const byMonth = new Map(points.map((p) => [p.month, p]));
  const qtyBySale = new Map<number, number>();
  for (const it of items) {
    qtyBySale.set(it.saleId, (qtyBySale.get(it.saleId) ?? 0) + it.qty);
  }
  for (const s of sales) {
    const p = byMonth.get(monthOf(s.date));
    if (!p || s.id === undefined) continue;
    p.qty += qtyBySale.get(s.id) ?? 0;
    p.revenue += s.gasTotal;
  }
  return points;
}

/** Bouteilles vendues par jour de la semaine (0 = lundi … 6 = dimanche). */
export function weekdayProfile(sales: Sale[], items: SaleItem[]): number[] {
  const qtyBySale = new Map<number, number>();
  for (const it of items) {
    qtyBySale.set(it.saleId, (qtyBySale.get(it.saleId) ?? 0) + it.qty);
  }
  const out = [0, 0, 0, 0, 0, 0, 0];
  for (const s of sales) {
    if (s.id === undefined) continue;
    const idx = (new Date(s.date).getDay() + 6) % 7;
    out[idx] += qtyBySale.get(s.id) ?? 0;
  }
  return out;
}
