import { creditTotals, db, readPaymentMethods, walletTotals } from '../db/db';
import type { CashMovement, Expense, Product, Purchase, Sale } from '../db/types';
import { addDays, dayKey, getPeriodRange, isInRange, startOfDay, type PeriodKey } from './dates';

export interface ProductReportRow {
  productId: number;
  name: string;
  brandName: string;
  qty: number;
  revenue: number;
  cost: number;
  margin: number;
}

export interface ExpenseCategoryRow {
  category: string;
  amount: number;
}

export interface DailyPoint {
  key: string;
  date: Date;
  revenue: number;
  margin: number;
  salesCount: number;
}

export interface MethodReportRow {
  code: string;
  label: string;
  /** Flux net de la période sur ce mode */
  flow: number;
  /** Solde cumulé de ce mode (espèces = caisse comptée) */
  balance: number;
}

export interface Report {
  rangeLabel: string;
  start: Date;
  end: Date;
  salesCount: number;
  revenue: number;
  /** Frais de livraison facturés : produit annexe, hors marge sur le gaz */
  deliveryFees: number;
  cost: number;
  margin: number;
  expenses: number;
  net: number;
  purchasesTotal: number;
  /** Achats réellement payés en espèces sur la période */
  purchasesCash: number;
  /** Règlements fournisseurs sortis de caisse sur la période */
  supplierPayments: number;
  /** Part des achats à crédit fournisseur sur la période */
  purchasesCredit: number;
  depositsCollected: number;
  depositRefunds: number;
  netDeposits: number;
  depositLiability: number;
  bottlesInCirculation: number;
  bottlesSold: number;
  /** Ventes réglées en espèces sur la période (hors crédit) */
  cashSales: number;
  /** Total des ventes à crédit sur la période */
  creditSales: number;
  /** Règlements de crédit encaissés sur la période */
  creditPayments: number;
  /** Encours total dû par les clients (toutes périodes) */
  receivables: number;
  /** Nombre de clients débiteurs */
  debtorCount: number;
  cashFlow: number;
  /** Solde de la caisse en espèces */
  cashBalance: number;
  /** Flux et soldes par mode d'encaissement */
  methods: MethodReportRow[];
  productRows: ProductReportRow[];
  expenseRows: ExpenseCategoryRow[];
  daily: DailyPoint[];
}

export async function computeReport(period: PeriodKey): Promise<Report> {
  const range = getPeriodRange(period);
  // H2 : seules les lignes de la période sont lues (index `date`), avec un jour de marge de chaque
  // côté (fuseaux, heures de saisie) puis filtrées exactement par `isInRange`. Les cumuls
  // (caisse, créances) viennent des soldes incrémentaux ; les consignes ne lisent que les ventes
  // « avec bouteille ». Avant, toutes les tables étaient chargées en entier à chaque affichage.
  const low = new Date(range.start.getTime() - 86_400_000).toISOString();
  const high = new Date(range.end.getTime() + 86_400_000).toISOString();
  const windowed = <T,>(table: { where(index: string): { between(a: string, b: string, lo: boolean, hi: boolean): { toArray(): Promise<T[]> } } }) =>
    table.where('date').between(low, high, true, true).toArray();

  let [salesWin, expensesWin, purchasesWin, movementsWin, emptyReturns, withBottleSales, products, brands] =
    await Promise.all([
      windowed<Sale>(db.sales as never),
      windowed<Expense>(db.expenses as never),
      windowed<Purchase>(db.purchases as never),
      windowed<CashMovement>(db.cashMovements as never),
      db.emptyReturns.toArray(),
      db.sales.where('mode').equals('with_bottle').toArray(),
      db.products.toArray(),
      db.brands.toArray(),
    ]);
  const [wallets, credit] = await Promise.all([walletTotals(), creditTotals()]);

  // Les documents annulés sont exclus ; leurs écritures de caisse s'annulent avec leur contre-passation.
  const sales = salesWin.filter((s) => !s.voidedAt);
  const expenses = expensesWin.filter((e) => !e.voidedAt);
  emptyReturns = emptyReturns.filter((e) => !e.voidedAt);
  const purchases = purchasesWin.filter((p) => !p.voidedAt);
  withBottleSales = withBottleSales.filter((s) => !s.voidedAt);

  const salesIn = sales.filter((s) => isInRange(s.date, range));
  const saleIds = new Set(salesIn.map((s) => s.id!));
  const itemsIn =
    saleIds.size === 0 ? [] : await db.saleItems.where('saleId').anyOf([...saleIds]).toArray();
  const expensesIn = expenses.filter((e) => isInRange(e.date, range));
  const returnsIn = emptyReturns.filter((e) => isInRange(e.date, range));
  const purchasesIn = purchases.filter((p) => isInRange(p.date, range));
  const movementsIn = movementsWin.filter((movement) => isInRange(movement.date, range));

  const productById = new Map<number, Product>(products.map((p) => [p.id!, p]));
  const brandNameById = new Map<number, string>(brands.map((b) => [b.id!, b.name]));

  const rowMap = new Map<number, ProductReportRow>();
  for (const item of itemsIn) {
    const product = productById.get(item.productId);
    const current =
      rowMap.get(item.productId) ??
      ({
        productId: item.productId,
        name: product?.name ?? 'Produit supprimé',
        brandName: product?.brandId != null ? brandNameById.get(product.brandId) ?? '—' : '—',
        qty: 0,
        revenue: 0,
        cost: 0,
        margin: 0,
      } satisfies ProductReportRow);
    current.qty += item.qty;
    current.revenue += item.unitPrice * item.qty;
    current.cost += item.unitCost * item.qty;
    current.margin += (item.unitPrice - item.unitCost) * item.qty;
    rowMap.set(item.productId, current);
  }
  const productRows = [...rowMap.values()].sort((a, b) => b.revenue - a.revenue);

  const expenseMap = new Map<string, number>();
  for (const expense of expensesIn) {
    expenseMap.set(expense.category, (expenseMap.get(expense.category) ?? 0) + expense.amount);
  }
  const expenseRows = [...expenseMap.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);

  const revenue = salesIn.reduce((sum, s) => sum + s.gasTotal, 0);
  const cost = salesIn.reduce((sum, s) => sum + s.costTotal, 0);
  const margin = revenue - cost;
  const expensesTotal = expensesIn.reduce((sum, e) => sum + e.amount, 0);
  const purchasesTotal = purchasesIn.reduce((sum, p) => sum + p.total, 0);
  const purchasesCredit = purchasesIn
    .filter((purchase) => purchase.paymentMode === 'credit')
    .reduce((sum, purchase) => sum + purchase.total, 0);
  const depositsCollected = salesIn.reduce((sum, s) => sum + s.depositTotal, 0);
  const depositRefunds = returnsIn.reduce((sum, e) => sum + e.depositRefund, 0);
  const creditSales = salesIn
    .filter((sale) => sale.paymentMode === 'credit')
    .reduce((sum, sale) => sum + sale.total, 0);
  // Les mouvements annulés sont comptés hors catégories ; seule la contre-passation (type « void ») les compense dans le flux.
  const live = movementsIn.filter((movement) => !movement.voidedAt);
  const deliveryFees = salesIn.reduce((sum, s) => sum + (s.deliveryFee ?? 0), 0);
  const cashSales = live
    .filter((movement) => movement.type === 'sale')
    .reduce((sum, movement) => sum + movement.amount, 0);
  const creditPayments = live
    .filter((movement) => movement.type === 'credit_payment')
    .reduce((sum, movement) => sum + movement.amount, 0);
  const purchasesCash = Math.abs(
    live
      .filter((movement) => movement.type === 'purchase')
      .reduce((sum, movement) => sum + movement.amount, 0),
  );
  const supplierPayments = Math.abs(
    live
      .filter((movement) => movement.type === 'supplier_payment')
      .reduce((sum, movement) => sum + movement.amount, 0),
  );
  const receivables = [...credit.values()].reduce((sum, amount) => sum + amount, 0);
  const debtorCount = [...credit.values()].filter((balance) => balance > 0.5).length;
  // Les consignes n'existent que sur les ventes « avec bouteille » (aucune consigne à l'échange).
  const depositLiability =
    withBottleSales.reduce((sum, s) => sum + s.depositTotal, 0) -
    emptyReturns.reduce((sum, e) => sum + e.depositRefund, 0);
  const bottlesSold = itemsIn.reduce((sum, item) => sum + item.qty, 0);
  const bottlesInCirculation = await (async () => {
    const ids = withBottleSales.map((s) => s.id!);
    const items = ids.length === 0 ? [] : await db.saleItems.where('saleId').anyOf(ids).toArray();
    const soldWithBottle = items.reduce((sum, i) => sum + i.qty, 0);
    const refunded = emptyReturns.reduce((sum, row) => sum + row.qty, 0);
    return Math.max(0, soldWithBottle - refunded);
  })();

  const daily = buildDaily(salesIn.map((s) => ({ date: s.date, gasTotal: s.gasTotal, margin: s.gasTotal - s.costTotal })), period);

  return {
    rangeLabel: range.label,
    start: range.start,
    end: range.end,
    salesCount: salesIn.length,
    revenue,
    deliveryFees,
    cost,
    margin,
    expenses: expensesTotal,
    net: margin + deliveryFees - expensesTotal,
    purchasesTotal,
    purchasesCash,
    supplierPayments,
    purchasesCredit,
    depositsCollected,
    depositRefunds,
    netDeposits: depositsCollected - depositRefunds,
    depositLiability,
    bottlesInCirculation,
    bottlesSold,
    cashSales,
    creditSales,
    creditPayments,
    receivables,
    debtorCount,
    cashFlow: movementsIn.reduce((sum, movement) => sum + movement.amount, 0),
    cashBalance: wallets.get('cash') ?? 0,
    methods: await (async () => {
      const methodRows = readPaymentMethods((await db.settings.get('paymentMethods'))?.value);
      const codes = new Set<string>(methodRows.filter((m) => m.enabled).map((m) => m.code));
      for (const code of wallets.keys()) codes.add(code);
      codes.add('cash');
      return [...codes]
        .map((code) => {
          const own = (movement: { method?: string }) => (movement.method || 'cash') === code;
          return {
            code,
            label: methodRows.find((m) => m.code === code)?.label ?? code,
            flow: movementsIn.filter(own).reduce((sum, m) => sum + m.amount, 0),
            balance: wallets.get(code) ?? 0,
          };
        })
        .sort((a, b) => (a.code === 'cash' ? -1 : b.code === 'cash' ? 1 : a.label.localeCompare(b.label)));
    })(),
    productRows,
    expenseRows,
    daily,
  };
}

function buildDaily(
  sales: { date: string; gasTotal: number; margin: number }[],
  period: PeriodKey,
): DailyPoint[] {
  const range = getPeriodRange(period);
  const today = startOfDay();
  let start = startOfDay(range.start);
  if (period === 'all') start = startOfDay(addDays(today, -29));
  // Longue période libre : le graphique ne garde que les 60 derniers jours de la plage.
  if (period.startsWith('range:') && range.end.getTime() - start.getTime() > 60 * 86_400_000) {
    start = startOfDay(addDays(range.end, -59));
  }
  if (period === 'today') start = today;

  const byDay = new Map<string, DailyPoint>();
  const cursor = new Date(start);
  while (cursor.getTime() <= range.end.getTime()) {
    const key = dayKey(cursor);
    byDay.set(key, { key, date: new Date(cursor), revenue: 0, margin: 0, salesCount: 0 });
    cursor.setDate(cursor.getDate() + 1);
  }

  for (const sale of sales) {
    const key = dayKey(sale.date);
    const point = byDay.get(key);
    if (!point) continue;
    point.revenue += sale.gasTotal;
    point.margin += sale.margin;
    point.salesCount += 1;
  }

  return [...byDay.values()].sort((a, b) => a.date.getTime() - b.date.getTime());
}
