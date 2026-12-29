/**
 * Recherche générale : un index en mémoire de tout ce que la session a le droit de voir.
 * Les marges et coûts d'achat n'y figurent jamais.
 */
import { db } from './db';
import type { StoreLabels } from './types';
import type { Permission } from '../lib/permissions';
import { formatDate, formatMoney } from '../lib/format';
import { dayKey } from '../lib/dates';
import { matchesSearch } from '../lib/search';

export type SearchKind =
  | 'sale'
  | 'customer'
  | 'product'
  | 'delivery'
  | 'payment'
  | 'purchase'
  | 'supplier'
  | 'expense'
  | 'cash'
  | 'obligation'
  | 'emptyReturn'
  | 'transfer'
  | 'inventory';

export interface SearchEntry {
  key: string;
  kind: SearchKind;
  title: string;
  subtitle: string;
  /** Tout ce qui permet de retrouver la ligne. */
  text: string;
  date?: string;
  amount?: number;
  voided?: boolean;
  details: [label: string, value: string][];
  link?: { to: string; label: string };
}

export interface SearchSession {
  can: (permission: Permission) => boolean;
  /** Livreur : uniquement ses tournées du jour. */
  driverOnly?: { userId: number };
}

type Draft = Omit<SearchEntry, 'text' | 'details'> & {
  details: [string, string | undefined][];
  extra?: (string | undefined)[];
};

/** Complète la fiche et rassemble le texte cherché (dont la date et le montant tels qu'on les tape). */
function entry({ extra = [], details, ...row }: Draft): SearchEntry {
  const kept = details.filter((line): line is [string, string] => Boolean(line[1]));
  const day = row.date ? dayKey(row.date).split('-').reverse().join('/') : undefined;
  return {
    ...row,
    details: kept,
    text: [
      row.title,
      row.subtitle,
      ...kept.map(([, value]) => value),
      day,
      row.amount === undefined ? undefined : String(Math.round(Math.abs(row.amount))),
      row.voided ? 'annulé annulée' : undefined,
      ...extra,
    ]
      .filter(Boolean)
      .join(' '),
  };
}

const join = (...parts: (string | undefined | false)[]) => parts.filter(Boolean).join(' · ');

export async function loadSearchIndex(
  session: SearchSession,
  labels: StoreLabels,
  now: Date = new Date(),
): Promise<SearchEntry[]> {
  const { can, driverOnly } = session;
  const see = driverOnly
    ? () => false
    : (...permissions: Permission[]) => permissions.some((permission) => can(permission));
  const out: SearchEntry[] = [];

  const [products, brands, suppliers, customers, warehouses] = await Promise.all([
    db.products.toArray(),
    db.brands.toArray(),
    db.suppliers.toArray(),
    db.customers.toArray(),
    db.warehouses.toArray(),
  ]);
  const brandName = new Map(brands.map((row) => [row.id!, row.name]));
  const productName = new Map(
    products.map((row) => [
      row.id!,
      join(brandName.get(row.brandId ?? -1), row.name) || row.name,
    ]),
  );
  const supplierName = new Map(suppliers.map((row) => [row.id!, row.name]));
  const customerById = new Map(customers.map((row) => [row.id!, row]));
  const warehouseName = new Map(warehouses.map((row) => [row.id!, row.name]));
  const lines = (items: { productId: number; qty: number }[]) =>
    items.map((item) => `${item.qty} × ${productName.get(item.productId) ?? '?'}`).join(', ');

  if (see('sale.create', 'accounting.view')) {
    const [sales, items] = await Promise.all([db.sales.toArray(), db.saleItems.toArray()]);
    const bySale = new Map<number, typeof items>();
    for (const item of items) {
      const list = bySale.get(item.saleId);
      if (list) list.push(item);
      else bySale.set(item.saleId, [item]);
    }
    for (const sale of sales) {
      const customer = sale.customer || labels.walkInCustomer;
      const number = sale.number ?? `#${sale.id}`;
      out.push(
        entry({
          key: `sale-${sale.id}`,
          kind: 'sale',
          title: `${number} · ${customer}`,
          subtitle: join(formatDate(sale.date), lines(bySale.get(sale.id!) ?? [])),
          date: sale.date,
          amount: sale.total,
          voided: Boolean(sale.voidedAt),
          details: [
            ['Date', formatDate(sale.date)],
            [labels.customer, customer],
            ['Téléphone', customerById.get(sale.customerId ?? -1)?.phone],
            [labels.products, lines(bySale.get(sale.id!) ?? [])],
            ['Type', sale.mode === 'exchange' ? labels.exchange : labels.withBottle],
            [
              'Paiement',
              sale.paymentMode === 'credit'
                ? labels.credit
                : join(sale.paymentMethod ?? labels.cash, sale.paymentRef),
            ],
            ['Total', formatMoney(sale.total)],
            ['Par', sale.createdBy],
            ['Note', sale.notes],
            ['Annulation', sale.voidReason],
          ],
          link: can('accounting.view')
            ? { to: '/comptabilite?tab=journal', label: 'Ouvrir le journal' }
            : undefined,
        }),
      );
    }
  }

  if (see('customer.view')) {
    for (const customer of customers) {
      out.push(
        entry({
          key: `customer-${customer.id}`,
          kind: 'customer',
          title: customer.name,
          subtitle: join(customer.phone, customer.area) || labels.customer,
          details: [
            ['Téléphone', customer.phone],
            ['Quartier', customer.area],
            ['Adresse', customer.address],
            ['Repère', customer.landmark],
            ['Note', customer.notes],
          ],
          link: {
            to: `/clients?q=${encodeURIComponent(customer.name)}`,
            label: 'Ouvrir la fiche',
          },
        }),
      );
    }
  }

  if (see('stock.view', 'sale.create')) {
    for (const product of products) {
      out.push(
        entry({
          key: `product-${product.id}`,
          kind: 'product',
          title: productName.get(product.id!)!,
          subtitle: join(formatMoney(product.salePrice), !product.active && 'inactif'),
          amount: product.salePrice,
          details: [['Prix de vente', formatMoney(product.salePrice)]],
          link: can('stock.view')
            ? { to: `/stock?q=${encodeURIComponent(product.name)}`, label: 'Voir le stock' }
            : undefined,
        }),
      );
    }
  }

  if (can('delivery.view')) {
    const today = dayKey(now);
    for (const delivery of await db.deliveries.toArray()) {
      if (driverOnly && (delivery.driverId !== driverOnly.userId || dayKey(delivery.date) !== today))
        continue;
      const status = {
        pending: 'À livrer',
        delivered: 'Livrée',
        absent: 'Client absent',
        cancelled: 'Annulée',
      }[delivery.status as string];
      const number = delivery.number ?? `#${delivery.id}`;
      out.push(
        entry({
          key: `delivery-${delivery.id}`,
          kind: 'delivery',
          title: `${number} · ${delivery.customerName}`,
          subtitle: join(formatDate(delivery.date), delivery.area, status),
          date: delivery.date,
          amount: delivery.total,
          details: [
            ['Date', formatDate(delivery.date)],
            ['État', status],
            [labels.customer, delivery.customerName],
            ['Téléphone', delivery.phone],
            ['Adresse', join(delivery.area, delivery.address, delivery.landmark)],
            [labels.products, lines(delivery.items)],
            ['Total', formatMoney(delivery.total)],
            ['Livreur', delivery.driverName],
            ['Note', delivery.note],
          ],
          link: { to: '/livraisons', label: `Ouvrir les ${labels.deliveries.toLowerCase()}` },
        }),
      );
    }
  }

  if (see('accounting.view', 'customer.view')) {
    for (const movement of await db.creditMovements.toArray()) {
      if (movement.type !== 'payment') continue;
      const customer = customerById.get(movement.customerId)?.name ?? labels.customer;
      out.push(
        entry({
          key: `payment-${movement.id}`,
          kind: 'payment',
          title: customer,
          subtitle: join(formatDate(movement.date), movement.label),
          date: movement.date,
          amount: Math.abs(movement.amount),
          voided: Boolean(movement.voidedAt),
          details: [
            ['Date', formatDate(movement.date)],
            [labels.customer, customer],
            ['Montant', formatMoney(Math.abs(movement.amount))],
            ['Libellé', movement.label],
            ['Par', movement.createdBy],
          ],
          link: { to: `/clients?q=${encodeURIComponent(customer)}`, label: 'Ouvrir la fiche' },
        }),
      );
    }
  }

  if (see('purchase.manage', 'accounting.view')) {
    const [purchases, items] = await Promise.all([
      db.purchases.toArray(),
      db.purchaseItems.toArray(),
    ]);
    for (const purchase of purchases) {
      const supplier = supplierName.get(purchase.supplierId) ?? labels.supplier;
      const number = purchase.number ?? `#${purchase.id}`;
      const content = lines(items.filter((item) => item.purchaseId === purchase.id));
      out.push(
        entry({
          key: `purchase-${purchase.id}`,
          kind: 'purchase',
          title: `${number} · ${supplier}`,
          subtitle: join(formatDate(purchase.date), content),
          date: purchase.date,
          amount: purchase.total,
          voided: Boolean(purchase.voidedAt),
          details: [
            ['Date', formatDate(purchase.date)],
            [labels.supplier, supplier],
            [labels.products, content],
            ['Total', formatMoney(purchase.total)],
            ['Paiement', purchase.paymentMode === 'credit' ? labels.credit : labels.cash],
            ['Par', purchase.createdBy],
            ['Note', purchase.notes],
          ],
          link: can('purchase.manage') ? { to: '/achats', label: 'Ouvrir les achats' } : undefined,
        }),
      );
    }
  }

  if (see('purchase.manage')) {
    for (const supplier of suppliers) {
      out.push(
        entry({
          key: `supplier-${supplier.id}`,
          kind: 'supplier',
          title: supplier.name,
          subtitle: supplier.phone ?? labels.supplier,
          details: [['Téléphone', supplier.phone]],
          link: { to: '/achats', label: 'Ouvrir les achats' },
        }),
      );
    }
  }

  if (see('accounting.view')) {
    const [expenses, movements, obligations] = await Promise.all([
      db.expenses.toArray(),
      db.cashMovements.where('type').anyOf('cash_in', 'cash_out').toArray(),
      db.obligations.toArray(),
    ]);
    const journal = { to: '/comptabilite?tab=journal', label: 'Ouvrir le journal' };
    for (const expense of expenses) {
      out.push(
        entry({
          key: `expense-${expense.id}`,
          kind: 'expense',
          title: expense.category,
          subtitle: join(formatDate(expense.date), expense.note),
          date: expense.date,
          amount: expense.amount,
          voided: Boolean(expense.voidedAt),
          details: [
            ['Date', formatDate(expense.date)],
            ['Montant', formatMoney(expense.amount)],
            ['Note', expense.note],
            ['Par', expense.createdBy],
          ],
          link: { to: '/comptabilite?tab=depenses', label: 'Ouvrir les dépenses' },
        }),
      );
    }
    for (const movement of movements) {
      out.push(
        entry({
          key: `cash-${movement.id}`,
          kind: 'cash',
          title: movement.label,
          subtitle: join(formatDate(movement.date), movement.method, movement.reference),
          date: movement.date,
          amount: movement.amount,
          voided: Boolean(movement.voidedAt),
          details: [
            ['Date', formatDate(movement.date)],
            ['Montant', formatMoney(movement.amount)],
            ['Mode', movement.method ?? labels.cash],
            ['Référence', movement.reference],
            ['Par', movement.createdBy],
          ],
          link: journal,
        }),
      );
    }
    for (const row of obligations) {
      out.push(
        entry({
          key: `obligation-${row.id}`,
          kind: 'obligation',
          title: row.partyName,
          subtitle: join(formatDate(row.date), row.motive),
          date: row.date,
          amount: row.amount,
          voided: Boolean(row.voidedAt),
          details: [
            ['Date', formatDate(row.date)],
            ['Motif', row.motive],
            ['Montant', formatMoney(row.amount)],
            ['Échéance', row.dueDate ? formatDate(row.dueDate) : undefined],
          ],
          link: { to: '/comptabilite?tab=dettes', label: 'Ouvrir les dettes et créances' },
        }),
      );
    }
  }

  if (see('stock.view')) {
    for (const row of await db.emptyReturns.toArray()) {
      const product = productName.get(row.productId) ?? labels.bottle;
      out.push(
        entry({
          key: `empty-${row.id}`,
          kind: 'emptyReturn',
          title: row.customer || labels.walkInCustomer,
          subtitle: join(formatDate(row.date), `${row.qty} × ${product}`),
          date: row.date,
          amount: row.depositRefund,
          voided: Boolean(row.voidedAt),
          details: [
            ['Date', formatDate(row.date)],
            [labels.bottles, `${row.qty} × ${product}`],
            [`Remboursement`, formatMoney(row.depositRefund)],
            ['Par', row.createdBy],
          ],
          link: { to: '/stock', label: 'Ouvrir le stock' },
        }),
      );
    }
    for (const transfer of await db.transfers.toArray()) {
      const route = `${warehouseName.get(transfer.fromWarehouseId) ?? '?'} → ${warehouseName.get(transfer.toWarehouseId) ?? '?'}`;
      const content = transfer.lines.map((line) => line.productName).join(', ');
      out.push(
        entry({
          key: `transfer-${transfer.id}`,
          kind: 'transfer',
          title: `${transfer.number ?? `#${transfer.id}`} · ${route}`,
          subtitle: join(formatDate(transfer.date), content, transfer.voidedAt ? 'Annulé' : undefined),
          date: transfer.date,
          details: [
            ['Date', formatDate(transfer.date)],
            [labels.products, content],
            ['Note', transfer.note],
            ['Par', transfer.createdBy],
          ],
          link: { to: '/depots', label: 'Ouvrir les transferts' },
        }),
      );
    }
  }

  if (see('stock.adjust')) {
    for (const inventory of await db.inventories.toArray()) {
      const status = inventory.status === 'closed' ? 'Clôturé' : 'En cours';
      out.push(
        entry({
          key: `inventory-${inventory.id}`,
          kind: 'inventory',
          title: inventory.number ?? `#${inventory.id}`,
          subtitle: join(formatDate(inventory.date), warehouseName.get(inventory.warehouseId ?? -1), status),
          date: inventory.date,
          details: [
            ['Date', formatDate(inventory.date)],
            ['État', status],
            ['Note', inventory.note],
            ['Par', inventory.createdBy],
          ],
          link: { to: '/inventaire', label: 'Ouvrir l’inventaire' },
        }),
      );
    }
  }

  return out;
}

/** Résultats les plus récents d'abord ; les fiches sans date gardent l'ordre alphabétique. */
export function searchEntries(index: SearchEntry[], term: string): SearchEntry[] {
  if (term.trim().length < 2) return [];
  return index
    .filter((row) => matchesSearch(term, row.text))
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.title.localeCompare(b.title, 'fr'));
}
