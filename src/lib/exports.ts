import { recordAudit } from '../db/audit';
import {
  db,
  getSettings,
  loadCustomerAgingMap,
  loadCustomersWithBalance,
  loadStock,
} from '../db/db';
import { computeReport } from './report';
import { dayKey, getPeriodRange, isInRange, type PeriodKey } from './dates';
import { formatDate } from './format';

/** Neutralise une valeur qui serait interprétée comme une formule par Excel. */
function csvCell(value: string | number | undefined | null): string {
  if (typeof value === 'number') return String(value);
  let text = value === undefined || value === null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[";\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export async function downloadCsv(filename: string, rows: (string | number | undefined | null)[][]): Promise<void> {
  const content = rows.map((row) => row.map(csvCell).join(';')).join('\r\n');
  const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  await recordAudit({ action: 'export', entity: 'csv', summary: `Fichier exporté : ${filename}` });
}

function periodSuffix(period: PeriodKey): string {
  return period === 'all' ? 'tout' : period.replace(/:/g, '_');
}

function periodFile(period: PeriodKey): string {
  const range = getPeriodRange(period);
  const start = dayKey(range.start);
  const end = dayKey(range.end);
  return `${start}_${end}`;
}

export async function exportSalesCsv(period: PeriodKey): Promise<void> {
  const [settings, sales, saleItems, products, customers] = await Promise.all([
    getSettings(),
    db.sales.toArray(),
    db.saleItems.toArray(),
    db.products.toArray(),
    db.customers.toArray(),
  ]);
  const range = getPeriodRange(period);
  const rowsIn = sales
    .filter((sale) => !sale.voidedAt && isInRange(sale.date, range))
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const productNames = new Map(products.map((product) => [product.id!, product.name]));
  const customerPhones = new Map(customers.map((customer) => [customer.id!, customer.phone ?? '']));

  const rows: (string | number)[][] = [
    [
      'Numéro',
      'Date',
      'Client',
      'Téléphone',
      'Mode',
      'Paiement',
      'Produits',
      'Consignes',
      'Total',
      'Coût',
      'Marge',
      'Enregistré par',
    ],
  ];
  for (const sale of rowsIn) {
    const items = saleItems.filter((item) => item.saleId === sale.id);
    const detail = items
      .map((item) => `${productNames.get(item.productId) ?? 'Produit'} x${item.qty}`)
      .join(' | ');
    rows.push([
      sale.number ?? `#${sale.id}`,
      formatDate(sale.date),
      sale.customer ?? '—',
      sale.customerId ? customerPhones.get(sale.customerId) ?? '' : '',
      sale.mode === 'exchange' ? settings.labels.exchange : settings.labels.withBottle,
      sale.paymentMode === 'credit' ? settings.labels.credit : settings.labels.cash,
      detail,
      sale.depositTotal,
      sale.total,
      sale.costTotal,
      sale.gasTotal - sale.costTotal,
      sale.createdBy ?? '',
    ]);
  }
  await downloadCsv(`gazpro-ventes-${periodFile(period)}.csv`, rows);
}

export async function exportStockCsv(): Promise<void> {
  const [rowsIn, { labels }] = await Promise.all([loadStock(), getSettings()]);
  const rows: (string | number)[][] = [
    [labels.product, labels.supplier, labels.fullBottles, labels.emptyBottles, 'Seuil', 'À recommander', 'Prix achat', 'Prix vente', 'Consigne', 'Valeur stock'],
  ];
  for (const row of rowsIn) {
    const recommend = row.full <= row.lowStock ? Math.max(0, row.lowStock * 2 - row.full) : 0;
    rows.push([
      row.name,
      row.brandName,
      row.full,
      row.empty,
      row.lowStock,
      recommend,
      row.purchasePrice,
      row.salePrice,
      row.depositPrice,
      row.full * row.purchasePrice + row.empty * row.depositPrice,
    ]);
  }
  await downloadCsv(`gazpro-stock-${dayKey(new Date())}.csv`, rows);
}

export async function exportReceivablesCsv(): Promise<void> {
  const [customers, aging] = await Promise.all([
    loadCustomersWithBalance(),
    loadCustomerAgingMap(),
  ]);
  const rows: (string | number)[][] = [
    ['Client', 'Téléphone', 'Encours', 'Plafond', '0-30 j', '31-60 j', '61-90 j', '+90 j', 'Dernier mouvement'],
  ];
  for (const customer of customers) {
    const a = aging.get(customer.id!) ?? { current: 0, d31: 0, d61: 0, d90: 0, total: 0 };
    rows.push([
      customer.name,
      customer.phone ?? '',
      Math.max(0, customer.balance),
      customer.creditLimit ?? '',
      a.current,
      a.d31,
      a.d61,
      a.d90,
      customer.lastActivity ? formatDate(customer.lastActivity) : '',
    ]);
  }
  await downloadCsv(`gazpro-encours-clients-${dayKey(new Date())}.csv`, rows);
}

export async function exportExpensesCsv(period: PeriodKey): Promise<void> {
  const expenses = (await db.expenses.toArray())
    .filter((expense) => !expense.voidedAt && isInRange(expense.date, getPeriodRange(period)))
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const rows: (string | number)[][] = [['Date', 'Catégorie', 'Montant', 'Note', 'Enregistré par']];
  for (const expense of expenses) {
    rows.push([
      formatDate(expense.date),
      expense.category,
      expense.amount,
      expense.note ?? '',
      expense.createdBy ?? '',
    ]);
  }
  await downloadCsv(`gazpro-depenses-${periodSuffix(period)}-${periodFile(period)}.csv`, rows);
}

export async function exportMarginsCsv(period: PeriodKey): Promise<void> {
  const report = await computeReport(period);
  const rows: (string | number)[][] = [
    ['Produit', 'Fournisseur', 'Quantité', 'Chiffre d’affaires', 'Coût', 'Marge', 'Taux de marge'],
    ...report.productRows.map((row) => [
      row.name,
      row.brandName,
      row.qty,
      row.revenue,
      row.cost,
      row.margin,
      row.revenue > 0 ? `${((row.margin / row.revenue) * 100).toFixed(1)} %` : '',
    ]),
  ];
  await downloadCsv(`gazpro-marges-${periodSuffix(period)}-${periodFile(period)}.csv`, rows);
}
