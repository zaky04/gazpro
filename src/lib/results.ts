import { db, loadSupplierBalances } from '../db/db';
import { bankBalanceOf } from '../db/treasury';
import { loadObligations } from '../db/obligations';
import type {
  CashMovement,
  CashPeriod,
  CommissionPayment,
  CreditMovement,
  EmptyReturn,
  Expense,
  Product,
  Sale,
  SaleItem,
  StockMovement,
} from '../db/types';
import { isCashMovement } from '../db/db';
import { addDays, endOfDay, isInRange, startOfDay, type DateRange } from './dates';

/**
 * Résultats de l'activité : compte de résultat sur une période et situation patrimoniale.
 * Séparé de la trésorerie : on y suit la rentabilité (ce qu'on a gagné), pas l'argent en caisse.
 */

export interface FinanceData {
  sales: Sale[];
  saleItems: SaleItem[];
  expenses: Expense[];
  commissions: CommissionPayment[];
  emptyReturns: EmptyReturn[];
  cashPeriods: CashPeriod[];
  products: Product[];
  stockMovements: StockMovement[];
  cashMovements: CashMovement[];
  creditMovements: CreditMovement[];
  bankBalance: number;
  supplierDebt: number;
  /** Total de tous les approvisionnements non annulés */
  purchasesTotal: number;
  /** Dettes et créances manuelles restantes (personnel, factures, avances…) */
  otherDebts: number;
  otherReceivables: number;
}

export async function loadFinanceData(): Promise<FinanceData> {
  const [
    sales,
    saleItems,
    expenses,
    commissions,
    emptyReturns,
    cashPeriods,
    products,
    stockMovements,
    cashMovements,
    creditMovements,
    bankEntries,
    supplierBalances,
    purchases,
    obligations,
  ] = await Promise.all([
    db.sales.toArray(),
    db.saleItems.toArray(),
    db.expenses.toArray(),
    db.commissionPayments.toArray(),
    db.emptyReturns.toArray(),
    db.cashPeriods.toArray(),
    db.products.toArray(),
    db.stockMovements.toArray(),
    db.cashMovements.toArray(),
    db.creditMovements.toArray(),
    db.bankEntries.toArray(),
    loadSupplierBalances(),
    db.purchases.toArray(),
    loadObligations(),
  ]);
  return {
    sales: sales.filter((row) => !row.voidedAt),
    saleItems,
    expenses: expenses.filter((row) => !row.voidedAt),
    commissions: commissions.filter((row) => !row.voidedAt),
    emptyReturns: emptyReturns.filter((row) => !row.voidedAt),
    cashPeriods,
    products,
    stockMovements,
    cashMovements,
    creditMovements,
    bankBalance: bankBalanceOf(bankEntries),
    supplierDebt: supplierBalances.reduce((sum, row) => sum + Math.max(0, row.balance), 0),
    otherDebts: obligations.filter((row) => row.kind === 'debt').reduce((sum, row) => sum + row.remaining, 0),
    otherReceivables: obligations
      .filter((row) => row.kind === 'receivable')
      .reduce((sum, row) => sum + row.remaining, 0),
    purchasesTotal: purchases.filter((row) => !row.voidedAt).reduce((sum, row) => sum + row.total, 0),
  };
}

export interface ChargeRow {
  label: string;
  amount: number;
}

export interface IncomeStatement {
  revenue: number;
  cost: number;
  grossMargin: number;
  /** Marge brute / chiffre d'affaires (null sans vente) */
  grossRate: number | null;
  deliveryFees: number;
  charges: ChargeRow[];
  chargesTotal: number;
  /** Écarts de caisse constatés à la clôture des périodes (négatif = manque) */
  cashDifferences: number;
  netResult: number;
  /** Part du coût des bouteilles vendues encore due aux fournisseurs (0 à 1) */
  unpaidShare: number;
  /** Marge des ventes qui ne sera effective qu'après remboursement des fournisseurs */
  unrealizedMargin: number;
  /** Résultat net moins la marge non encore réalisée */
  realizedResult: number;
  /** Net / chiffre d'affaires (null sans vente) */
  netRate: number | null;
  salesCount: number;
  bottlesSold: number;
  /** Chiffre d'affaires nécessaire pour couvrir les charges au taux de marge actuel */
  breakEven: number | null;
}

export function incomeStatement(data: FinanceData, range: DateRange): IncomeStatement {
  const salesIn = data.sales.filter((sale) => isInRange(sale.date, range));
  const revenue = salesIn.reduce((sum, sale) => sum + sale.gasTotal, 0);
  const cost = salesIn.reduce((sum, sale) => sum + sale.costTotal, 0);
  const grossMargin = revenue - cost;
  const deliveryFees = salesIn.reduce((sum, sale) => sum + (sale.deliveryFee ?? 0), 0);
  const ids = new Set(salesIn.map((sale) => sale.id));
  const bottlesSold = data.saleItems
    .filter((item) => ids.has(item.saleId))
    .reduce((sum, item) => sum + item.qty, 0);

  const byCategory = new Map<string, number>();
  for (const expense of data.expenses) {
    if (!isInRange(expense.date, range)) continue;
    byCategory.set(expense.category, (byCategory.get(expense.category) ?? 0) + expense.amount);
  }
  const charges: ChargeRow[] = [...byCategory.entries()]
    .map(([label, amount]) => ({ label, amount }))
    .sort((a, b) => b.amount - a.amount);
  const commissions = data.commissions
    .filter((payment) => isInRange(payment.date, range))
    .reduce((sum, payment) => sum + payment.amount, 0);
  if (commissions > 0) charges.push({ label: 'Commissions versées', amount: commissions });
  const chargesTotal = charges.reduce((sum, row) => sum + row.amount, 0);

  // Les écarts de caisse sont rattachés à la période qui contient le jour de clôture.
  const cashDifferences = data.cashPeriods
    .filter((period) => isInRange(`${period.end}T12:00:00`, range))
    .reduce((sum, period) => sum + period.difference, 0);

  const netResult = grossMargin + deliveryFees - chargesTotal + cashDifferences;

  // Bénéfice réalisé : la marge sur une marchandise prise à crédit n'est effective qu'après paiement du
  // fournisseur. Estimation : la dette est répartie à parts égales sur tout ce qui a été acheté ; la part
  // attachée à la marchandise déjà vendue réduit proportionnellement la marge de la période.
  const soldCostAll = data.sales.reduce((sum, sale) => sum + sale.costTotal, 0);
  const soldShare = data.purchasesTotal > 0 ? Math.min(1, soldCostAll / data.purchasesTotal) : 1;
  const debtOnSold = data.supplierDebt * soldShare;
  const unpaidShare = soldCostAll > 0 ? Math.min(1, debtOnSold / soldCostAll) : 0;
  const unrealizedMargin = Math.max(0, grossMargin) * unpaidShare;
  const grossRate = revenue > 0 ? grossMargin / revenue : null;
  const fixedCharges = chargesTotal - cashDifferences;
  return {
    revenue,
    cost,
    grossMargin,
    grossRate,
    deliveryFees,
    charges,
    chargesTotal,
    cashDifferences,
    netResult,
    unpaidShare,
    unrealizedMargin,
    realizedResult: netResult - unrealizedMargin,
    netRate: revenue > 0 ? netResult / revenue : null,
    salesCount: salesIn.length,
    bottlesSold,
    breakEven: grossRate && grossRate > 0 ? Math.max(0, fixedCharges - deliveryFees) / grossRate : null,
  };
}

/** Période de même durée juste avant celle-ci, pour la comparaison. */
export function previousRange(range: DateRange): DateRange {
  const days = Math.max(1, Math.round((range.end.getTime() - range.start.getTime()) / 86_400_000));
  const end = endOfDay(addDays(range.start, -1));
  const start = startOfDay(addDays(range.start, -days));
  return { start, end, label: 'Période précédente' };
}

export interface MonthResult {
  key: string;
  label: string;
  revenue: number;
  netResult: number;
}

export function monthlyResults(data: FinanceData, months = 6): MonthResult[] {
  const now = new Date();
  const rows: MonthResult[] = [];
  for (let offset = months - 1; offset >= 0; offset--) {
    const first = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0, 23, 59, 59, 999);
    const statement = incomeStatement(data, { start: first, end: last, label: '' });
    rows.push({
      key: `${first.getFullYear()}-${first.getMonth() + 1}`,
      label: first.toLocaleDateString('fr-FR', { month: 'short' }),
      revenue: statement.revenue,
      netResult: statement.netResult,
    });
  }
  return rows;
}

export interface Position {
  cash: number;
  bank: number;
  digital: number;
  stockValue: number;
  receivables: number;
  assets: number;
  supplierDebt: number;
  depositLiability: number;
  liabilities: number;
  netWorth: number;
}

/** Situation à ce jour : ce que le dépôt possède, ce qu'il doit, valeur nette. */
export function position(data: FinanceData): Position {
  const cash = data.cashMovements.filter(isCashMovement).reduce((sum, m) => sum + m.amount, 0);
  const digital = data.cashMovements
    .filter((m) => !isCashMovement(m))
    .reduce((sum, m) => sum + m.amount, 0);
  const priceById = new Map(data.products.map((p) => [p.id!, p.purchasePrice]));
  const stockValue = data.stockMovements.reduce(
    (sum, m) => sum + m.fullDelta * (priceById.get(m.productId) ?? 0),
    0,
  );
  const balances = new Map<number, number>();
  for (const movement of data.creditMovements) {
    balances.set(movement.customerId, (balances.get(movement.customerId) ?? 0) + movement.amount);
  }
  const receivables = [...balances.values()].filter((balance) => balance > 0.5).reduce((a, b) => a + b, 0);
  const depositLiability = Math.max(
    0,
    data.sales.reduce((sum, sale) => sum + sale.depositTotal, 0) -
      data.emptyReturns.reduce((sum, row) => sum + row.depositRefund, 0),
  );
  const allReceivables = receivables + data.otherReceivables;
  const allSupplierDebt = data.supplierDebt + data.otherDebts;
  const assets = cash + data.bankBalance + digital + Math.max(0, stockValue) + allReceivables;
  const liabilities = allSupplierDebt + depositLiability;
  return {
    cash,
    bank: data.bankBalance,
    digital,
    stockValue: Math.max(0, stockValue),
    receivables: allReceivables,
    assets,
    supplierDebt: allSupplierDebt,
    depositLiability,
    liabilities,
    netWorth: assets - liabilities,
  };
}
