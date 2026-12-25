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
  /** Moyenne d'unités vendues par jour d'historique sur la période */
  perDay: number;
}

export interface AnalyzeOptions {
  /** Produits à lister même sans aucune vente (invendus, ruptures). */
  productIds?: number[];
  /** Nombre de jours d'historique d'un produit, s'il est plus court que la période. */
  spanOf?: (productId: number) => number;
}

export function analyzeProducts(
  sales: Sale[],
  items: SaleItem[],
  days: number,
  options: AnalyzeOptions = {},
): ProductAnalysis[] {
  const saleIds = new Set(sales.map((s) => s.id));
  const map = new Map<number, ProductAnalysis>();
  const rowOf = (productId: number) => {
    let row = map.get(productId);
    if (!row) {
      row = { productId, qty: 0, revenue: 0, cost: 0, margin: 0, marginRate: null, perDay: 0 };
      map.set(productId, row);
    }
    return row;
  };
  for (const id of options.productIds ?? []) rowOf(id);
  for (const it of items) {
    if (!saleIds.has(it.saleId)) continue;
    const row = rowOf(it.productId);
    row.qty += it.qty;
    row.revenue += it.qty * it.unitPrice;
    row.cost += it.qty * it.unitCost;
  }
  return [...map.values()]
    .map((r) => ({
      ...r,
      margin: r.revenue - r.cost,
      marginRate: r.revenue > 0 ? (r.revenue - r.cost) / r.revenue : null,
      perDay: r.qty / Math.max(1, options.spanOf?.(r.productId) ?? days),
    }))
    .sort((a, b) => b.margin - a.margin);
}

function midnight(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Jours calendaires de `from` à `to`, les deux compris (insensible à l'heure). */
export function calendarDays(from: Date, to: Date): number {
  return Math.round((midnight(to).getTime() - midnight(from).getTime()) / 86_400_000) + 1;
}

/**
 * Nombre de jours réellement observés sur une période : la période entière, ou moins si
 * l'activité a commencé après son début (le plus tardif des débuts connus).
 */
export function coveredDays(
  periodDays: number,
  starts: (string | undefined)[],
  now: Date = new Date(),
): number {
  const known = starts.filter((s): s is string => !!s).map((s) => new Date(s).getTime());
  if (known.length === 0) return periodDays;
  const age = calendarDays(new Date(Math.max(...known)), now);
  return Math.min(periodDays, Math.max(1, age));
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

function quantitiesBySale(items: SaleItem[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const it of items) out.set(it.saleId, (out.get(it.saleId) ?? 0) + it.qty);
  return out;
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
  const qtyBySale = quantitiesBySale(items);
  for (const s of sales) {
    const p = byMonth.get(monthOf(s.date));
    if (!p || s.id === undefined) continue;
    p.qty += qtyBySale.get(s.id) ?? 0;
    p.revenue += s.gasTotal;
  }
  return points;
}

/**
 * Moyenne vendue par jour de la semaine (0 = lundi … 6 = dimanche) entre `from` et `now` :
 * le total de chaque jour est divisé par le nombre de fois où ce jour est passé (jours sans
 * vente compris), sinon un jour présent une fois de plus paraîtrait plus fort.
 */
export function weekdayProfile(
  sales: Sale[],
  items: SaleItem[],
  from: Date,
  now: Date = new Date(),
): number[] {
  const occurrences = [0, 0, 0, 0, 0, 0, 0];
  const span = calendarDays(from, now);
  for (let i = 0; i < span; i++) {
    const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
    occurrences[(day.getDay() + 6) % 7] += 1;
  }
  const qtyBySale = quantitiesBySale(items);
  const totals = [0, 0, 0, 0, 0, 0, 0];
  for (const s of sales) {
    if (s.id === undefined) continue;
    totals[(new Date(s.date).getDay() + 6) % 7] += qtyBySale.get(s.id) ?? 0;
  }
  return totals.map((total, i) => (occurrences[i] > 0 ? total / occurrences[i] : 0));
}
