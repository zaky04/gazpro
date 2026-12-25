import {
  analyzeProducts,
  coveredDays,
  daysOfCover,
  monthlySeries,
  weekdayProfile,
  type MonthPoint,
  type ProductAnalysis,
} from '../lib/analytics';
import { addDays, startOfDay } from '../lib/dates';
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
  /** Des ventes existent sur les 12 derniers mois (les graphiques ont quelque chose à montrer) */
  hasSales: boolean;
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

export async function loadAnalytics(
  days: number,
  scope: number | 'all' | undefined,
  now: Date = new Date(),
): Promise<AnalyticsData> {
  const warehouseId = scope ?? (await resolveActiveWarehouseId());
  const today = startOfDay(now);
  const since = addDays(today, -(days - 1));

  const allYear = (
    await db.sales.where('date').aboveOrEqual(addDays(today, -365).toISOString()).toArray()
  ).filter((s) => !s.voidedAt);
  const yearSales =
    warehouseId === 'all' ? allYear : await salesOfWarehouse(allYear, warehouseId);
  const sales = yearSales.filter((s) => s.date >= since.toISOString());

  const [products, brands, items, stock, firstSale] = await Promise.all([
    db.products.toArray(),
    db.brands.toArray(),
    db.saleItems
      .where('saleId')
      .anyOf(yearSales.map((s) => s.id!))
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

  const rows = analyzeProducts(sales, items, days, {
    productIds: products.filter((p) => p.active).map((p) => p.id!),
    spanOf: (id) => coveredDays(days, [firstSale?.date, firstMove.get(id)], now),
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
      cover: daysOfCover(full - reserved, row.perDay),
    };
  });
  rows.sort((a, b) => b.margin - a.margin || a.name.localeCompare(b.name));

  const observed = coveredDays(days, [firstSale?.date], now);
  return {
    rows,
    monthly: monthlySeries(yearSales, bottleItems, 12, now),
    weekday: weekdayProfile(sales, bottleItems, addDays(today, -(observed - 1)), now),
    hasSales: yearSales.length > 0,
  };
}
