import {
  analyzeProducts,
  calendarDays,
  coveredDays,
  daysOfCover,
  monthlySeries,
  weekdayProfile,
  type MonthPoint,
  type ProductAnalysis,
} from '../lib/analytics';
import { addDays, startOfDay, type DateRange } from '../lib/dates';
import { db, loadStock, resolveActiveWarehouseId } from './db';
import type { Sale } from './types';

/** Lecture des données de la page Analyses (lecture seule). */

export interface AnalyticsRow extends ProductAnalysis {
  name: string;
  accessory: boolean;
  full: number;
  /** Pleines promises à des livraisons en attente */
  reserved: number;
  /** Jours de couverture du stock disponible (hors réservations) */
  cover: number | null;
}

export interface AnalyticsData {
  rows: AnalyticsRow[];
  monthly: MonthPoint[];
  weekday: number[];
  /** Des ventes existent sur la période ou les 12 derniers mois */
  hasSales: boolean;
  /** Ventes (documents) de la période choisie */
  saleCount: number;
  /** Jours de la période réellement couverts par l'activité */
  observedDays: number;
  /** Rythme de la couverture : la période choisie, ou les 30 derniers jours si elle est courte ou passée */
  coverBasis: 'period' | 'last30';
}

/** Vente rattachée à un dépôt par ses mouvements de stock ; à défaut, au dépôt principal. */
async function salesOfWarehouse(sales: Sale[], warehouseId: number): Promise<Sale[]> {
  const movements = await db.stockMovements
    .where('ref')
    .anyOf(sales.map((s) => `sale:${s.id}`))
    .toArray();
  const byRef = new Map<string, number>();
  for (const m of movements) {
    if (m.type === 'sale' && m.warehouseId !== undefined) byRef.set(m.ref!, m.warehouseId);
  }
  const fallback = (await db.warehouses.toArray()).find((w) => w.isDefault)?.id;
  return sales.filter((s) => (byRef.get(`sale:${s.id}`) ?? fallback) === warehouseId);
}

/** Stock plein et réservé par produit : un dépôt, ou la somme de tous. */
async function stockByProduct(warehouseId: number | 'all') {
  const ids =
    warehouseId === 'all' ? (await db.warehouses.toArray()).map((w) => w.id!) : [warehouseId];
  const totals = new Map<number, { full: number; reserved: number }>();
  for (const id of ids) {
    for (const row of await loadStock(id)) {
      const total = totals.get(row.id!) ?? { full: 0, reserved: 0 };
      total.full += row.full;
      total.reserved += row.reserved ?? 0;
      totals.set(row.id!, total);
    }
  }
  if (warehouseId === 'all') {
    // Une réservation sans dépôt serait comptée une fois par dépôt : on relit la liste une fois.
    for (const total of totals.values()) total.reserved = 0;
    for (const delivery of await db.deliveries.where('status').equals('pending').toArray()) {
      for (const item of delivery.items) {
        const total = totals.get(item.productId);
        if (total) total.reserved += item.qty;
      }
    }
  }
  return totals;
}

/** Sous ce nombre de jours, une cadence est trop bruitée pour annoncer une couverture. */
const MIN_COVER_DAYS = 7;

export async function loadAnalytics(
  range: Pick<DateRange, 'start' | 'end'>,
  scope: number | 'all' | undefined,
  now: Date = new Date(),
): Promise<AnalyticsData> {
  const warehouseId = scope ?? (await resolveActiveWarehouseId());
  const today = startOfDay(now);
  const yearStart = addDays(today, -365);
  const from = range.start < yearStart ? range.start : yearStart;

  const allSales = (await db.sales.where('date').aboveOrEqual(from.toISOString()).toArray()).filter(
    (s) => !s.voidedAt,
  );
  const scoped =
    warehouseId === 'all' ? allSales : await salesOfWarehouse(allSales, warehouseId);
  const between = (start: Date, end: Date) =>
    scoped.filter((s) => s.date >= start.toISOString() && s.date <= end.toISOString());
  const sales = between(range.start, range.end);
  const yearSales = scoped.filter((s) => s.date >= yearStart.toISOString());
  const recentSales = between(addDays(today, -29), now);

  // Une période en cours s'arrête maintenant : les jours à venir ne sont pas des jours sans vente.
  const end = range.end < now ? range.end : now;
  const days = Math.max(1, calendarDays(range.start, end));

  const [products, brands, items, stock, firstSale] = await Promise.all([
    db.products.toArray(),
    db.brands.toArray(),
    db.saleItems
      .where('saleId')
      .anyOf(scoped.map((s) => s.id!))
      .toArray(),
    stockByProduct(warehouseId),
    db.sales
      .orderBy('date')
      .filter((s) => !s.voidedAt)
      .first(),
  ]);

  // Premier mouvement de chaque produit dans le périmètre : un article (ou un dépôt) récent
  // ne doit pas voir sa cadence diluée sur des jours où il n'existait pas.
  const firstMove = new Map<number, string | undefined>();
  await Promise.all(
    products.map(async (p) => {
      const first = await db.stockMovements
        .orderBy('date')
        .filter(
          (m) => m.productId === p.id && (warehouseId === 'all' || m.warehouseId === warehouseId),
        )
        .first();
      firstMove.set(p.id!, first?.date);
    }),
  );

  const productById = new Map(products.map((p) => [p.id!, p]));
  const brandNames = new Map(brands.map((b) => [b.id!, b.name]));
  const bottleItems = items.filter((i) => productById.get(i.productId)?.kind !== 'accessory');

  const observed = coveredDays(days, [firstSale?.date], end);
  const coverBasis = observed >= MIN_COVER_DAYS && range.end >= today ? 'period' : 'last30';
  const recentPace = new Map(
    analyzeProducts(recentSales, items, 30, {
      spanOf: (id) => coveredDays(30, [firstSale?.date, firstMove.get(id)], now),
    }).map((row) => [row.productId, row.perDay]),
  );

  const rows = analyzeProducts(sales, items, days, {
    productIds: products.filter((p) => p.active).map((p) => p.id!),
    spanOf: (id) => coveredDays(days, [firstSale?.date, firstMove.get(id)], end),
  }).map((row): AnalyticsRow => {
    const product = productById.get(row.productId);
    const brand = product?.brandId != null ? brandNames.get(product.brandId) : undefined;
    const { full, reserved } = stock.get(row.productId) ?? { full: 0, reserved: 0 };
    const name = product?.name ?? `Produit ${row.productId}`;
    return {
      ...row,
      name: brand ? `${brand} · ${name}` : name,
      accessory: product?.kind === 'accessory',
      full,
      reserved,
      cover: daysOfCover(
        full - reserved,
        coverBasis === 'period' ? row.perDay : (recentPace.get(row.productId) ?? 0),
      ),
    };
  });
  rows.sort((a, b) => b.margin - a.margin || a.name.localeCompare(b.name));

  return {
    rows,
    monthly: monthlySeries(yearSales, bottleItems, 12, now),
    weekday: weekdayProfile(sales, bottleItems, addDays(startOfDay(end), -(observed - 1)), end),
    hasSales: sales.length > 0 || yearSales.length > 0,
    saleCount: sales.length,
    observedDays: observed,
    coverBasis,
  };
}
