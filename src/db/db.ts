import Dexie, { type EntityTable } from 'dexie';
import {
  cloneStockTotals,
  IncrementalAggregate,
  type CreditTotals,
  type StockTotals,
  type WalletTotals,
} from './aggregates';
import { type Permission, actorCan } from '../lib/permissions';
import { getActorRole, getActorUserId, isActorRequired } from '../lib/actor';
import { recordAudit } from './audit';
import type {
  MethodTotal,
  PaymentMethod,
  Brand,
  BrandSwap,
  BrandSwapRow,
  CashMovement,
  CashMovementType,
  CommissionPayment,
  CreditMovement,
  CreditReminder,
  Customer,
  CustomerAging,
  CustomerHoldings,
  CustomerPrice,
  CustomerRow,
  DayClosure,
  BankEntry,
  CashPeriod,
  Obligation,
  ObligationPayment,
  Delivery,
  DeliveryItem,
  DeliveryPaymentTiming,
  DeliverySettlement,
  DeliverySlot,
  DeliveryStatus,
  DepositAlertRow,
  DriverCash,
  EmptyReturn,
  Expense,
  Inventory,
  InventoryLine,
  PaymentMode,
  PriceTier,
  Product,
  Purchase,
  PurchaseItem,
  PurchaseLineInput,
  PurchasePaymentMode,
  RecoveryRow,
  ReminderChannel,
  Sale,
  SaleItem,
  SaleLineInput,
  SaleMode,
  SellerPerformance,
  Setting,
  StockAdjustment,
  StockMovement,
  StockMovementType,
  StockRow,
  StoreLabels,
  StoreSettings,
  Supplier,
  SupplierBalance,
  SupplierPayment,
  Transfer,
  TransferLine,
  User,
  UserRole,
  Warehouse,
  AuditEntry,
} from './types';
import { CASH_PERIOD_MODES, LOGO_STYLES } from './types';
import { dayKey } from '../lib/dates';
import {
  CASH_METHOD,
  DEFAULT_PAYMENT_METHODS,
  DEFAULT_ADJUSTMENT_REASONS,
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_PHONE_PREFIX,
} from '../lib/constants';

export const db = new Dexie('gazpro-db') as Dexie & {
  suppliers: EntityTable<Supplier, 'id'>;
  brands: EntityTable<Brand, 'id'>;
  brandSwaps: EntityTable<BrandSwap, 'id'>;
  products: EntityTable<Product, 'id'>;
  purchases: EntityTable<Purchase, 'id'>;
  purchaseItems: EntityTable<PurchaseItem, 'id'>;
  sales: EntityTable<Sale, 'id'>;
  saleItems: EntityTable<SaleItem, 'id'>;
  expenses: EntityTable<Expense, 'id'>;
  emptyReturns: EntityTable<EmptyReturn, 'id'>;
  adjustments: EntityTable<StockAdjustment, 'id'>;
  inventories: EntityTable<Inventory, 'id'>;
  warehouses: EntityTable<Warehouse, 'id'>;
  transfers: EntityTable<Transfer, 'id'>;
  stockMovements: EntityTable<StockMovement, 'id'>;
  cashMovements: EntityTable<CashMovement, 'id'>;
  customers: EntityTable<Customer, 'id'>;
  customerPrices: EntityTable<CustomerPrice, 'id'>;
  creditMovements: EntityTable<CreditMovement, 'id'>;
  creditReminders: EntityTable<CreditReminder, 'id'>;
  commissionPayments: EntityTable<CommissionPayment, 'id'>;
  supplierPayments: EntityTable<SupplierPayment, 'id'>;
  dayClosures: EntityTable<DayClosure, 'id'>;
  cashPeriods: EntityTable<CashPeriod, 'id'>;
  bankEntries: EntityTable<BankEntry, 'id'>;
  obligations: EntityTable<Obligation, 'id'>;
  obligationPayments: EntityTable<ObligationPayment, 'id'>;
  deliveries: EntityTable<Delivery, 'id'>;
  deliverySettlements: EntityTable<DeliverySettlement, 'id'>;
  auditLog: EntityTable<AuditEntry, 'id'>;
  users: EntityTable<User, 'id'>;
  settings: EntityTable<Setting, 'key'>;
};

db.version(1).stores({
  suppliers: '++id, name',
  products: '++id, supplierId, name, active',
  purchases: '++id, date, supplierId',
  purchaseItems: '++id, purchaseId, productId',
  sales: '++id, date, mode',
  saleItems: '++id, saleId, productId',
  expenses: '++id, date, category',
  emptyReturns: '++id, date, productId',
  adjustments: '++id, date, productId',
  stockMovements: '++id, date, productId, type, ref',
  cashMovements: '++id, date, type, ref',
  settings: 'key',
});

db.version(2).stores({
  suppliers: '++id, name',
  products: '++id, supplierId, name, active',
  purchases: '++id, date, supplierId',
  purchaseItems: '++id, purchaseId, productId',
  sales: '++id, date, mode, paymentMode, customerId',
  saleItems: '++id, saleId, productId',
  expenses: '++id, date, category',
  emptyReturns: '++id, date, productId, customerId',
  adjustments: '++id, date, productId',
  stockMovements: '++id, date, productId, type, ref',
  cashMovements: '++id, date, type, ref',
  customers: '++id, name, active',
  creditMovements: '++id, date, customerId, type, saleId, ref',
  users: '++id, name, role, active',
  settings: 'key',
});

db.version(3).stores({
  suppliers: '++id, name',
  products: '++id, supplierId, name, active',
  purchases: '++id, date, supplierId, paymentMode',
  purchaseItems: '++id, purchaseId, productId',
  sales: '++id, date, mode, paymentMode, customerId, number',
  saleItems: '++id, saleId, productId',
  expenses: '++id, date, category',
  emptyReturns: '++id, date, productId, customerId',
  adjustments: '++id, date, productId',
  stockMovements: '++id, date, productId, type, ref',
  cashMovements: '++id, date, type, ref',
  customers: '++id, name, active',
  creditMovements: '++id, date, customerId, type, saleId, ref',
  supplierPayments: '++id, date, supplierId',
  dayClosures: '++id, &day',
  users: '++id, name, role, active',
  settings: 'key',
});

db.version(4).stores({
  suppliers: '++id, name',
  products: '++id, supplierId, name, active',
  purchases: '++id, date, supplierId, paymentMode',
  purchaseItems: '++id, purchaseId, productId',
  sales: '++id, date, mode, paymentMode, customerId, number, deliveryId',
  saleItems: '++id, saleId, productId',
  expenses: '++id, date, category',
  emptyReturns: '++id, date, productId, customerId',
  adjustments: '++id, date, productId',
  stockMovements: '++id, date, productId, type, ref',
  cashMovements: '++id, date, type, ref',
  customers: '++id, name, active',
  creditMovements: '++id, date, customerId, type, saleId, ref',
  supplierPayments: '++id, date, supplierId',
  dayClosures: '++id, &day',
  deliveries: '++id, date, status, customerId, driverId, number, saleId',
  deliverySettlements: '++id, date, driverId',
  users: '++id, name, role, active',
  settings: 'key',
});

db.version(5).stores({
  suppliers: '++id, name',
  products: '++id, supplierId, name, active',
  purchases: '++id, date, supplierId, paymentMode',
  purchaseItems: '++id, purchaseId, productId',
  sales: '++id, date, mode, paymentMode, customerId, number, deliveryId',
  saleItems: '++id, saleId, productId',
  expenses: '++id, date, category',
  emptyReturns: '++id, date, productId, customerId',
  adjustments: '++id, date, productId',
  stockMovements: '++id, date, productId, type, ref',
  cashMovements: '++id, date, type, ref',
  customers: '++id, name, active',
  creditMovements: '++id, date, customerId, type, saleId, ref',
  creditReminders: '++id, date, customerId, channel',
  supplierPayments: '++id, date, supplierId',
  dayClosures: '++id, &day',
  deliveries: '++id, date, status, customerId, driverId, number, saleId',
  deliverySettlements: '++id, date, driverId',
  users: '++id, name, role, active',
  settings: 'key',
});

db.version(6).stores({
  suppliers: '++id, name',
  products: '++id, supplierId, name, active',
  purchases: '++id, date, supplierId, paymentMode',
  purchaseItems: '++id, purchaseId, productId',
  sales: '++id, date, mode, paymentMode, customerId, number, deliveryId',
  saleItems: '++id, saleId, productId',
  expenses: '++id, date, category',
  emptyReturns: '++id, date, productId, customerId',
  adjustments: '++id, date, productId',
  stockMovements: '++id, date, productId, type, ref',
  cashMovements: '++id, date, type, ref',
  customers: '++id, name, active',
  creditMovements: '++id, date, customerId, type, saleId, ref',
  creditReminders: '++id, date, customerId, channel',
  commissionPayments: '++id, date, userId, period',
  supplierPayments: '++id, date, supplierId',
  dayClosures: '++id, &day',
  deliveries: '++id, date, status, customerId, driverId, number, saleId',
  deliverySettlements: '++id, date, driverId',
  users: '++id, name, role, active',
  settings: 'key',
});

db.version(7).stores({
  suppliers: '++id, name',
  products: '++id, supplierId, name, active',
  purchases: '++id, date, supplierId, paymentMode',
  purchaseItems: '++id, purchaseId, productId',
  sales: '++id, date, mode, paymentMode, customerId, number, deliveryId',
  saleItems: '++id, saleId, productId',
  expenses: '++id, date, category',
  emptyReturns: '++id, date, productId, customerId',
  adjustments: '++id, date, productId',
  stockMovements: '++id, date, productId, type, ref',
  cashMovements: '++id, date, type, ref',
  customers: '++id, name, active',
  customerPrices: '++id, customerId, productId, &[customerId+productId]',
  creditMovements: '++id, date, customerId, type, saleId, ref',
  creditReminders: '++id, date, customerId, channel',
  commissionPayments: '++id, date, userId, period',
  supplierPayments: '++id, date, supplierId',
  dayClosures: '++id, &day',
  deliveries: '++id, date, status, customerId, driverId, number, saleId',
  deliverySettlements: '++id, date, driverId',
  users: '++id, name, role, active',
  settings: 'key',
});

db.version(8).stores({
  suppliers: '++id, name',
  products: '++id, supplierId, name, active',
  purchases: '++id, date, supplierId, paymentMode',
  purchaseItems: '++id, purchaseId, productId',
  sales: '++id, date, mode, paymentMode, customerId, number, deliveryId',
  saleItems: '++id, saleId, productId',
  expenses: '++id, date, category',
  emptyReturns: '++id, date, productId, customerId',
  adjustments: '++id, date, productId',
  inventories: '++id, date, status, number',
  stockMovements: '++id, date, productId, type, ref',
  cashMovements: '++id, date, type, ref',
  customers: '++id, name, active',
  customerPrices: '++id, customerId, productId, &[customerId+productId]',
  creditMovements: '++id, date, customerId, type, saleId, ref',
  creditReminders: '++id, date, customerId, channel',
  commissionPayments: '++id, date, userId, period',
  supplierPayments: '++id, date, supplierId',
  dayClosures: '++id, &day',
  deliveries: '++id, date, status, customerId, driverId, number, saleId',
  deliverySettlements: '++id, date, driverId',
  users: '++id, name, role, active',
  settings: 'key',
});

db.version(9)
  .stores({
    suppliers: '++id, name',
    products: '++id, supplierId, name, active',
    purchases: '++id, date, supplierId, paymentMode',
    purchaseItems: '++id, purchaseId, productId',
    sales: '++id, date, mode, paymentMode, customerId, number, deliveryId',
    saleItems: '++id, saleId, productId',
    expenses: '++id, date, category',
    emptyReturns: '++id, date, productId, customerId',
    adjustments: '++id, date, productId',
    inventories: '++id, date, status, number',
    warehouses: '++id, name, active',
    transfers: '++id, date, fromWarehouseId, toWarehouseId, number',
    stockMovements: '++id, date, productId, type, ref, warehouseId',
    cashMovements: '++id, date, type, ref',
    customers: '++id, name, active',
    customerPrices: '++id, customerId, productId, &[customerId+productId]',
    creditMovements: '++id, date, customerId, type, saleId, ref',
    creditReminders: '++id, date, customerId, channel',
    commissionPayments: '++id, date, userId, period',
    supplierPayments: '++id, date, supplierId',
    dayClosures: '++id, &day',
    deliveries: '++id, date, status, customerId, driverId, number, saleId',
    deliverySettlements: '++id, date, driverId',
    users: '++id, name, role, active',
    settings: 'key',
  })
  .upgrade(async (tx) => {
    // Tout l'historique appartient au dépôt principal créé à la migration.
    const createdAt = new Date().toISOString();
    let principalName = DEFAULT_LABELS.warehouseDefault;
    try {
      const labelsRow = await tx.table('settings').get('labels');
      if (labelsRow?.value) {
        const parsed = JSON.parse(labelsRow.value as string) as Partial<StoreLabels>;
        if (parsed.warehouseDefault?.trim()) principalName = parsed.warehouseDefault.trim();
      }
    } catch {
      // Libellés illisibles : on garde le nom par défaut.
    }
    const existing = await tx.table('warehouses').orderBy('id').first();
    const principalId: number = existing
      ? (existing.id as number)
      : ((await tx.table('warehouses').add({
          name: principalName,
          isDefault: true,
          active: true,
          note: 'Créé automatiquement lors du passage au multi-dépôts.',
          createdAt,
        })) as number);
    await tx
      .table('stockMovements')
      .toCollection()
      .modify((movement: StockMovement) => {
        if (movement.warehouseId == null) movement.warehouseId = principalId;
      });
    await tx
      .table('adjustments')
      .toCollection()
      .modify((adjustment: StockAdjustment) => {
        if (adjustment.warehouseId == null) adjustment.warehouseId = principalId;
      });
    await tx
      .table('inventories')
      .toCollection()
      .modify((inventory: Inventory) => {
        if (inventory.warehouseId == null) inventory.warehouseId = principalId;
      });
    await tx
      .table('deliveries')
      .toCollection()
      .modify((delivery: Delivery) => {
        if (delivery.warehouseId == null) delivery.warehouseId = principalId;
      });
    const active = await tx.table('settings').get('activeWarehouseId');
    if (!active) {
      await tx.table('settings').put({
        key: 'activeWarehouseId',
        value: String(principalId),
      });
    }
  });

// v10 : annulations tracées (champs voided* optionnels), journal d'audit en ajout seul,
// auteur des ventes par identifiant. Aucune donnée n'est réécrite hormis createdById.
db.version(10)
  .stores({
    suppliers: '++id, name',
    products: '++id, supplierId, name, active',
    purchases: '++id, date, supplierId, paymentMode',
    purchaseItems: '++id, purchaseId, productId',
    sales: '++id, date, mode, paymentMode, customerId, number, deliveryId',
    saleItems: '++id, saleId, productId',
    expenses: '++id, date, category',
    emptyReturns: '++id, date, productId, customerId',
    adjustments: '++id, date, productId',
    inventories: '++id, date, status, number',
    warehouses: '++id, name, active',
    transfers: '++id, date, fromWarehouseId, toWarehouseId, number',
    stockMovements: '++id, date, productId, type, ref, warehouseId',
    cashMovements: '++id, date, type, ref',
    customers: '++id, name, active',
    customerPrices: '++id, customerId, productId, &[customerId+productId]',
    creditMovements: '++id, date, customerId, type, saleId, ref',
    creditReminders: '++id, date, customerId, channel',
    commissionPayments: '++id, date, userId, period',
    supplierPayments: '++id, date, supplierId',
    dayClosures: '++id, &day',
    deliveries: '++id, date, status, customerId, driverId, number, saleId',
    deliverySettlements: '++id, date, driverId',
    auditLog: '++id, at, action, entity',
    users: '++id, name, role, active',
    settings: 'key',
  })
  .upgrade(async (tx) => {
    // Rattache les ventes existantes à leur auteur par identifiant, quand le nom est sans ambiguïté.
    const users = (await tx.table('users').toArray()) as User[];
    const byName = new Map<string, number[]>();
    for (const user of users) {
      const key = (user.name ?? '').trim().toLowerCase();
      byName.set(key, [...(byName.get(key) ?? []), user.id!]);
    }
    await tx
      .table('sales')
      .toCollection()
      .modify((sale: Sale) => {
        if (sale.createdById != null) return;
        const ids = byName.get((sale.createdBy ?? '').trim().toLowerCase());
        if (ids && ids.length === 1) sale.createdById = ids[0];
      });
  });

// v11 : marques de bouteilles, indépendantes des fournisseurs. Le fournisseur se choisit
// à chaque approvisionnement ; `Product.supplierId` ne reste qu'un fournisseur habituel.
db.version(11)
  .stores({
    suppliers: '++id, name',
    brands: '++id, name, active',
    products: '++id, supplierId, brandId, name, active',
    purchases: '++id, date, supplierId, paymentMode',
    purchaseItems: '++id, purchaseId, productId',
    sales: '++id, date, mode, paymentMode, customerId, number, deliveryId',
    saleItems: '++id, saleId, productId',
    expenses: '++id, date, category',
    emptyReturns: '++id, date, productId, customerId',
    adjustments: '++id, date, productId',
    inventories: '++id, date, status, number',
    warehouses: '++id, name, active',
    transfers: '++id, date, fromWarehouseId, toWarehouseId, number',
    stockMovements: '++id, date, productId, type, ref, warehouseId',
    cashMovements: '++id, date, type, ref',
    customers: '++id, name, active',
    customerPrices: '++id, customerId, productId, &[customerId+productId]',
    creditMovements: '++id, date, customerId, type, saleId, ref',
    creditReminders: '++id, date, customerId, channel',
    commissionPayments: '++id, date, userId, period',
    supplierPayments: '++id, date, supplierId',
    dayClosures: '++id, &day',
    deliveries: '++id, date, status, customerId, driverId, number, saleId',
    deliverySettlements: '++id, date, driverId',
    auditLog: '++id, at, action, entity',
    users: '++id, name, role, active',
    settings: 'key',
  })
  .upgrade(async (tx) => {
    await ensureProductBrands(
      tx.table('brands') as never,
      tx.table('products') as never,
      tx.table('suppliers') as never,
    );
  });

// v12 : suivi des échanges de marque (store `brandSwaps`), aucune donnée réécrite.
db.version(12)
  .stores({
    suppliers: '++id, name',
    brands: '++id, name, active',
    brandSwaps: '++id, date, saleId, customerId',
    products: '++id, supplierId, brandId, name, active',
    purchases: '++id, date, supplierId, paymentMode',
    purchaseItems: '++id, purchaseId, productId',
    sales: '++id, date, mode, paymentMode, customerId, number, deliveryId',
    saleItems: '++id, saleId, productId',
    expenses: '++id, date, category',
    emptyReturns: '++id, date, productId, customerId',
    adjustments: '++id, date, productId',
    inventories: '++id, date, status, number',
    warehouses: '++id, name, active',
    transfers: '++id, date, fromWarehouseId, toWarehouseId, number',
    stockMovements: '++id, date, productId, type, ref, warehouseId',
    cashMovements: '++id, date, type, ref',
    customers: '++id, name, active',
    customerPrices: '++id, customerId, productId, &[customerId+productId]',
    creditMovements: '++id, date, customerId, type, saleId, ref',
    creditReminders: '++id, date, customerId, channel',
    commissionPayments: '++id, date, userId, period',
    supplierPayments: '++id, date, supplierId',
    dayClosures: '++id, &day',
    deliveries: '++id, date, status, customerId, driverId, number, saleId',
    deliverySettlements: '++id, date, driverId',
    auditLog: '++id, at, action, entity',
    users: '++id, name, role, active',
    settings: 'key',
  });

// v13 : périodes comptables de caisse (`cashPeriods`) et versements en banque (`bankEntries`).
// Aucune donnée existante n'est réécrite.
db.version(13).stores({
  suppliers: '++id, name',
  brands: '++id, name, active',
  brandSwaps: '++id, date, saleId, customerId',
  products: '++id, supplierId, brandId, name, active',
  purchases: '++id, date, supplierId, paymentMode',
  purchaseItems: '++id, purchaseId, productId',
  sales: '++id, date, mode, paymentMode, customerId, number, deliveryId',
  saleItems: '++id, saleId, productId',
  expenses: '++id, date, category',
  emptyReturns: '++id, date, productId, customerId',
  adjustments: '++id, date, productId',
  inventories: '++id, date, status, number',
  warehouses: '++id, name, active',
  transfers: '++id, date, fromWarehouseId, toWarehouseId, number',
  stockMovements: '++id, date, productId, type, ref, warehouseId',
  cashMovements: '++id, date, type, ref',
  customers: '++id, name, active',
  customerPrices: '++id, customerId, productId, &[customerId+productId]',
  creditMovements: '++id, date, customerId, type, saleId, ref',
  creditReminders: '++id, date, customerId, channel',
  commissionPayments: '++id, date, userId, period',
  supplierPayments: '++id, date, supplierId',
  dayClosures: '++id, &day',
  cashPeriods: '++id, &start, end',
  bankEntries: '++id, date, kind',
  deliveries: '++id, date, status, customerId, driverId, number, saleId',
  deliverySettlements: '++id, date, driverId',
  auditLog: '++id, at, action, entity',
  users: '++id, name, role, active',
  settings: 'key',
});

// v14 : dettes et créances hors clients/fournisseurs (`obligations`) et leurs règlements.
db.version(14).stores({
  suppliers: '++id, name',
  brands: '++id, name, active',
  brandSwaps: '++id, date, saleId, customerId',
  products: '++id, supplierId, brandId, name, active',
  purchases: '++id, date, supplierId, paymentMode',
  purchaseItems: '++id, purchaseId, productId',
  sales: '++id, date, mode, paymentMode, customerId, number, deliveryId',
  saleItems: '++id, saleId, productId',
  expenses: '++id, date, category',
  emptyReturns: '++id, date, productId, customerId',
  adjustments: '++id, date, productId',
  inventories: '++id, date, status, number',
  warehouses: '++id, name, active',
  transfers: '++id, date, fromWarehouseId, toWarehouseId, number',
  stockMovements: '++id, date, productId, type, ref, warehouseId',
  cashMovements: '++id, date, type, ref',
  customers: '++id, name, active',
  customerPrices: '++id, customerId, productId, &[customerId+productId]',
  creditMovements: '++id, date, customerId, type, saleId, ref',
  creditReminders: '++id, date, customerId, channel',
  commissionPayments: '++id, date, userId, period',
  supplierPayments: '++id, date, supplierId',
  dayClosures: '++id, &day',
  cashPeriods: '++id, &start, end',
  bankEntries: '++id, date, kind',
  obligations: '++id, kind, date, partyName',
  obligationPayments: '++id, obligationId, date',
  deliveries: '++id, date, status, customerId, driverId, number, saleId',
  deliverySettlements: '++id, date, driverId',
  auditLog: '++id, at, action, entity',
  users: '++id, name, role, active',
  settings: 'key',
});

/* -------------------------------------------------------------------------- */
/*              Soldes cumulés incrémentaux (H2, voir `aggregates.ts`)         */
/* -------------------------------------------------------------------------- */

const stockAggregate = new IncrementalAggregate<StockMovement, StockTotals>(
  () => db.stockMovements as never,
  () => new Map(),
  (acc, movement) => {
    if (movement.warehouseId == null) return;
    const products = acc.get(movement.warehouseId) ?? new Map<number, { full: number; empty: number }>();
    const current = products.get(movement.productId) ?? { full: 0, empty: 0 };
    current.full += movement.fullDelta;
    current.empty += movement.emptyDelta;
    products.set(movement.productId, current);
    acc.set(movement.warehouseId, products);
  },
  cloneStockTotals,
  (m) => `${m.id}|${m.date}|${m.productId}|${m.warehouseId}|${m.fullDelta}|${m.emptyDelta}`,
);

const walletAggregate = new IncrementalAggregate<CashMovement, WalletTotals>(
  () => db.cashMovements as never,
  () => new Map(),
  (acc, movement) => {
    const code = movement.method || CASH_METHOD;
    acc.set(code, (acc.get(code) ?? 0) + movement.amount);
  },
  (acc) => new Map(acc),
  (m) => `${m.id}|${m.date}|${m.method ?? ''}|${m.amount}`,
);

const creditAggregate = new IncrementalAggregate<CreditMovement, CreditTotals>(
  () => db.creditMovements as never,
  () => new Map(),
  (acc, movement) => {
    acc.set(movement.customerId, (acc.get(movement.customerId) ?? 0) + movement.amount);
  },
  (acc) => new Map(acc),
  (m) => `${m.id}|${m.date}|${m.customerId}|${m.amount}`,
);

/** À appeler après tout remplacement en bloc des données (import, effacement, démonstration). */
export function invalidateAggregates(): void {
  stockAggregate.invalidate();
  walletAggregate.invalidate();
  creditAggregate.invalidate();
}

// Règle sur laquelle repose le cache : les montants d'une ligne écrite ne changent jamais. Si du
// code les modifiait ou supprimait des lignes, le cache de cet onglet est jeté sur-le-champ
// (les autres onglets le détectent par le contrôle de nombre de lignes).
const AMOUNT_FIELDS = ['amount', 'method', 'fullDelta', 'emptyDelta', 'productId', 'warehouseId', 'customerId', 'date'];
const touchesAmounts = (mods: Record<string, unknown>) => AMOUNT_FIELDS.some((field) => field in mods);
db.stockMovements.hook('updating', (mods) => {
  if (touchesAmounts(mods as Record<string, unknown>)) stockAggregate.invalidate();
});
db.stockMovements.hook('deleting', () => {
  stockAggregate.invalidate();
});
db.cashMovements.hook('updating', (mods) => {
  if (touchesAmounts(mods as Record<string, unknown>)) walletAggregate.invalidate();
});
db.cashMovements.hook('deleting', () => {
  walletAggregate.invalidate();
});
db.creditMovements.hook('updating', (mods) => {
  if (touchesAmounts(mods as Record<string, unknown>)) creditAggregate.invalidate();
});
db.creditMovements.hook('deleting', () => {
  creditAggregate.invalidate();
});

/** Stock cumulé d'un dépôt : produit → pleines / vides (lecture seule). */
export async function stockTotalsFor(warehouseId: number): Promise<Map<number, { full: number; empty: number }>> {
  return (await stockAggregate.get()).get(warehouseId) ?? new Map();
}

/** Pleines en stock par produit, tous dépôts confondus (lecture seule). */
export async function stockFullByProduct(): Promise<Map<number, number>> {
  const totals = new Map<number, number>();
  for (const products of (await stockAggregate.get()).values()) {
    for (const [productId, value] of products) totals.set(productId, (totals.get(productId) ?? 0) + value.full);
  }
  return totals;
}

/** Solde cumulé de chaque mode de paiement (`cash` = espèces), annulations comprises (lecture seule). */
export async function walletTotals(): Promise<WalletTotals> {
  return walletAggregate.get();
}

/** Solde cumulé de chaque client (lecture seule). */
export async function creditTotals(): Promise<CreditTotals> {
  return creditAggregate.get();
}

/**
 * Rattache à une marque tout produit qui n'en a pas. Jusqu'à la v10, la « marque »
 * d'un produit était le nom de son fournisseur : une marque du même nom est créée
 * pour chaque fournisseur concerné. Idempotent ; sert à la migration et à l'import
 * d'une ancienne sauvegarde.
 */
export async function ensureProductBrands(
  brands: EntityTable<Brand, 'id'>,
  products: EntityTable<Product, 'id'>,
  suppliers: EntityTable<Supplier, 'id'>,
): Promise<void> {
  const orphans = await products.filter((product) => product.brandId == null).toArray();
  if (orphans.length === 0) return;
  const supplierNames = new Map((await suppliers.toArray()).map((s) => [s.id!, s.name]));
  const byName = new Map<string, number>();
  for (const brand of await brands.toArray()) byName.set(brand.name.trim().toLowerCase(), brand.id!);
  for (const product of orphans) {
    const name = (product.supplierId != null ? supplierNames.get(product.supplierId) : undefined)?.trim() || 'Sans marque';
    const key = name.toLowerCase();
    let brandId = byName.get(key);
    if (brandId == null) {
      brandId = (await brands.add({ name, active: true, createdAt: new Date().toISOString() })) as number;
      byName.set(key, brandId);
    }
    await products.update(product.id!, { brandId });
  }
}

/* -------------------------------------------------------------------------- */
/*                               Paramètres                                   */
/* -------------------------------------------------------------------------- */

export const DEFAULT_LABELS: StoreLabels = {
  sale: 'Vente',
  sales: 'Ventes',
  exchange: 'Échange',
  withBottle: 'Avec consigne',
  purchase: 'Approvisionnement',
  purchases: 'Approvisionnements',
  delivery: 'Livraison',
  deliveries: 'Livraisons',
  emptyReturn: 'Reprise de vide',
  emptyReturns: 'Reprises de vide',
  expense: 'Dépense',
  expenses: 'Dépenses',
  creditPayment: 'Règlement de crédit',
  creditPayments: 'Règlements de crédit',
  cashIn: 'Entrée de caisse',
  cashOut: 'Sortie de caisse',
  driverShortfall: 'Écart de caisse livreur',
  adjustment: 'Ajustement de stock',
  cash: 'Espèces',
  credit: 'Crédit',
  deposit: 'Consigne',
  purchasePrice: 'Prix d’achat',
  costPrice: 'Coût d’achat',
  reminder: 'Relance',
  reminders: 'Relances',
  commission: 'Commission',
  commissions: 'Commissions',
  salesTarget: 'Objectif de ventes',
  warehouse: 'Dépôt',
  warehouses: 'Dépôts',
  warehouseDefault: 'Dépôt principal',
  inventory: 'Inventaire',
  inventories: 'Inventaires',
  transfer: 'Transfert',
  transfers: 'Transferts',
  product: 'Produit',
  products: 'Produits',
  supplier: 'Fournisseur',
  suppliers: 'Fournisseurs',
  customer: 'Client',
  customers: 'Clients',
  walkInCustomer: 'Client de passage',
  bottle: 'Bouteille',
  bottles: 'Bouteilles',
  fullBottle: 'Bouteille pleine',
  fullBottles: 'Bouteilles pleines',
  emptyBottle: 'Bouteille vide',
  emptyBottles: 'Bouteilles vides',
  outOfStock: 'Rupture',
  reserved: 'Réservé',
  deliveryFee: 'Frais de livraison',
  unassigned: 'Non affecté',
  brand: 'Marque',
  brands: 'Marques',
  simpleSell: 'Vendre',
  simpleReceive: 'J’ai reçu du gaz',
  simpleCollect: 'On m’a payé',
  simpleClose: 'Fermer la journée',
  owedToMe: 'On me doit',
  moneyAvailable: 'Argent disponible',
  moneyOut: 'Argent sorti',
  salesGain: 'Gain sur les ventes',
  realGain: 'Ce que j’ai vraiment gagné',
};

export const DEFAULT_SETTINGS: StoreSettings = {
  storeName: 'Mon dépôt de gaz',
  ownerName: '',
  phone: '',
  address: '',
  phonePrefix: DEFAULT_PHONE_PREFIX,
  labels: DEFAULT_LABELS,
  expenseCategories: DEFAULT_EXPENSE_CATEGORIES,
  adjustmentReasons: DEFAULT_ADJUSTMENT_REASONS,
  paymentMethods: DEFAULT_PAYMENT_METHODS,
  idleLockMinutes: 10,
  accessoriesEnabled: false,
  showLegalIds: false,
  nif: '',
  rccm: '',
  officialPriceAlert: false,
  backupReminderDays: 7,
  lastBackupAt: '',
  dailySummaryEnabled: false,
  logoStyle: 'plein',
  cashPeriodMode: 'month',
  cashPeriodDays: 7,
  bankAccountName: '',
  simpleMode: false,
  voiceEnabled: false,
  cashDenominations: '10000,5000,2000,1000,500,200,100,50,25,10,5',
  newCustomerCreditLimit: 0,
};

function readStringList(value: string | undefined, fallback: string[]): string[] {
  if (!value) return fallback;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return fallback;
    const cleaned = parsed
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean);
    return cleaned.length > 0 ? cleaned : fallback;
  } catch {
    return fallback;
  }
}

export async function getSettings(): Promise<StoreSettings> {
  const rows = await db.settings.toArray();
  const map = new Map(rows.map((r) => [r.key, r.value]));
  let labels: StoreLabels = DEFAULT_LABELS;
  if (map.get('labels')) {
    try {
      labels = { ...DEFAULT_LABELS, ...(JSON.parse(map.get('labels')!) as Partial<StoreLabels>) };
    } catch {
      labels = DEFAULT_LABELS;
    }
  }
  return {
    storeName: map.get('storeName') || DEFAULT_SETTINGS.storeName,
    ownerName: map.get('ownerName') || '',
    phone: map.get('phone') || '',
    address: map.get('address') || '',
    phonePrefix: (map.get('phonePrefix') || DEFAULT_PHONE_PREFIX).replace(/[^\d]/g, '') || DEFAULT_PHONE_PREFIX,
    labels,
    expenseCategories: readStringList(map.get('expenseCategories'), DEFAULT_EXPENSE_CATEGORIES),
    adjustmentReasons: readStringList(map.get('adjustmentReasons'), DEFAULT_ADJUSTMENT_REASONS),
    paymentMethods: readPaymentMethods(map.get('paymentMethods')),
    idleLockMinutes: readIdleMinutes(map.get('idleLockMinutes')),
    accessoriesEnabled: map.get('accessoriesEnabled') === 'true',
    showLegalIds: map.get('showLegalIds') === 'true',
    nif: map.get('nif') || '',
    rccm: map.get('rccm') || '',
    officialPriceAlert: map.get('officialPriceAlert') === 'true',
    backupReminderDays: readBackupDays(map.get('backupReminderDays')),
    lastBackupAt: map.get('lastBackupAt') || '',
    dailySummaryEnabled: map.get('dailySummaryEnabled') === 'true',
    logoStyle: LOGO_STYLES.find((style) => style === map.get('logoStyle')) ?? DEFAULT_SETTINGS.logoStyle,
    cashPeriodMode:
      CASH_PERIOD_MODES.find((mode) => mode.key === map.get('cashPeriodMode'))?.key ??
      DEFAULT_SETTINGS.cashPeriodMode,
    cashPeriodDays: (() => {
      const days = Number.parseInt(map.get('cashPeriodDays') ?? '', 10);
      return Number.isFinite(days) && days >= 1 ? Math.min(366, days) : DEFAULT_SETTINGS.cashPeriodDays;
    })(),
    bankAccountName: map.get('bankAccountName') || '',
    simpleMode: map.get('simpleMode') === 'true',
    voiceEnabled: map.get('voiceEnabled') === 'true',
    cashDenominations: map.get('cashDenominations') || DEFAULT_SETTINGS.cashDenominations,
    newCustomerCreditLimit: Math.max(0, Number.parseInt(map.get('newCustomerCreditLimit') ?? '', 10) || 0),
  };
}

function readBackupDays(value: string | undefined): number {
  if (value === undefined) return DEFAULT_SETTINGS.backupReminderDays;
  const days = Number.parseInt(value, 10);
  return Number.isFinite(days) && days >= 0 ? Math.min(365, days) : DEFAULT_SETTINGS.backupReminderDays;
}

/** Lit la liste des modes ; les modes fournis manquants sont ajoutés, les espèces restent actives. */
export function readPaymentMethods(value: string | undefined): PaymentMethod[] {
  let stored: PaymentMethod[] = [];
  if (value) {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (Array.isArray(parsed)) {
        stored = parsed.filter(
          (item): item is PaymentMethod =>
            Boolean(item) &&
            typeof item === 'object' &&
            typeof (item as PaymentMethod).code === 'string' &&
            typeof (item as PaymentMethod).label === 'string' &&
            (item as PaymentMethod).code.trim() !== '',
        );
      }
    } catch {
      stored = [];
    }
  }
  const byCode = new Map(stored.map((method) => [method.code, method]));
  const merged: PaymentMethod[] = DEFAULT_PAYMENT_METHODS.map((base) => ({
    ...base,
    ...(byCode.get(base.code) ?? {}),
    code: base.code,
  }));
  for (const method of stored) {
    if (!DEFAULT_PAYMENT_METHODS.some((base) => base.code === method.code)) merged.push(method);
  }
  return merged.map((method) =>
    method.code === CASH_METHOD
      ? { ...method, enabled: true, label: method.label.trim() || 'Espèces', requireRef: false }
      : { ...method, enabled: Boolean(method.enabled), label: method.label.trim() || method.code },
  );
}

/** Mode d'encaissement valide pour une écriture (activé, référence fournie si exigée). */
export async function resolvePaymentMethod(
  code: string | undefined,
  reference: string | undefined,
): Promise<{ code: string; label: string; reference?: string }> {
  const methods = readPaymentMethods((await db.settings.get('paymentMethods'))?.value);
  const wanted = code && code !== '' ? code : CASH_METHOD;
  const method = methods.find((row) => row.code === wanted);
  if (!method || !method.enabled) throw new Error('Ce mode de paiement n’est pas activé.');
  const ref = reference?.trim() || undefined;
  if (method.code !== CASH_METHOD && method.requireRef && !ref) {
    throw new Error(`Indiquez la référence de la transaction ${method.label}.`);
  }
  return { code: method.code, label: method.label, reference: method.code === CASH_METHOD ? undefined : ref };
}

/**
 * Une sortie d'argent ne peut pas dépasser ce que contient le portefeuille : la liquidité n'est
 * jamais négative. Pour acheter sans disposer de l'argent, on passe à crédit (dette) ou on enregistre
 * d'abord un apport. À appeler dans la transaction qui écrit la sortie.
 */
export async function assertWalletCovers(method: string | undefined, amount: number, date?: string): Promise<void> {
  const code = method || CASH_METHOD;
  const total = (await walletTotals()).get(code) ?? 0;
  let balance = total;
  if (date) {
    // M2 : une sortie antidatée diminue aussi le solde de tous les jours suivants. Elle n'est
    // acceptée que si le solde de fin de chaque journée, depuis la sienne, reste couvert. On raisonne
    // par journée (l'ordre des écritures d'un même jour n'a pas de sens : certaines sont datées à
    // midi, d'autres à l'heure de saisie).
    const from = new Date(date);
    const nextDay = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1).toISOString();
    const later = (await db.cashMovements.where('date').aboveOrEqual(nextDay).toArray()).filter(
      (movement) => (movement.method || CASH_METHOD) === code,
    );
    if (later.length > 0) {
      const byDay = new Map<string, number>();
      for (const movement of later) {
        const key = dayKey(movement.date);
        byDay.set(key, (byDay.get(key) ?? 0) + movement.amount);
      }
      let running = total - later.reduce((sum, movement) => sum + movement.amount, 0);
      balance = running;
      for (const key of [...byDay.keys()].sort()) {
        running += byDay.get(key) ?? 0;
        balance = Math.min(balance, running);
      }
    }
  }
  if (amount > balance + 0.5) {
    const label = readPaymentMethods((await db.settings.get('paymentMethods'))?.value).find((m) => m.code === code)?.label ?? code;
    const backdated = balance < total - 0.5;
    throw new Error(
      `Solde insuffisant sur « ${label} » : ${Math.max(0, Math.round(balance)).toLocaleString('fr-FR')} FCFA disponibles${backdated ? ' à cette date (le solde des jours suivants serait négatif)' : ''} pour ${Math.round(amount).toLocaleString('fr-FR')} FCFA. ` +
        'Enregistrez d’abord un apport ou un transfert (Comptabilité → Trésorerie), ou passez à crédit.',
    );
  }
}

/** Code du mode « espèces » (exposé pour la trésorerie). */
export const CASH_METHOD_CODE = CASH_METHOD;

export const isCashMovement = (movement: { method?: string }): boolean =>
  !movement.method || movement.method === CASH_METHOD;

/** Soldes par mode : espèces (caisse) et modes numériques, annulations comprises. */
export async function loadMethodBalances(): Promise<MethodTotal[]> {
  const [sums, settings] = await Promise.all([walletTotals(), db.settings.get('paymentMethods')]);
  const methods = readPaymentMethods(settings?.value);
  const rows: MethodTotal[] = methods
    .filter((method) => method.enabled || (sums.get(method.code) ?? 0) !== 0)
    .map((method) => ({ code: method.code, label: method.label, amount: sums.get(method.code) ?? 0 }));
  for (const [code, amount] of sums) {
    if (!rows.some((row) => row.code === code)) rows.push({ code, label: code, amount });
  }
  return rows;
}

function readIdleMinutes(value: string | undefined): number {
  if (value === undefined) return DEFAULT_SETTINGS.idleLockMinutes;
  const minutes = Number.parseInt(value, 10);
  if (!Number.isFinite(minutes) || minutes < 0) return DEFAULT_SETTINGS.idleLockMinutes;
  return Math.min(minutes, 240);
}

export async function saveSettings(values: Partial<StoreSettings>): Promise<void> {
  const entries = Object.entries(values).filter(([, v]) => v !== undefined);
  // La date de dernière sauvegarde est notée pour tout le monde ; le reste est un réglage du magasin.
  if (entries.some(([key]) => key !== 'lastBackupAt')) assertRoleCan(undefined, 'settings.store');
  await db.settings.bulkPut(
    entries.map(([key, value]) => ({
      key,
      value: typeof value === 'object' ? JSON.stringify(value) : String(value),
    })),
  );
}

/* -------------------------------------------------------------------------- */
/*                     Numérotation & verrouillage des jours                  */
/* -------------------------------------------------------------------------- */

const DOC_PREFIX = {
  sale: 'VTE',
  purchase: 'ACH',
  delivery: 'LIV',
  inventory: 'INV',
  transfer: 'TRF',
} as const;

/**
 * Génère le prochain numéro de document lisible (ex. VTE-2026-000001). Jusqu'à la v14 les numéros avaient 4 chiffres : les anciens documents gardent le leur.
 * Doit être appelé dans une transaction incluant la table `settings`.
 */
async function nextDocNumber(
  kind: 'sale' | 'purchase' | 'delivery' | 'inventory' | 'transfer',
  dateIso: string,
): Promise<string> {
  const year = new Date(dateIso).getFullYear();
  const key = `seq:${kind}:${year}`;
  const row = await db.settings.get(key);
  const next = (Number.parseInt(row?.value ?? '0', 10) || 0) + 1;
  await db.settings.put({ key, value: String(next) });
  return `${DOC_PREFIX[kind]}-${year}-${String(next).padStart(6, '0')}`;
}

/** Période comptable de caisse clôturée qui contient ce jour, s'il y en a une. */
export async function findClosedPeriod(day: string): Promise<CashPeriod | undefined> {
  const candidate = await db.cashPeriods.where('start').belowOrEqual(day).reverse().first();
  return candidate && candidate.end >= day ? candidate : undefined;
}

export async function isDayClosed(date: string | Date): Promise<boolean> {
  const day = dayKey(date);
  if ((await db.dayClosures.where('day').equals(day).count()) > 0) return true;
  return Boolean(await findClosedPeriod(day));
}

/**
 * S1 / S13 : garde de rôle dans la couche données. Le rôle de l'appelant est transmis par
 * l'interface ; s'il est fourni et n'a pas la permission, l'opération est refusée même si un
 * écran l'a affichée par erreur. Sans rôle (import, démo, tests), aucun contrôle n'est fait.
 */
export function assertRoleCan(role: UserRole | undefined, permission: Permission): void {
  // Sécurité : sans rôle transmis, on retombe sur celui de la session ouverte (voir `lib/actor.ts`).
  const effective = role ?? getActorRole();
  if (effective === undefined ? isActorRequired() : !actorCan(effective, permission)) {
    throw new Error('Vous n’avez pas le droit d’effectuer cette opération.');
  }
}

/** Au moins un des droits suivants (action ouverte par deux écrans différents). */
export function canAny(...permissions: Permission[]): boolean {
  const role = getActorRole();
  if (role === undefined) return !isActorRequired();
  return permissions.some((permission) => actorCan(role, permission));
}

export function assertAnyCan(...permissions: Permission[]): void {
  if (!canAny(...permissions)) throw new Error('Vous n’avez pas le droit d’effectuer cette opération.');
}

/**
 * Sans droit sur le catalogue ni sur les clients, un prix saisi ne peut pas descendre sous le tarif
 * applicable (détail, gros ou prix négocié du client).
 */
function assertPriceAllowed(
  product: Product,
  price: number,
  options: { priceLevel?: 'retail' | 'wholesale'; customPrice?: number; qty: number },
): void {
  if (canAny('catalog.manage', 'customer.manage')) return;
  const floor = Math.min(priceFor(product, options).unitPrice, priceFor(product, { qty: options.qty }).unitPrice);
  if (price < floor) {
    throw new Error(
      `Prix refusé pour ${product.name} : il est inférieur au tarif en vigueur. Retirez l’article puis ajoutez-le de nouveau.`,
    );
  }
}

/** Refuse toute écriture sur une journée déjà clôturée. */
export async function assertDayOpen(date: string | Date): Promise<void> {
  const day = dayKey(date);
  const closure = await db.dayClosures.where('day').equals(day).first();
  if (closure) {
    const label = new Date(`${day}T12:00:00`).toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    throw new Error(
      `La journée du ${label} est clôturée. Rouvrez-la dans la comptabilité avant toute modification.`,
    );
  }
  const period = await findClosedPeriod(day);
  if (period) {
    throw new Error(
      `Cette date appartient à la période comptable du ${period.start} au ${period.end}, déjà clôturée. Rouvrez la période dans la comptabilité (onglet Trésorerie) avant toute modification.`,
    );
  }
}

export async function getDayClosure(day: string): Promise<DayClosure | undefined> {
  return db.dayClosures.where('day').equals(day).first();
}

export async function loadDayClosures(): Promise<DayClosure[]> {
  const rows = await db.dayClosures.toArray();
  return rows.sort((a, b) => b.day.localeCompare(a.day));
}

/** Encaissements nets (annulations comprises) de la journée pour chaque mode non espèces. */
export async function dayMethodTotals(
  movements: { date: string; method?: string; amount: number; type: string; voidedAt?: string }[],
  day: string,
): Promise<MethodTotal[]> {
  const methods = readPaymentMethods((await db.settings.get('paymentMethods'))?.value);
  const sums = new Map<string, number>();
  for (const movement of movements) {
    if (dayKey(movement.date) !== day || isCashMovement(movement)) continue;
    const code = movement.method as string;
    sums.set(code, (sums.get(code) ?? 0) + movement.amount);
  }
  return [...sums.entries()]
    .filter(([, amount]) => amount !== 0)
    .map(([code, amount]) => ({
      code,
      label: methods.find((method) => method.code === code)?.label ?? code,
      amount,
    }));
}

function sumCashUpTo(movements: { date: string; amount: number; method?: string }[], day: string): number {
  return movements
    .filter((movement) => dayKey(movement.date) <= day && isCashMovement(movement))
    .reduce((sum, movement) => sum + movement.amount, 0);
}

/** Espèces qui doivent se trouver dans la caisse à la fin de la journée donnée. */
export async function expectedCashFor(day: string): Promise<number> {
  return sumCashUpTo(await db.cashMovements.toArray(), day);
}

export async function closeDay(input: {
  day: string;
  countedCash: number;
  note?: string;
  createdBy?: string;
}): Promise<number> {
  assertRoleCan(undefined, 'cash.manage');
  const existing = await db.dayClosures.where('day').equals(input.day).first();
  if (existing) throw new Error('Cette journée est déjà clôturée.');
  if (!Number.isFinite(input.countedCash) || input.countedCash < 0) {
    throw new Error('Le montant compté ne peut pas être négatif.');
  }

  const movements = await db.cashMovements.toArray();
  // La caisse comptée ne contient que les espèces ; les autres modes sont totalisés à part.
  const expectedCash = sumCashUpTo(movements, input.day);
  // Les écritures annulées et leurs contre-passations (type « void ») se compensent dans la caisse
  // attendue, mais ne doivent pas gonfler les totaux par catégorie de la journée.
  const today = movements.filter(
    (movement) =>
      dayKey(movement.date) === input.day && !movement.voidedAt && movement.type !== 'void',
  );
  const sumType = (type: CashMovementType) =>
    today.filter((movement) => movement.type === type).reduce((sum, m) => sum + Math.abs(m.amount), 0);

  const id = (await db.dayClosures.add({
    day: input.day,
    closedAt: new Date().toISOString(),
    closedBy: input.createdBy,
    expectedCash,
    countedCash: input.countedCash,
    difference: input.countedCash - expectedCash,
    salesTotal: sumType('sale'),
    expensesTotal: sumType('expense'),
    paymentsTotal: sumType('credit_payment'),
    purchasesCashTotal: sumType('purchase'),
    cashInTotal: sumType('cash_in'),
    cashOutTotal: sumType('cash_out'),
    depositRefundTotal: sumType('empty_return'),
    deliveryPrepaymentsTotal: today
      .filter((movement) => movement.type === 'delivery_prepayment')
      .reduce((sum, movement) => sum + movement.amount, 0),
    methodTotals: await dayMethodTotals(movements, input.day),
    note: input.note?.trim() || undefined,
  }))!;
  return id;
}

/* -------------------------------------------------------------------------- */
/*                             Comptes fournisseurs                           */
/* -------------------------------------------------------------------------- */

export async function loadSupplierBalances(): Promise<SupplierBalance[]> {
  const [suppliers, purchases, payments] = await Promise.all([
    db.suppliers.toArray(),
    db.purchases.toArray(),
    db.supplierPayments.toArray(),
  ]);
  const credit = new Map<number, number>();
  const paid = new Map<number, number>();
  for (const purchase of purchases) {
    if (purchase.voidedAt || purchase.paymentMode !== 'credit') continue;
    credit.set(purchase.supplierId, (credit.get(purchase.supplierId) ?? 0) + purchase.total);
  }
  for (const payment of payments) {
    if (payment.voidedAt) continue;
    paid.set(payment.supplierId, (paid.get(payment.supplierId) ?? 0) + payment.amount);
  }
  return suppliers
    .map((supplier) => {
      const creditPurchases = credit.get(supplier.id!) ?? 0;
      const paidTotal = paid.get(supplier.id!) ?? 0;
      return {
        supplierId: supplier.id!,
        supplierName: supplier.name,
        creditPurchases,
        paid: paidTotal,
        balance: creditPurchases - paidTotal,
      };
    })
    .sort((a, b) => b.balance - a.balance || a.supplierName.localeCompare(b.supplierName));
}

export async function recordSupplierPayment(input: {
  supplierId: number;
  amount: number;
  /** Mode de paiement (espèces par défaut, ou mobile money activé) */
  method?: string;
  reference?: string;
  note?: string;
  date?: string;
  createdBy?: string;
}): Promise<number> {
  assertAnyCan('purchase.manage', 'cash.manage');
  if (input.amount <= 0) throw new Error('Indiquez un montant supérieur à zéro.');
  const supplier = await db.suppliers.get(input.supplierId);
  if (!supplier) throw new Error('Choisissez un fournisseur.');
  const date = input.date ?? new Date().toISOString();
  await assertDayOpen(date);
  const createdAt = new Date().toISOString();
  const amount = Math.round(input.amount);
  if (amount <= 0) throw new Error('Indiquez un montant supérieur à zéro.');
  const payMethod = await resolvePaymentMethod(input.method, input.reference);
  return db.transaction(
    'rw',
    [db.supplierPayments, db.cashMovements, db.products, db.purchases, db.suppliers, db.settings],
    async () => {
      const due = (await loadSupplierBalances()).find((row) => row.supplierId === input.supplierId);
      if (amount > (due?.balance ?? 0) + 0.5) {
        throw new Error(
          `Ce règlement dépasse ce que vous devez à ${supplier.name} (${Math.max(0, Math.round(due?.balance ?? 0)).toLocaleString('fr-FR')} FCFA).`,
        );
      }
      await assertWalletCovers(payMethod.code, amount, date);
      const id = (await db.supplierPayments.add({
        date,
        supplierId: input.supplierId,
        amount,
        note: input.note?.trim() || undefined,
        createdBy: input.createdBy,
        createdAt,
      }))!;
      await db.cashMovements.add({
        date,
        type: 'supplier_payment',
        amount: -amount,
        label: `Règlement fournisseur — ${supplier.name}`,
        ref: `supplierpay:${id}`,
        method: payMethod.code !== CASH_METHOD ? payMethod.code : undefined,
        reference: payMethod.reference,
        createdBy: input.createdBy,
        createdAt,
      });
      return id;
    },
  );
}

/* -------------------------------------------------------------------------- */
/*                                  Dépôts                                    */
/* -------------------------------------------------------------------------- */

export const ACTIVE_WAREHOUSE_KEY = 'activeWarehouseId';

/** Garantit l'existence d'un dépôt principal et renvoie son identifiant. */
export async function ensureDefaultWarehouse(): Promise<number> {
  const first = await db.warehouses.orderBy('id').first();
  if (first) return first.id!;
  const createdAt = new Date().toISOString();
  const settings = await getSettings();
  const id = (await db.warehouses.add({
    name: settings.labels.warehouseDefault || DEFAULT_LABELS.warehouseDefault,
    isDefault: true,
    active: true,
    createdAt,
  }))!;
  await db.settings.put({ key: ACTIVE_WAREHOUSE_KEY, value: String(id) });
  return id;
}

export async function loadWarehouses(): Promise<Warehouse[]> {
  const rows = await db.warehouses.toArray();
  return rows.sort(
    (a, b) => Number(Boolean(b.isDefault)) - Number(Boolean(a.isDefault)) || a.name.localeCompare(b.name),
  );
}

/**
 * Dépôt courant : celui choisi dans le sélecteur, sinon le principal. Les
 * opérations de stock, ventes, achats et inventaires s'y rattachent.
 */
export async function resolveActiveWarehouseId(): Promise<number> {
  const row = await db.settings.get(ACTIVE_WAREHOUSE_KEY);
  const wanted = row ? Number.parseInt(row.value, 10) : Number.NaN;
  if (Number.isFinite(wanted)) {
    const warehouse = await db.warehouses.get(wanted);
    if (warehouse) return wanted;
  }
  return ensureDefaultWarehouse();
}

export async function setActiveWarehouse(id: number): Promise<void> {
  assertRoleCan(undefined, 'stock.view');
  const warehouse = await db.warehouses.get(id);
  if (!warehouse) throw new Error('Dépôt introuvable.');
  if (!warehouse.active) throw new Error('Ce dépôt est désactivé.');
  await db.settings.put({ key: ACTIVE_WAREHOUSE_KEY, value: String(id) });
}

export interface SaveWarehouseInput {
  id?: number;
  name: string;
  address?: string;
  phone?: string;
  active?: boolean;
  note?: string;
}

export async function saveWarehouse(input: SaveWarehouseInput): Promise<number> {
  assertRoleCan(undefined, 'stock.adjust');
  const name = input.name.trim();
  if (!name) throw new Error('Indiquez le nom du dépôt.');
  const duplicate = (await db.warehouses.toArray()).find(
    (warehouse) =>
      warehouse.name.trim().toLowerCase() === name.toLowerCase() && warehouse.id !== input.id,
  );
  if (duplicate) throw new Error('Un dépôt porte déjà ce nom.');
  if (input.id) {
    const current = await db.warehouses.get(input.id);
    if (!current) throw new Error('Dépôt introuvable.');
    if (current.isDefault && input.active === false) {
      throw new Error('Le dépôt principal ne peut pas être désactivé.');
    }
    await db.warehouses.update(input.id, {
      name,
      address: input.address?.trim() || undefined,
      phone: input.phone?.trim() || undefined,
      note: input.note?.trim() || undefined,
      active: current.isDefault ? true : (input.active ?? current.active),
    });
    return input.id;
  }
  return (await db.warehouses.add({
    name,
    address: input.address?.trim() || undefined,
    phone: input.phone?.trim() || undefined,
    note: input.note?.trim() || undefined,
    active: input.active ?? true,
    createdAt: new Date().toISOString(),
  }))!;
}

/** Refuse la suppression d'un dépôt qui porte encore du stock ou un historique. */
export async function deleteWarehouse(id: number): Promise<void> {
  assertRoleCan(undefined, 'stock.adjust');
  const warehouse = await db.warehouses.get(id);
  if (!warehouse) return;
  if (warehouse.isDefault) throw new Error('Le dépôt principal ne peut pas être supprimé.');
  const movements = await db.stockMovements.where('warehouseId').equals(id).count();
  if (movements > 0) {
    throw new Error(
      'Ce dépôt a un historique de stock : désactivez-le plutôt que de le supprimer.',
    );
  }
  await db.transaction('rw', [db.warehouses, db.transfers, db.inventories, db.settings], async () => {
    await db.transfers.where('fromWarehouseId').equals(id).delete();
    await db.transfers.where('toWarehouseId').equals(id).delete();
    // `warehouseId` n'est pas indexé sur les inventaires : filtrage en mémoire.
    await db.inventories.filter((row) => row.warehouseId === id).delete();
    await db.warehouses.delete(id);
    const active = await db.settings.get(ACTIVE_WAREHOUSE_KEY);
    if (active?.value === String(id)) {
      await db.settings.delete(ACTIVE_WAREHOUSE_KEY);
    }
  });
}

/* -------------------------------------------------------------------------- */
/*                                  Stock                                     */
/* -------------------------------------------------------------------------- */

export async function loadStock(warehouseId?: number): Promise<StockRow[]> {
  const targetId = warehouseId ?? (await resolveActiveWarehouseId());
  const [products, suppliers, brands, totals, pending] = await Promise.all([
    db.products.toArray(),
    db.suppliers.toArray(),
    db.brands.toArray(),
    stockTotalsFor(targetId),
    db.deliveries.where('status').equals('pending').toArray(),
  ]);
  const reserved = new Map<number, number>();
  for (const delivery of pending) {
    if ((delivery.warehouseId ?? targetId) !== targetId) continue;
    for (const item of delivery.items) {
      reserved.set(item.productId, (reserved.get(item.productId) ?? 0) + item.qty);
    }
  }
  const supplierNames = new Map(suppliers.map((s) => [s.id!, s.name]));
  const brandById = new Map(brands.map((b) => [b.id!, b]));
  return products
    .map((p) => ({
      ...p,
      brandName: (p.brandId != null ? brandById.get(p.brandId)?.name : undefined) ?? '—',
      brandColor: p.brandId != null ? brandById.get(p.brandId)?.color : undefined,
      brandPhoto: p.brandId != null ? brandById.get(p.brandId)?.photo : undefined,
      supplierName: (p.supplierId != null ? supplierNames.get(p.supplierId) : undefined) ?? '—',
      full: totals.get(p.id!)?.full ?? 0,
      empty: totals.get(p.id!)?.empty ?? 0,
      reserved: reserved.get(p.id!) ?? 0,
    }))
    .sort((a, b) => a.brandName.localeCompare(b.brandName) || a.name.localeCompare(b.name));
}

export async function getProductStock(
  productId: number,
  warehouseId?: number,
): Promise<{ full: number; empty: number }> {
  const targetId = warehouseId ?? (await resolveActiveWarehouseId());
  const current = (await stockTotalsFor(targetId)).get(productId);
  return { full: current?.full ?? 0, empty: current?.empty ?? 0 };
}

/** Solde de la caisse en espèces (les encaissements numériques sont suivis à part). */
export async function loadCashBalance(): Promise<number> {
  return (await walletTotals()).get(CASH_METHOD) ?? 0;
}

/* -------------------------------------------------------------------------- */
/*                            Tarifs par client                               */
/* -------------------------------------------------------------------------- */

/** Origine du prix appliqué : prix négocié, tarif de gros ou tarif détail. */

/**
 * Prix unitaire applicable à un produit selon le client, la quantité et un
 * éventuel prix négocié. Ordre : prix négocié → tarif de gros → tarif détail.
 */
export function priceFor(
  product: Pick<Product, 'salePrice' | 'wholesalePrice' | 'wholesaleMinQty'>,
  options: { priceLevel?: 'retail' | 'wholesale'; customPrice?: number; qty?: number } = {},
): { unitPrice: number; tier: PriceTier } {
  const custom = options.customPrice;
  if (custom !== undefined && Number.isFinite(custom) && custom > 0) {
    return { unitPrice: Math.round(custom), tier: 'custom' };
  }
  const wholesale = product.wholesalePrice ?? 0;
  if (wholesale > 0) {
    const minQty = product.wholesaleMinQty ?? 0;
    const byLevel = options.priceLevel === 'wholesale';
    const byQty = minQty > 0 && (options.qty ?? 0) >= minQty;
    if (byLevel || byQty) return { unitPrice: wholesale, tier: 'wholesale' };
  }
  return { unitPrice: product.salePrice, tier: 'retail' };
}

/** Prix négociés d'un client, indexés par produit. */
export async function loadCustomerPriceMap(customerId?: number): Promise<Map<number, number>> {
  if (!customerId) return new Map();
  const rows = await db.customerPrices.where('customerId').equals(customerId).toArray();
  return new Map(rows.map((row) => [row.productId, row.price]));
}

export async function loadCustomerPrices(customerId: number): Promise<CustomerPrice[]> {
  return db.customerPrices.where('customerId').equals(customerId).toArray();
}

/** Enregistre (ou efface, si price <= 0) le prix négocié d'un client pour un produit. */
export async function setCustomerPrice(input: {
  customerId: number;
  productId: number;
  price: number;
  updatedBy?: string;
}): Promise<void> {
  assertRoleCan(undefined, 'customer.manage');
  const price = Math.max(0, Math.round(input.price));
  await db.transaction('rw', [db.customerPrices, db.customers, db.products, db.auditLog], async () => {
    const existing = await db.customerPrices
      .where('[customerId+productId]')
      .equals([input.customerId, input.productId])
      .first();
    if ((existing?.price ?? 0) === Math.max(0, price)) return;
    if (price <= 0) await db.customerPrices.delete(existing!.id!);
    else {
      const values = { price, updatedBy: input.updatedBy, updatedAt: new Date().toISOString() };
      if (existing) await db.customerPrices.update(existing.id!, values);
      else {
        await db.customerPrices.add({ customerId: input.customerId, productId: input.productId, ...values });
      }
    }
    await traceCustomerPrice(input.customerId, input.productId, existing?.price, price);
  });
}

export async function deleteCustomerPrice(id: number): Promise<void> {
  assertRoleCan(undefined, 'customer.manage');
  await db.transaction('rw', [db.customerPrices, db.customers, db.products, db.auditLog], async () => {
    const row = await db.customerPrices.get(id);
    if (!row) return;
    await db.customerPrices.delete(id);
    await traceCustomerPrice(row.customerId, row.productId, row.price, 0);
  });
}

/** À appeler dans une transaction `customers` + `products` + `auditLog`. */
async function traceCustomerPrice(customerId: number, productId: number, from?: number, to?: number) {
  const customer = await db.customers.get(customerId);
  const product = await db.products.get(productId);
  await recordAudit({
    action: 'price_change',
    entity: 'customer',
    entityId: customerId,
    summary: `Prix négocié de ${customer?.name ?? 'client'}, ${product?.name ?? 'produit'} : ${from || 'tarif normal'} → ${to || 'tarif normal'}`,
  });
}

/* -------------------------------------------------------------------------- */
/*                              Clients & crédit                              */
/* -------------------------------------------------------------------------- */

export async function loadCustomerBalances(): Promise<Map<number, number>> {
  return new Map(await creditTotals());
}

export async function getCustomerBalance(customerId: number): Promise<number> {
  const movements = await db.creditMovements.where('customerId').equals(customerId).toArray();
  return movements.reduce((sum, movement) => sum + movement.amount, 0);
}

export async function loadCustomersWithBalance(): Promise<CustomerRow[]> {
  const [customers, movements] = await Promise.all([
    db.customers.toArray(),
    db.creditMovements.toArray(),
  ]);
  const balances = new Map<number, number>();
  const lastActivity = new Map<number, string>();
  for (const movement of movements) {
    balances.set(movement.customerId, (balances.get(movement.customerId) ?? 0) + movement.amount);
    const previous = lastActivity.get(movement.customerId);
    if (!previous || new Date(movement.date).getTime() > new Date(previous).getTime()) {
      lastActivity.set(movement.customerId, movement.date);
    }
  }
  return customers
    .map((customer) => ({
      ...customer,
      balance: balances.get(customer.id!) ?? 0,
      lastActivity: lastActivity.get(customer.id!),
    }))
    .sort((a, b) => {
      if (b.balance !== a.balance) return b.balance - a.balance;
      return a.name.localeCompare(b.name);
    });
}

export async function loadCustomerCreditMovements(customerId: number): Promise<CreditMovement[]> {
  const movements = await db.creditMovements.where('customerId').equals(customerId).toArray();
  return movements.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

/**
 * Répartit la dette d'un client par ancienneté.
 * Les règlements sont imputés d'abord sur les dettes les plus anciennes (FIFO).
 */
export function computeAging(all: CreditMovement[], now = new Date()): CustomerAging {
  // Une écriture annulée et son écriture inverse s'annulent : elles ne comptent pas dans l'ancienneté.
  const movements = all.filter((m) => !m.voidedAt && m.type !== 'void');
  const debts: { time: number; remaining: number }[] = [];
  const sorted = [...movements].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  );
  for (const movement of sorted) {
    if (movement.amount > 0) {
      debts.push({ time: new Date(movement.date).getTime(), remaining: movement.amount });
      continue;
    }
    let credit = -movement.amount;
    for (const debt of debts) {
      if (credit <= 0) break;
      if (debt.remaining <= 0) continue;
      const take = Math.min(debt.remaining, credit);
      debt.remaining -= take;
      credit -= take;
    }
  }
  const buckets: CustomerAging = { current: 0, d31: 0, d61: 0, d90: 0, total: 0 };
  for (const debt of debts) {
    if (debt.remaining <= 0.5) continue;
    const days = Math.floor((now.getTime() - debt.time) / 86_400_000);
    const amount = Math.round(debt.remaining);
    if (days <= 30) buckets.current += amount;
    else if (days <= 60) buckets.d31 += amount;
    else if (days <= 90) buckets.d61 += amount;
    else buckets.d90 += amount;
    buckets.total += amount;
  }
  return buckets;
}

export async function getCustomerAging(customerId: number): Promise<CustomerAging> {
  const movements = await db.creditMovements.where('customerId').equals(customerId).toArray();
  return computeAging(movements);
}

export async function loadCustomerAgingMap(): Promise<Map<number, CustomerAging>> {
  const movements = await db.creditMovements.toArray();
  const grouped = new Map<number, CreditMovement[]>();
  for (const movement of movements) {
    const list = grouped.get(movement.customerId) ?? [];
    list.push(movement);
    grouped.set(movement.customerId, list);
  }
  const now = new Date();
  const result = new Map<number, CustomerAging>();
  for (const [customerId, list] of grouped) {
    result.set(customerId, computeAging(list, now));
  }
  return result;
}

/**
 * Bouteilles et consignes détenues par un client.
 * Seules les ventes « avec consigne » laissent une bouteille chez le client ;
 * les reprises de vides la réduisent (FIFO pour dater la plus ancienne).
 */
const DAY_MS = 86_400_000;

/** Seuil d'alerte par défaut pour les consignes détenues trop longtemps. */
export const DEPOSIT_ALERT_DAYS = 60;

interface HoldingLot {
  time: number;
  qty: number;
  unitDeposit: number;
}

interface HoldingAmount {
  qty: number;
  depositValue: number;
}

export function buildHoldingsMap(
  sales: Sale[],
  saleItems: SaleItem[],
  emptyReturns: EmptyReturn[],
  products: Product[],
  customers: Customer[],
  now = new Date(),
): Map<number, CustomerHoldings> {
  const itemsBySale = new Map<number, SaleItem[]>();
  for (const item of saleItems) {
    const list = itemsBySale.get(item.saleId) ?? [];
    list.push(item);
    itemsBySale.set(item.saleId, list);
  }
  const productNames = new Map(products.map((product) => [product.id!, product.name]));
  const customerByName = new Map(
    customers.map((customer) => [customer.name.trim().toLowerCase(), customer.id!]),
  );
  const lots = new Map<number, Map<number, HoldingLot[]>>();
  const totals = new Map<number, Map<number, HoldingAmount>>();

  const addAmount = (customerId: number, productId: number): HoldingAmount => {
    let byProduct = totals.get(customerId);
    if (!byProduct) {
      byProduct = new Map();
      totals.set(customerId, byProduct);
    }
    const current = byProduct.get(productId) ?? { qty: 0, depositValue: 0 };
    byProduct.set(productId, current);
    return current;
  };

  const salesSorted = [...sales].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  );
  for (const sale of salesSorted) {
    if (sale.mode !== 'with_bottle') continue;
    const customerId =
      sale.customerId ??
      (sale.customer ? customerByName.get(sale.customer.trim().toLowerCase()) : undefined);
    if (!customerId) continue;
    const time = new Date(sale.date).getTime();
    for (const item of itemsBySale.get(sale.id!) ?? []) {
      const amount = addAmount(customerId, item.productId);
      amount.qty += item.qty;
      amount.depositValue += item.unitDeposit * item.qty;

      let byProduct = lots.get(customerId);
      if (!byProduct) {
        byProduct = new Map();
        lots.set(customerId, byProduct);
      }
      const list = byProduct.get(item.productId) ?? [];
      list.push({ time, qty: item.qty, unitDeposit: item.unitDeposit });
      byProduct.set(item.productId, list);
    }
  }

  const returnsSorted = [...emptyReturns].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  );
  for (const row of returnsSorted) {
    if (!row.customerId) continue;
    const amount = addAmount(row.customerId, row.productId);
    amount.qty -= row.qty;
    amount.depositValue -= row.depositRefund;

    const list = lots.get(row.customerId)?.get(row.productId) ?? [];
    let remaining = row.qty;
    for (const lot of list) {
      if (remaining <= 0) break;
      if (lot.qty <= 0) continue;
      const take = Math.min(lot.qty, remaining);
      lot.qty -= take;
      remaining -= take;
    }
  }

  const result = new Map<number, CustomerHoldings>();
  for (const [customerId, byProduct] of totals) {
    const rows = [...byProduct.entries()]
      .filter(([, value]) => value.qty !== 0 || value.depositValue !== 0)
      .map(([productId, value]) => {
        const remainingLot = (lots.get(customerId)?.get(productId) ?? []).find(
          (lot) => lot.qty > 0,
        );
        const oldestTime = remainingLot?.time;
        return {
          productId,
          productName: productNames.get(productId) ?? 'Produit supprimé',
          qty: value.qty,
          depositValue: value.depositValue,
          oldestDate: oldestTime ? new Date(oldestTime).toISOString() : undefined,
          days: oldestTime ? Math.max(0, Math.floor((now.getTime() - oldestTime) / DAY_MS)) : undefined,
        };
      })
      .sort((a, b) => a.productName.localeCompare(b.productName));

    const oldest = rows
      .filter((row) => row.qty > 0 && row.oldestDate)
      .sort(
        (a, b) =>
          new Date(a.oldestDate!).getTime() - new Date(b.oldestDate!).getTime(),
      )[0];

    result.set(customerId, {
      rows,
      bottles: rows.reduce((sum, row) => sum + row.qty, 0),
      depositValue: rows.reduce((sum, row) => sum + row.depositValue, 0),
      oldestDate: oldest?.oldestDate,
      oldestDays: oldest?.days,
    });
  }
  return result;
}

export async function loadHoldingsMap(now = new Date()): Promise<Map<number, CustomerHoldings>> {
  const [sales, saleItems, emptyReturns, products, customers] = await Promise.all([
    db.sales.toArray(),
    db.saleItems.toArray(),
    db.emptyReturns.toArray(),
    db.products.toArray(),
    db.customers.toArray(),
  ]);
  return buildHoldingsMap(
    sales.filter((sale) => !sale.voidedAt),
    saleItems,
    emptyReturns.filter((row) => !row.voidedAt),
    products,
    customers,
    now,
  );
}

export async function loadCustomerHoldings(customerId: number): Promise<CustomerHoldings> {
  const holdings = await loadHoldingsMap();
  return holdings.get(customerId) ?? { rows: [], bottles: 0, depositValue: 0 };
}

/** Clients détenant des consignes depuis plus de `threshold` jours. */
export async function loadDepositAlerts(
  threshold = DEPOSIT_ALERT_DAYS,
): Promise<DepositAlertRow[]> {
  const [customers, holdings] = await Promise.all([
    db.customers.toArray(),
    loadHoldingsMap(),
  ]);
  const rows: DepositAlertRow[] = [];
  for (const customer of customers) {
    const holding = holdings.get(customer.id!);
    if (!holding || !holding.oldestDate || holding.bottles <= 0) continue;
    if ((holding.oldestDays ?? 0) < threshold) continue;
    rows.push({
      customerId: customer.id!,
      name: customer.name,
      phone: customer.phone,
      bottles: holding.bottles,
      depositValue: holding.depositValue,
      oldestDate: holding.oldestDate,
      days: holding.oldestDays ?? 0,
    });
  }
  return rows.sort((a, b) => b.days - a.days);
}

/* -------------------------------------------------------------------------- */
/*                        Relances & échéancier de crédit                     */
/* -------------------------------------------------------------------------- */

export async function saveCreditReminder(input: {
  customerId: number;
  amount: number;
  channel: ReminderChannel;
  date?: string;
  promisedDate?: string | null;
  note?: string;
  createdBy?: string;
}): Promise<number> {
  assertRoleCan(undefined, 'credit.use');
  const customer = await db.customers.get(input.customerId);
  if (!customer) throw new Error('Client introuvable.');
  const date = input.date ?? new Date().toISOString();
  await assertDayOpen(date);
  const createdAt = new Date().toISOString();
  return db.creditReminders.add({
    customerId: customer.id!,
    customerName: customer.name,
    date,
    channel: input.channel,
    amount: Math.max(0, Math.round(input.amount)),
    promisedDate: input.promisedDate || undefined,
    note: input.note?.trim() || undefined,
    createdBy: input.createdBy,
    createdAt,
  }) as Promise<number>;
}

export async function loadCreditReminders(customerId?: number): Promise<CreditReminder[]> {
  const rows =
    customerId !== undefined
      ? await db.creditReminders.where('customerId').equals(customerId).toArray()
      : await db.creditReminders.toArray();
  return rows.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

export async function deleteCreditReminder(id: number): Promise<void> {
  assertRoleCan(undefined, 'records.delete');
  await db.creditReminders.delete(id);
}

/** Plus ancienne dette encore impayée (imputation FIFO des règlements). */
function oldestRemainingDebtTime(all: CreditMovement[]): number | undefined {
  const debts: { time: number; remaining: number }[] = [];
  const sorted = all
    .filter((m) => !m.voidedAt && m.type !== 'void').sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  );
  for (const movement of sorted) {
    if (movement.amount > 0) {
      debts.push({ time: new Date(movement.date).getTime(), remaining: movement.amount });
      continue;
    }
    let credit = -movement.amount;
    for (const debt of debts) {
      if (credit <= 0) break;
      if (debt.remaining <= 0) continue;
      const take = Math.min(debt.remaining, credit);
      debt.remaining -= take;
      credit -= take;
    }
  }
  const remaining = debts.filter((debt) => debt.remaining > 0.5);
  return remaining.length > 0 ? remaining[0].time : undefined;
}

/**
 * Échéancier de recouvrement : un client par dette restante, trié par urgence.
 * L'échéance est la plus ancienne dette + délai de paiement du client.
 */
export async function loadRecoverySchedule(now = new Date()): Promise<RecoveryRow[]> {
  const [customers, movements, reminders, holdings] = await Promise.all([
    db.customers.toArray(),
    db.creditMovements.toArray(),
    db.creditReminders.toArray(),
    loadHoldingsMap(now),
  ]);

  const movementsByCustomer = new Map<number, CreditMovement[]>();
  for (const movement of movements) {
    const list = movementsByCustomer.get(movement.customerId) ?? [];
    list.push(movement);
    movementsByCustomer.set(movement.customerId, list);
  }
  const remindersByCustomer = new Map<number, CreditReminder[]>();
  for (const reminder of reminders) {
    const list = remindersByCustomer.get(reminder.customerId) ?? [];
    list.push(reminder);
    remindersByCustomer.set(reminder.customerId, list);
  }
  for (const list of remindersByCustomer.values()) {
    list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  const rows: RecoveryRow[] = [];
  for (const customer of customers) {
    const list = movementsByCustomer.get(customer.id!) ?? [];
    const balance = list.reduce((sum, movement) => sum + movement.amount, 0);
    if (balance <= 0.5) continue;

    const aging = computeAging(list, now);
    const oldest = oldestRemainingDebtTime(list);
    const creditDays = customer.creditDays ?? 0;
    const dueAt = oldest !== undefined ? oldest + creditDays * DAY_MS : now.getTime();
    const overdueDays =
      oldest !== undefined
        ? Math.max(0, Math.floor((now.getTime() - dueAt) / DAY_MS))
        : 0;
    const dueInDays =
      overdueDays === 0 ? Math.max(0, Math.ceil((dueAt - now.getTime()) / DAY_MS)) : 0;

    const customerReminders = remindersByCustomer.get(customer.id!) ?? [];
    const holding = holdings.get(customer.id!);
    rows.push({
      customerId: customer.id!,
      name: customer.name,
      phone: customer.phone,
      balance,
      creditLimit: customer.creditLimit,
      creditDays: customer.creditDays,
      aging,
      daysSinceOldestDebt:
        oldest !== undefined
          ? Math.max(0, Math.floor((now.getTime() - oldest) / DAY_MS))
          : undefined,
      overdueDays,
      dueInDays,
      lastReminder: customerReminders[0],
      reminderCount: customerReminders.length,
      promisedDate: customerReminders[0]?.promisedDate,
      holdingBottles: holding?.bottles ?? 0,
      holdingValue: holding?.depositValue ?? 0,
      holdingDays: holding?.oldestDays,
    });
  }

  return rows.sort(
    (a, b) =>
      b.overdueDays - a.overdueDays ||
      a.dueInDays - b.dueInDays ||
      b.balance - a.balance,
  );
}

/* -------------------------------------------------------------------------- */
/*                          Équipe & commissions                              */
/* -------------------------------------------------------------------------- */

/** Mois de référence d'une date, format AAAA-MM. */
export function monthKeyOf(date: string | Date = new Date()): string {
  return dayKey(date).slice(0, 7);
}

function usernameKey(name: string | undefined): string {
  return (name ?? '').trim().toLowerCase();
}

/**
 * Chiffre d'affaires et marge réalisés par un vendeur sur un mois.
 * Base : le gaz seul (la consigne est une dette envers le client, les frais de livraison
 * ne sont pas commissionnés). Les ventes annulées sont exclues. Attribution par identifiant,
 * avec repli sur le nom pour les anciennes ventes.
 */
function salesStatsFor(
  sales: Sale[],
  user: Pick<User, 'id' | 'name'>,
  period: string,
): { count: number; revenue: number; margin: number } {
  const key = usernameKey(user.name);
  let count = 0;
  let revenue = 0;
  let margin = 0;
  for (const sale of sales) {
    if (sale.voidedAt) continue;
    if (dayKey(sale.date).slice(0, 7) !== period) continue;
    const mine =
      sale.createdById != null ? sale.createdById === user.id : usernameKey(sale.createdBy) === key;
    if (!mine) continue;
    count += 1;
    revenue += sale.gasTotal;
    margin += sale.gasTotal - sale.costTotal;
  }
  return { count, revenue, margin };
}

/*
 * M5 : une fois un mois terminé, ses commissions peuvent être « figées » : chiffre d'affaires et
 * taux de chaque membre sont photographiés (table `settings`, donc sauvegardés avec le reste). Une
 * annulation tardive ou un changement de taux ne modifie alors plus ce qui est dû pour ce mois.
 */
type FrozenCommissions = Record<string, { salesCount: number; revenue: number; margin: number; rate: number }>;

export const COMMISSION_FROZEN_PREFIX = 'commission:frozen:';

async function readFrozenCommissions(period: string): Promise<FrozenCommissions | undefined> {
  const row = await db.settings.get(`${COMMISSION_FROZEN_PREFIX}${period}`);
  if (!row) return undefined;
  try {
    return JSON.parse(row.value) as FrozenCommissions;
  } catch {
    return undefined;
  }
}

async function snapshotCommissions(period: string): Promise<FrozenCommissions> {
  const [users, sales] = await Promise.all([db.users.toArray(), db.sales.toArray()]);
  const snapshot: FrozenCommissions = {};
  for (const user of users) {
    const stat = salesStatsFor(sales, user, period);
    snapshot[String(user.id)] = {
      salesCount: stat.count,
      revenue: stat.revenue,
      margin: stat.margin,
      rate: user.commissionRate ?? 0,
    };
  }
  return snapshot;
}

/** Écrit la photo d'un mois et la trace ; à appeler dans une transaction `settings` + `auditLog`. */
async function writeFrozenCommissions(period: string, snapshot: FrozenCommissions, by?: string): Promise<void> {
  const key = `${COMMISSION_FROZEN_PREFIX}${period}`;
  if (await db.settings.get(key)) return;
  await db.settings.put({ key, value: JSON.stringify(snapshot) });
  await db.auditLog.add({
    at: new Date().toISOString(),
    userName: by,
    action: 'commission_freeze',
    entity: 'commission',
    summary: `Commissions de ${period} figées`,
  });
}

export async function freezeCommissionMonth(
  period: string,
  options: { createdBy?: string; actorRole?: UserRole } = {},
): Promise<void> {
  assertRoleCan(options.actorRole, 'cash.manage');
  if (!/^\d{4}-\d{2}$/.test(period) || period >= monthKeyOf()) {
    throw new Error('Seul un mois terminé peut être figé.');
  }
  const snapshot = await snapshotCommissions(period);
  await db.transaction('rw', [db.settings, db.auditLog], () =>
    writeFrozenCommissions(period, snapshot, options.createdBy),
  );
}

/** Débloque un mois figé (erreur à corriger) : réservé à l'administrateur et au propriétaire, motivé. */
export async function unfreezeCommissionMonth(
  period: string,
  options: { reason: string; createdBy?: string; actorRole?: UserRole },
): Promise<void> {
  assertRoleCan(options.actorRole, 'users.manage');
  const reason = options.reason.trim();
  if (reason.length < 3) throw new Error('Indiquez le motif (au moins 3 caractères).');
  await db.transaction('rw', [db.settings, db.auditLog], async () => {
    const key = `${COMMISSION_FROZEN_PREFIX}${period}`;
    if (!(await db.settings.get(key))) return;
    await db.settings.delete(key);
    await db.auditLog.add({
      at: new Date().toISOString(),
      userName: options.createdBy,
      action: 'commission_unfreeze',
      entity: 'commission',
      reason,
      summary: `Commissions de ${period} débloquées`,
    });
  });
}

export async function isCommissionMonthFrozen(period: string): Promise<boolean> {
  return Boolean(await db.settings.get(`${COMMISSION_FROZEN_PREFIX}${period}`));
}

/**
 * Performance de l'équipe pour un mois : ventes attribuées au nom de chaque
 * utilisateur, avancement de l'objectif, commission due et déjà versée.
 */
export async function loadSellerPerformance(
  period = monthKeyOf(),
): Promise<SellerPerformance[]> {
  const [users, sales, payments, frozen] = await Promise.all([
    db.users.toArray(),
    db.sales.toArray(),
    db.commissionPayments.toArray(),
    readFrozenCommissions(period),
  ]);
  const paidByUser = new Map<number, number>();
  for (const payment of payments) {
    if (payment.voidedAt || payment.period !== period) continue;
    paidByUser.set(payment.userId, (paidByUser.get(payment.userId) ?? 0) + payment.amount);
  }

  const rows: SellerPerformance[] = [];
  for (const user of users) {
    const photo = frozen ? (frozen[String(user.id)] ?? { salesCount: 0, revenue: 0, margin: 0, rate: 0 }) : undefined;
    const stat = photo
      ? { count: photo.salesCount, revenue: photo.revenue, margin: photo.margin }
      : salesStatsFor(sales, user, period);
    const rate = photo ? photo.rate : (user.commissionRate ?? 0);
    const target = user.salesTarget ?? 0;
    const commissionDue = rate > 0 ? Math.round((stat.revenue * rate) / 100) : 0;
    const paid = paidByUser.get(user.id!) ?? 0;
    const configured = target > 0 || rate > 0;
    // Les comptes de pilotage (admin, propriétaire) et les livreurs n'apparaissent
    // que s'ils ont un objectif, un taux de commission ou un versement en cours.
    if ((user.role === 'admin' || user.role === 'owner') && !configured && paid === 0) continue;
    if (user.role === 'driver' && !configured && paid === 0) continue;
    if (!user.active && !configured && stat.count === 0 && paid === 0) continue;
    if (!configured && stat.count === 0 && paid === 0) continue;
    rows.push({
      userId: user.id!,
      name: user.name,
      role: user.role,
      active: user.active,
      salesTarget: target > 0 ? target : undefined,
      commissionRate: rate > 0 ? rate : undefined,
      salesCount: stat.count,
      revenue: stat.revenue,
      margin: stat.margin,
      commissionDue,
      paid,
      remaining: Math.max(0, commissionDue - paid),
      overpaid: Math.max(0, paid - commissionDue),
      progress: target > 0 ? Math.min(100, (stat.revenue / target) * 100) : 0,
      ...(photo ? { frozen: true } : {}),
    });
  }
  return rows.sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name));
}

export async function saveCommissionPayment(input: {
  userId: number;
  period: string;
  amount: number;
  date?: string;
  note?: string;
  createdBy?: string;
  labels?: StoreLabels;
}): Promise<number> {
  assertRoleCan(undefined, 'cash.manage');
  const labels = input.labels ?? DEFAULT_LABELS;
  const user = await db.users.get(input.userId);
  if (!user) throw new Error('Utilisateur introuvable.');
  if (!/^\d{4}-\d{2}$/.test(input.period)) {
    throw new Error('Indiquez le mois de référence de la commission.');
  }
  const amount = Math.round(input.amount);
  if (!(amount > 0)) throw new Error('Le montant doit être supérieur à zéro.');
  // Un versement sur un mois terminé le fige : ce qui a servi de base au paiement ne bouge plus.
  const alreadyFrozen = await readFrozenCommissions(input.period);
  const snapshot = alreadyFrozen ?? (await snapshotCommissions(input.period));
  const photo = snapshot[String(user.id)];
  const rate = photo?.rate ?? 0;
  if (rate <= 0) {
    throw new Error(
      `Aucun taux de ${labels.commission.toLowerCase()} n’est défini pour ${user.name}.`,
    );
  }
  const due = Math.round(((photo?.revenue ?? 0) * rate) / 100);
  const date = input.date ?? new Date().toISOString();
  await assertDayOpen(date);
  const createdAt = new Date().toISOString();
  return db.transaction('rw', [db.commissionPayments, db.cashMovements, db.settings, db.auditLog], async () => {
    // Relu dans la transaction : deux envois simultanés ne paient pas deux fois.
    const alreadyPaid = (await db.commissionPayments.where('userId').equals(user.id!).toArray())
      .filter((payment) => !payment.voidedAt && payment.period === input.period)
      .reduce((sum, payment) => sum + payment.amount, 0);
    const remaining = Math.max(0, due - alreadyPaid);
    if (amount > remaining + 0.5) {
      throw new Error(
        `Le montant dépasse la ${labels.commission.toLowerCase()} restant due ` +
          `(${remaining.toLocaleString('fr-FR')} FCFA).`,
      );
    }
    await assertWalletCovers(undefined, amount, date);
    if (!alreadyFrozen && input.period < monthKeyOf()) {
      await writeFrozenCommissions(input.period, snapshot, input.createdBy);
    }
    const id = (await db.commissionPayments.add({
      date,
      userId: user.id!,
      userName: user.name,
      period: input.period,
      amount,
      note: input.note?.trim() || undefined,
      createdBy: input.createdBy,
      createdAt,
    }))!;
    await db.cashMovements.add({
      date,
      type: 'expense',
      amount: -amount,
      label: `${labels.commission} · ${user.name} · ${input.period}`,
      ref: `commission:${id}`,
      createdBy: input.createdBy,
      createdAt,
    });
    return id;
  });
}

export async function loadCommissionPayments(period?: string): Promise<CommissionPayment[]> {
  const rows = period
    ? await db.commissionPayments.where('period').equals(period).toArray()
    : await db.commissionPayments.toArray();
  return rows
    .filter((row) => !row.voidedAt)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

export async function saveCustomer(input: {
  name: string;
  phone?: string;
  notes?: string;
  area?: string;
  address?: string;
  landmark?: string;
  creditLimit?: number;
  creditDays?: number;
  priceLevel?: 'retail' | 'wholesale';
  creditBlocked?: boolean;
  active?: boolean;
}): Promise<number> {
  assertRoleCan(undefined, 'customer.create');
  const name = input.name.trim();
  if (!name) throw new Error('Indiquez le nom du client.');
  // S1 : un compte sans `customer.manage` (vendeur) ne choisit ni le plafond, ni le délai, ni le tarif.
  const role = getActorRole();
  if (role !== undefined && !actorCan(role, 'customer.manage')) {
    const limit = (await getSettings()).newCustomerCreditLimit;
    input = {
      ...input,
      creditLimit: limit,
      creditDays: undefined,
      priceLevel: undefined,
      creditBlocked: limit <= 0,
    };
  }
  const duplicate = (await db.customers.toArray()).find(
    (row) => row.name.trim().toLowerCase() === name.toLowerCase(),
  );
  if (duplicate) {
    throw new Error(
      'Un client porte déjà ce nom : ouvrez sa fiche plutôt que d’en créer un doublon.',
    );
  }
  return (await db.customers.add({
    name,
    phone: input.phone?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
    area: input.area?.trim() || undefined,
    address: input.address?.trim() || undefined,
    landmark: input.landmark?.trim() || undefined,
    creditLimit:
      Number.isFinite(input.creditLimit) && (input.creditLimit ?? 0) > 0
        ? Math.round(input.creditLimit!)
        : undefined,
    creditDays:
      Number.isFinite(input.creditDays) && (input.creditDays ?? 0) > 0
        ? Math.round(input.creditDays!)
        : undefined,
    priceLevel: input.priceLevel === 'wholesale' ? 'wholesale' : undefined,
    creditBlocked: input.creditBlocked ? true : undefined,
    active: input.active ?? true,
    createdAt: new Date().toISOString(),
  }))!;
}

export async function updateCustomer(
  id: number,
  values: {
    name?: string;
    phone?: string;
    notes?: string;
    area?: string;
    address?: string;
    landmark?: string;
    creditLimit?: number;
    creditDays?: number;
    priceLevel?: 'retail' | 'wholesale';
    creditBlocked?: boolean;
    active?: boolean;
  },
): Promise<void> {
  assertRoleCan(undefined, 'customer.manage');
  const patch: Partial<Customer> = {};
  if (values.name !== undefined) {
    const name = values.name.trim();
    if (!name) throw new Error('Indiquez le nom du client.');
    const duplicate = (await db.customers.toArray()).find(
      (row) => row.id !== id && row.name.trim().toLowerCase() === name.toLowerCase(),
    );
    if (duplicate) {
      throw new Error('Un autre client porte déjà ce nom.');
    }
    patch.name = name;
  }
  if (values.phone !== undefined) patch.phone = values.phone.trim() || undefined;
  if (values.notes !== undefined) patch.notes = values.notes.trim() || undefined;
  if (values.area !== undefined) patch.area = values.area.trim() || undefined;
  if (values.address !== undefined) patch.address = values.address.trim() || undefined;
  if (values.landmark !== undefined) patch.landmark = values.landmark.trim() || undefined;
  if (values.creditLimit !== undefined) {
    patch.creditLimit =
      Number.isFinite(values.creditLimit) && values.creditLimit > 0
        ? Math.round(values.creditLimit)
        : undefined;
  }
  if (values.creditDays !== undefined) {
    patch.creditDays =
      Number.isFinite(values.creditDays) && values.creditDays > 0
        ? Math.round(values.creditDays)
        : undefined;
  }
  if (values.priceLevel !== undefined) {
    patch.priceLevel = values.priceLevel === 'wholesale' ? 'wholesale' : undefined;
  }
  if (values.creditBlocked !== undefined) patch.creditBlocked = values.creditBlocked || undefined;
  if (values.active !== undefined) patch.active = values.active;
  await db.transaction('rw', [db.customers, db.auditLog], async () => {
    const before = await db.customers.get(id);
    await db.customers.update(id, patch);
    if (!before || !('priceLevel' in patch) || before.priceLevel === patch.priceLevel) return;
    await recordAudit({
      action: 'price_change',
      entity: 'customer',
      entityId: id,
      summary: `Tarif de ${before.name} : ${patch.priceLevel === 'wholesale' ? 'détail → gros' : 'gros → détail'}`,
    });
  });
}

export async function deleteCustomer(
  id: number,
  labels: StoreLabels = DEFAULT_LABELS,
): Promise<void> {
  assertRoleCan(undefined, 'customer.manage');
  const [creditCount, saleCount, returnCount, deliveryCount, reminderCount] = await Promise.all([
    db.creditMovements.where('customerId').equals(id).count(),
    db.sales.where('customerId').equals(id).count(),
    db.emptyReturns.where('customerId').equals(id).count(),
    db.deliveries.where('customerId').equals(id).count(),
    db.creditReminders.where('customerId').equals(id).count(),
  ]);
  if (creditCount + saleCount + returnCount + deliveryCount + reminderCount > 0) {
    throw new Error(
      `Ce client a un historique (${labels.sales.toLowerCase()}, ${labels.deliveries.toLowerCase()} ou ${labels.credit.toLowerCase()}) : désactivez-le plutôt que de le supprimer.`,
    );
  }
  await db.transaction('rw', [db.customers, db.customerPrices, db.creditReminders], async () => {
    await db.customerPrices.where('customerId').equals(id).delete();
    await db.creditReminders.where('customerId').equals(id).delete();
    await db.customers.delete(id);
  });
}

/**
 * Inventorie les traces d'un produit. La suppression n'est autorisée que si le
 * produit n'apparaît dans aucun document (vente, achat, livraison, inventaire,
 * ajustement, reprise, transfert, prix négocié).
 */
export async function findProductReferences(productId: number): Promise<string[]> {
  const [sales, purchases, deliveries, inventories, adjustments, emptyReturns, transfers, prices] =
    await Promise.all([
      db.saleItems.where('productId').equals(productId).count(),
      db.purchaseItems.where('productId').equals(productId).count(),
      db.deliveries.filter((row) => row.items.some((item) => item.productId === productId)).count(),
      db.inventories.filter((row) => row.lines.some((line) => line.productId === productId)).count(),
      db.adjustments.where('productId').equals(productId).count(),
      db.emptyReturns.where('productId').equals(productId).count(),
      db.transfers.filter((row) => row.lines.some((line) => line.productId === productId)).count(),
      db.customerPrices.where('productId').equals(productId).count(),
    ]);
  const references: string[] = [];
  if (sales > 0) references.push('ventes');
  if (purchases > 0) references.push('approvisionnements');
  if (deliveries > 0) references.push('livraisons');
  if (inventories > 0) references.push('inventaires');
  if (adjustments > 0) references.push('ajustements');
  if (emptyReturns > 0) references.push('reprises de vide');
  if (transfers > 0) references.push('transferts');
  if (prices > 0) references.push('prix négociés');
  return references;
}

/** Inventorie les traces d'une marque (produits rattachés). */
export async function findBrandReferences(brandId: number): Promise<string[]> {
  const products = await db.products.where('brandId').equals(brandId).count();
  return products > 0 ? ['produits'] : [];
}

/** Inventorie les traces d'un fournisseur (produits, achats, règlements). */
export async function findSupplierReferences(supplierId: number): Promise<string[]> {
  const [products, purchases, payments] = await Promise.all([
    db.products.where('supplierId').equals(supplierId).count(),
    db.purchases.where('supplierId').equals(supplierId).count(),
    db.supplierPayments.where('supplierId').equals(supplierId).count(),
  ]);
  const references: string[] = [];
  if (products > 0) references.push('produits');
  if (purchases > 0) references.push('approvisionnements');
  if (payments > 0) references.push('règlements');
  return references;
}

export interface RecordCreditPaymentInput {
  customerId: number;
  amount: number;
  /** Mode d'encaissement (espèces par défaut) et référence de transaction */
  method?: string;
  reference?: string;
  note?: string;
  label?: string;
  date?: string;
  createdBy?: string;
}

/** Encaissement d'un règlement client : réduit la créance et alimente la caisse. */
export async function recordCreditPayment(input: RecordCreditPaymentInput): Promise<number> {
  assertAnyCan('credit.use', 'cash.manage');
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Inscrivez un montant supérieur à zéro.');
  }
  const customer = await db.customers.get(input.customerId);
  if (!customer) throw new Error('Choisissez un client.');
  const date = input.date ?? new Date().toISOString();
  const createdAt = new Date().toISOString();
  const label = input.label ?? DEFAULT_LABELS.creditPayment;
  await assertDayOpen(date);
  const amount = Math.round(input.amount);
  if (amount <= 0) throw new Error('Inscrivez un montant supérieur à zéro.');
  const method = await resolvePaymentMethod(input.method, input.reference);

  return db.transaction('rw', db.creditMovements, db.cashMovements, async () => {
    const owed = (await db.creditMovements.where('customerId').equals(input.customerId).toArray()).reduce(
      (sum, movement) => sum + movement.amount,
      0,
    );
    if (amount > owed + 0.5) {
      throw new Error(
        `Ce règlement dépasse ce que le client doit (${Math.max(0, Math.round(owed)).toLocaleString('fr-FR')} FCFA).`,
      );
    }
    const id = (await db.creditMovements.add({
      date,
      customerId: input.customerId,
      type: 'payment',
      amount: -amount,
      label: input.note?.trim() || label,
      ref: '',
      createdBy: input.createdBy,
      createdAt,
    }))!;
    const ref = `credit:${id}`;
    await db.creditMovements.update(id, { ref });
    await db.cashMovements.add({
      date,
      type: 'credit_payment',
      amount,
      label: `${label} — ${customer.name}${method.code !== CASH_METHOD ? ` · ${method.label}` : ''}`,
      ref,
      method: method.code !== CASH_METHOD ? method.code : undefined,
      reference: method.reference,
      createdBy: input.createdBy,
      createdAt,
    });
    return id;
  });
}

/* -------------------------------------------------------------------------- */
/*                             Utilisateurs                                   */
/* -------------------------------------------------------------------------- */

export async function loadUsers(): Promise<User[]> {
  const users = await db.users.toArray();
  return users.sort((a, b) => a.name.localeCompare(b.name));
}

export async function countAdmins(excludeId?: number): Promise<number> {
  const admins = await db.users.where('role').equals('admin').toArray();
  return admins.filter((user) => user.active && user.id !== excludeId).length;
}

export async function createUser(input: {
  name: string;
  role: UserRole;
  pinHash: string;
  pinSalt: string;
  active?: boolean;
  salesTarget?: number;
  commissionRate?: number;
}): Promise<number> {
  // Le tout premier compte se crée sans session ; ensuite, le droit est exigé.
  if ((await db.users.count()) > 0) assertRoleCan(undefined, 'users.manage');
  const name = input.name.trim();
  if (!name) throw new Error('Indiquez le nom de l’utilisateur.');
  const duplicate = (await db.users.toArray()).find(
    (user) => user.name.trim().toLowerCase() === name.toLowerCase(),
  );
  if (duplicate) {
    throw new Error(
      'Ce nom est déjà utilisé : les ventes sont rattachées par nom, choisissez un nom distinct.',
    );
  }
  const target = Math.max(0, Math.round(input.salesTarget ?? 0));
  const rate = Math.min(100, Math.max(0, input.commissionRate ?? 0));
  return (await db.users.add({
    name,
    role: input.role,
    pinHash: input.pinHash,
    pinSalt: input.pinSalt,
    active: input.active ?? true,
    createdAt: new Date().toISOString(),
    salesTarget: target > 0 ? target : undefined,
    commissionRate: rate > 0 ? rate : undefined,
  }))!;
}

/* -------------------------------------------------------------------------- */
/*                                  Ventes                                    */
/* -------------------------------------------------------------------------- */

/** Identifiant du compte portant ce nom, si un seul le porte (sinon rattachement par nom). */
async function resolveAuthorId(name: string | undefined): Promise<number | undefined> {
  const key = usernameKey(name);
  if (!key) return undefined;
  const matches = (await db.users.toArray()).filter((user) => usernameKey(user.name) === key);
  return matches.length === 1 ? matches[0].id : undefined;
}

export interface SaveSaleInput {
  mode: SaleMode;
  paymentMode?: PaymentMode;
  customer?: string;
  customerId?: number;
  notes?: string;
  lines: SaleLineInput[];
  date?: string;
  createdBy?: string;
  labels?: StoreLabels;
  /** Frais de livraison à ajouter au total de la vente */
  deliveryFee?: number;
  /** Livraison d'origine (traçabilité) */
  deliveryId?: number;
  /** Espèces déjà encaissées (acompte de livraison) : ne pas recréer le mouvement */
  skipCash?: boolean;
  /** Livraison en cours de validation : ne pas compter sa propre réservation */
  excludeDeliveryId?: number;
  /** Dépôt d'où sort la marchandise (dépôt actif par défaut) */
  warehouseId?: number;
  /** Mode d'encaissement d'une vente payée (espèces par défaut) et sa référence de transaction */
  paymentMethod?: string;
  paymentRef?: string;
}

export async function saveSale(input: SaveSaleInput): Promise<number> {
  assertRoleCan(undefined, 'sale.create');
  if (input.paymentMode === 'credit') assertRoleCan(undefined, 'credit.use');
  return writeSale(input, true);
}

/**
 * Écrit la vente sans contrôle de droit : réservé à `saveSale` et à la validation d'une livraison,
 * dont les prix ont été contrôlés à la commande.
 */
async function writeSale(input: SaveSaleInput, checkPrices: boolean): Promise<number> {
  const labels = input.labels ?? DEFAULT_LABELS;
  const warehouseId = input.warehouseId ?? (await resolveActiveWarehouseId());
  const consolidated = new Map<number, number>();
  // Échange de marque : pour chaque produit remis, quantités de vides rapportés par marque.
  const returnedBy = new Map<number, Map<number, number>>();
  for (const line of input.lines) {
    const qty = Math.round(line.qty);
    if (Number.isFinite(qty) && qty > 0) {
      consolidated.set(line.productId, (consolidated.get(line.productId) ?? 0) + qty);
      const returnedId = input.mode === 'exchange' ? (line.returnedProductId ?? line.productId) : line.productId;
      const byBrand = returnedBy.get(line.productId) ?? new Map<number, number>();
      byBrand.set(returnedId, (byBrand.get(returnedId) ?? 0) + qty);
      returnedBy.set(line.productId, byBrand);
    }
  }
  if (consolidated.size === 0) throw new Error(`Ajoutez au moins un article : ${labels.sale.toLowerCase()}.`);
  const paymentMode: PaymentMode = input.paymentMode ?? 'cash';
  if (paymentMode === 'credit' && !input.customerId) {
    throw new Error(`Choisissez un client : ${labels.sale.toLowerCase()} en ${labels.credit.toLowerCase()}.`);
  }

  // Client et tarifs : le prix négocié prime, puis le tarif de gros (niveau du
  // client ou quantité atteinte), sinon le tarif détail. Un prix transmis par
  // l'interface reste prioritaire (correction manuelle au comptoir).
  const customer = input.customerId
    ? await db.customers.get(input.customerId)
    : input.customer?.trim()
      ? await db.customers
          .filter((row) => row.name.trim().toLowerCase() === input.customer!.trim().toLowerCase())
          .first()
      : undefined;
  if (paymentMode === 'credit' && !customer) {
    throw new Error('Client introuvable.');
  }
  const customPrices = customer?.id ? await loadCustomerPriceMap(customer.id) : new Map<number, number>();
  const overridePrices = new Map<number, number>();
  const requestedTiers = new Map<number, PriceTier>();
  for (const line of input.lines) {
    if (line.unitPrice !== undefined && Number.isFinite(line.unitPrice) && line.unitPrice > 0) {
      overridePrices.set(line.productId, Math.round(line.unitPrice));
    }
    if (line.priceTier) requestedTiers.set(line.productId, line.priceTier);
  }

  const date = input.date ?? new Date().toISOString();
  const createdAt = new Date().toISOString();
  await assertDayOpen(date);
  // Le mode d'encaissement ne concerne qu'une vente payée ; le crédit n'encaisse rien.
  const method =
    paymentMode === 'credit' ? undefined : await resolvePaymentMethod(input.paymentMethod, input.paymentRef);

  return db.transaction(
    'rw',
    [
      db.sales,
      db.saleItems,
      db.products,
      db.stockMovements,
      db.cashMovements,
      db.customers,
      db.creditMovements,
      db.settings,
      db.users,
      db.deliveries,
      db.brandSwaps,
    ],
    async () => {
      // B3 : les réservations sont relues dans la transaction (pas avant), sinon deux
      // enregistrements simultanés voient le même stock disponible.
      const reserved = await loadReservedStock(input.excludeDeliveryId, warehouseId);
      const stockNow = await stockTotalsFor(warehouseId);
      let gasTotal = 0;
      let depositTotal = 0;
      let costTotal = 0;
      const prepared: {
        product: Product;
        qty: number;
        unitPrice: number;
        unitDeposit: number;
        unitCost: number;
        priceTier: PriceTier;
      }[] = [];

      for (const [productId, qty] of consolidated) {
        const product = await db.products.get(productId);
        if (!product) throw new Error('Produit introuvable.');
        const inStock = stockNow.get(productId)?.full ?? 0;
        const available = inStock - (reserved.get(productId) ?? 0);
        if (available < qty) {
          throw new Error(
            `Stock insuffisant pour ${product.name} : ${Math.max(0, available)} ${labels.fullBottles.toLowerCase()} disponible(s)` +
              ((reserved.get(productId) ?? 0) > 0
                ? ` (${reserved.get(productId)} réservée(s) pour des livraisons).`
                : '.'),
          );
        }
        const resolved = priceFor(product, {
          priceLevel: customer?.priceLevel,
          customPrice: customPrices.get(productId),
          qty,
        });
        const unitPrice = overridePrices.get(productId) ?? resolved.unitPrice;
        if (checkPrices) {
          assertPriceAllowed(product, unitPrice, {
            priceLevel: customer?.priceLevel,
            customPrice: customPrices.get(productId),
            qty,
          });
        }
        const priceTier: PriceTier = overridePrices.has(productId)
          ? (requestedTiers.get(productId) ?? 'custom')
          : resolved.tier;
        const unitDeposit =
          input.mode === 'with_bottle' && product.kind !== 'accessory' ? product.depositPrice : 0;
        const unitCost = product.purchasePrice;
        gasTotal += unitPrice * qty;
        depositTotal += unitDeposit * qty;
        costTotal += unitCost * qty;
        prepared.push({ product, qty, unitPrice, unitDeposit, unitCost, priceTier });
      }

      const customerName = customer?.name ?? input.customer?.trim() ?? '';

      // Une vente avec consigne engage un client même si elle est payée comptant :
      // on rattache sa fiche (id ou nom reconnu) pour suivre les bouteilles détenues.
      const consignee =
        customer ??
        (input.mode === 'with_bottle' && customerName
          ? await db.customers
              .filter((row) => row.name.trim().toLowerCase() === customerName.toLowerCase())
              .first()
          : undefined);

      const deliveryFee = Math.max(0, Math.round(input.deliveryFee ?? 0));
      const total = gasTotal + depositTotal + deliveryFee;
      if (paymentMode === 'credit' && customer?.creditBlocked) {
        throw new Error(
          `${labels.credit} non autorisé pour ${customer.name} : un gérant doit d’abord l’ouvrir sur sa fiche.`,
        );
      }
      if (paymentMode === 'credit' && customer && customer.creditLimit && customer.creditLimit > 0) {
        const movements = await db.creditMovements
          .where('customerId')
          .equals(customer.id!)
          .toArray();
        const balance = movements.reduce((sum, movement) => sum + movement.amount, 0);
        if (balance + total > customer.creditLimit) {
          throw new Error(
            `Plafond de ${labels.credit.toLowerCase()} dépassé pour ${customer.name} : ` +
              `${(balance + total).toLocaleString('fr-FR')} FCFA demandés pour un plafond de ` +
              `${customer.creditLimit.toLocaleString('fr-FR')} FCFA (encours actuel : ` +
              `${balance.toLocaleString('fr-FR')} FCFA).`,
          );
        }
      }

      const number = await nextDocNumber('sale', date);
      const saleId = (await db.sales.add({
        number,
        date,
        mode: input.mode,
        paymentMode,
        customer: customerName || undefined,
        customerId: consignee?.id,
        gasTotal,
        depositTotal,
        deliveryFee: deliveryFee > 0 ? deliveryFee : undefined,
        deliveryId: input.deliveryId,
        total,
        costTotal,
        notes: input.notes?.trim() || undefined,
        createdBy: input.createdBy,
        createdById: await resolveAuthorId(input.createdBy),
        createdAt,
        paymentMethod: method && method.code !== CASH_METHOD ? method.code : undefined,
        paymentRef: method?.reference,
      }))!;

      for (const row of prepared) {
        await db.saleItems.add({
          saleId,
          productId: row.product.id!,
          qty: row.qty,
          unitPrice: row.unitPrice,
          unitDeposit: row.unitDeposit,
          unitCost: row.unitCost,
          priceTier: row.priceTier,
        });
        // Un accessoire n'a ni consigne ni vide à rapporter.
        const returns =
          row.product.kind === 'accessory'
            ? new Map<number, number>()
            : (returnedBy.get(row.product.id!) ?? new Map<number, number>());
        const sameBrandQty = input.mode === 'exchange' ? (returns.get(row.product.id!) ?? 0) : 0;
        await db.stockMovements.add({
          date,
          productId: row.product.id!,
          fullDelta: -row.qty,
          emptyDelta: sameBrandQty,
          type: 'sale',
          ref: `sale:${saleId}`,
          note: `${input.mode === 'exchange' ? labels.exchange : labels.withBottle}${
            paymentMode === 'credit' ? ` · ${labels.credit.toLowerCase()}` : ''
          }`,
          warehouseId,
          createdBy: input.createdBy,
          createdAt,
        });
        // Vides d'une autre marque : ils entrent en stock sous leur propre marque.
        for (const [returnedId, returnedQty] of returns) {
          if (returnedId === row.product.id! || input.mode !== 'exchange') continue;
          const returnedProduct = await db.products.get(returnedId);
          if (!returnedProduct) throw new Error('Produit du vide rapporté introuvable.');
          await db.stockMovements.add({
            date,
            productId: returnedId,
            fullDelta: 0,
            emptyDelta: returnedQty,
            type: 'sale',
            ref: `sale:${saleId}`,
            note: `${labels.exchange} de ${labels.brand.toLowerCase()} · contre ${row.product.name}`,
            warehouseId,
            createdBy: input.createdBy,
            createdAt,
          });
          await recordBrandSwap({
            saleId,
            date,
            customer: consignee ?? customer,
            customerName,
            givenProductId: row.product.id!,
            receivedProductId: returnedId,
            qty: returnedQty,
          });
        }
      }

      if (paymentMode === 'credit' && customer) {
        await db.creditMovements.add({
          date,
          customerId: customer.id!,
          type: 'credit_sale',
          amount: total,
          label: `${labels.sale} · ${labels.credit.toLowerCase()} ${number} — ${prepared.length} article(s)`,
          ref: `sale:${saleId}`,
          saleId,
          createdBy: input.createdBy,
          createdAt,
        });
      } else if (!input.skipCash) {
        await db.cashMovements.add({
          date,
          type: 'sale',
          amount: total,
          label: `${labels.sale} ${number} · ${
            input.mode === 'exchange' ? labels.exchange.toLowerCase() : labels.withBottle.toLowerCase()
          } — ${prepared.length} article(s)${method && method.code !== CASH_METHOD ? ` · ${method.label}` : ''}`,
          ref: `sale:${saleId}`,
          method: method && method.code !== CASH_METHOD ? method.code : undefined,
          reference: method?.reference,
          createdBy: input.createdBy,
          createdAt,
        });
      }

      return saleId;
    },
  );
}

/* -------------------------------------------------------------------------- */
/*                          Échanges de marque (P6b)                          */
/* -------------------------------------------------------------------------- */

/** Même client : par fiche si connue, sinon par nom saisi (insensible à la casse). */
function sameSwapCustomer(swap: BrandSwap, customerId: number | undefined, customerName: string): boolean {
  if (customerId != null && swap.customerId != null) return swap.customerId === customerId;
  const name = customerName.trim().toLowerCase();
  return Boolean(name) && (swap.customerName ?? '').trim().toLowerCase() === name;
}

/**
 * Enregistre un échange de marque, ou rétablit un échange ouvert : si le client rapporte la
 * marque que nous lui avions remise (`given`) et reçoit sa marque d'origine (`received`),
 * la ligne rembourse l'écart ouvert au lieu d'en créer un nouveau. À appeler dans la
 * transaction de la vente.
 */
async function recordBrandSwap(input: {
  saleId: number;
  date: string;
  customer?: Customer;
  customerName: string;
  /** Produit remis au client dans cette vente. */
  givenProductId: number;
  /** Produit du vide rapporté dans cette vente. */
  receivedProductId: number;
  qty: number;
}): Promise<void> {
  let remaining = input.qty;
  // Rétablissement : un écart ouvert où le client avait reçu la marque qu'il rapporte
  // aujourd'hui, et dont la marque d'origine est celle qu'on lui remet aujourd'hui.
  const open = (await db.brandSwaps.toArray())
    .filter(
      (swap) =>
        !swap.voidedAt &&
        !swap.closedAt &&
        swap.settledQty < swap.qty &&
        swap.givenProductId === input.receivedProductId &&
        swap.receivedProductId === input.givenProductId &&
        sameSwapCustomer(swap, input.customer?.id, input.customerName),
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.id! - b.id!);
  for (const swap of open) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, swap.qty - swap.settledQty);
    await db.brandSwaps.update(swap.id!, {
      settledQty: swap.settledQty + take,
      settlements: [...(swap.settlements ?? []), { saleId: input.saleId, qty: take }],
    });
    remaining -= take;
  }
  if (remaining > 0) {
    await db.brandSwaps.add({
      date: input.date,
      saleId: input.saleId,
      customerId: input.customer?.id,
      customerName: input.customer?.name ?? (input.customerName || undefined),
      givenProductId: input.givenProductId,
      receivedProductId: input.receivedProductId,
      qty: remaining,
      settledQty: 0,
    });
  }
}

/** Échanges de marque à rétablir (ouverts), avec libellés prêts à afficher. */
export async function loadBrandSwaps(options: { includeClosed?: boolean } = {}): Promise<BrandSwapRow[]> {
  const [swaps, products, brands, customers] = await Promise.all([
    db.brandSwaps.toArray(),
    db.products.toArray(),
    db.brands.toArray(),
    db.customers.toArray(),
  ]);
  const brandName = new Map(brands.map((b) => [b.id!, b.name]));
  const productLabel = new Map(
    products.map((p) => [p.id!, `${p.brandId != null ? (brandName.get(p.brandId) ?? '—') : '—'} ${p.name}`.trim()]),
  );
  const customerName = new Map(customers.map((c) => [c.id!, c.name]));
  return swaps
    .filter((swap) => !swap.voidedAt)
    .map((swap) => ({
      ...swap,
      customerLabel:
        (swap.customerId != null ? customerName.get(swap.customerId) : undefined) ??
        swap.customerName ??
        'Client de passage',
      givenLabel: productLabel.get(swap.givenProductId) ?? '—',
      receivedLabel: productLabel.get(swap.receivedProductId) ?? '—',
      open: swap.closedAt ? 0 : swap.qty - swap.settledQty,
    }))
    .filter((row) => options.includeClosed || row.open > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Clôture à la main un échange de marque (rétabli hors de l'application, abandonné…). */
export async function closeBrandSwap(
  id: number,
  input: { reason: string; closedBy?: string; actorRole?: UserRole },
): Promise<void> {
  assertRoleCan(input.actorRole, 'customer.manage');
  const reason = input.reason.trim();
  if (reason.length < 3) throw new Error('Indiquez un motif (3 caractères minimum).');
  await db.transaction('rw', [db.brandSwaps, db.auditLog], async () => {
    const swap = await db.brandSwaps.get(id);
    if (!swap || swap.voidedAt) throw new Error('Échange de marque introuvable.');
    if (swap.closedAt || swap.settledQty >= swap.qty) throw new Error('Cet échange est déjà rétabli.');
    const now = new Date().toISOString();
    await db.brandSwaps.update(id, { closedAt: now, closedBy: input.closedBy, closeReason: reason });
    await db.auditLog.add({
      at: now,
      userName: input.closedBy,
      action: 'brand_swap_close',
      entity: 'brandSwap',
      entityId: id,
      reason,
      summary: `Échange de marque clôturé à la main (${swap.qty - swap.settledQty} restant)`,
    });
  });
}

/* -------------------------------------------------------------------------- */
/*                            Livraisons à domicile                           */
/* -------------------------------------------------------------------------- */

/** Quantité de bouteilles pleines déjà réservée par des livraisons en attente. */
export async function loadReservedStock(
  excludeDeliveryId?: number,
  warehouseId?: number,
): Promise<Map<number, number>> {
  const pending = await db.deliveries.where('status').equals('pending').toArray();
  const reserved = new Map<number, number>();
  for (const delivery of pending) {
    if (delivery.id === excludeDeliveryId) continue;
    if (warehouseId !== undefined && delivery.warehouseId !== warehouseId) continue;
    for (const item of delivery.items) {
      reserved.set(item.productId, (reserved.get(item.productId) ?? 0) + item.qty);
    }
  }
  return reserved;
}

export interface SaveDeliveryInput {
  date?: string;
  slot?: DeliverySlot;
  customerId?: number;
  customerName?: string;
  phone?: string;
  area?: string;
  address?: string;
  landmark?: string;
  note?: string;
  mode: SaleMode;
  paymentMode?: PaymentMode;
  paymentTiming?: DeliveryPaymentTiming;
  fee?: number;
  driverId?: number;
  items: { productId: number; qty: number; unitPrice?: number; priceTier?: PriceTier }[];
  createdBy?: string;
  labels?: StoreLabels;
  /** Dépôt qui prépare la commande (dépôt actif par défaut) */
  warehouseId?: number;
}

/**
 * Crée une commande de livraison. Le stock est réservé mais pas encore sorti ;
 * la vente réelle (stock, caisse ou crédit) sera créée à la validation.
 */
export async function saveDelivery(input: SaveDeliveryInput): Promise<number> {
  assertRoleCan(undefined, 'delivery.manage');
  if (input.paymentMode === 'credit') assertRoleCan(undefined, 'credit.use');
  const labels = input.labels ?? DEFAULT_LABELS;
  const consolidated = new Map<number, number>();
  for (const line of input.items) {
    const qty = Math.round(line.qty);
    if (Number.isFinite(qty) && qty > 0) {
      consolidated.set(line.productId, (consolidated.get(line.productId) ?? 0) + qty);
    }
  }
  if (consolidated.size === 0) {
    throw new Error(`Ajoutez au moins une ${labels.bottle.toLowerCase()} à la ${labels.delivery.toLowerCase()}.`);
  }

  const paymentMode: PaymentMode = input.paymentMode ?? 'cash';
  if (paymentMode === 'credit' && !input.customerId) {
    throw new Error(
      `Choisissez un client : ${labels.delivery.toLowerCase()} à ${labels.credit.toLowerCase()}.`,
    );
  }

  const customer = input.customerId ? await db.customers.get(input.customerId) : undefined;
  const customerName = customer?.name ?? input.customerName?.trim() ?? '';
  if (!customerName) throw new Error('Indiquez le nom du client.');
  if (paymentMode === 'credit' && customer?.creditBlocked) {
    throw new Error(
      `${labels.credit} non autorisé pour ${customer.name} : un gérant doit d’abord l’ouvrir sur sa fiche.`,
    );
  }

  const date = input.date ?? new Date().toISOString();
  const createdAt = new Date().toISOString();
  await assertDayOpen(date);
  const warehouseId = input.warehouseId ?? (await resolveActiveWarehouseId());

  // B3 : stock, réservations et numérotation sont lus dans la même transaction que l'écriture.
  return db.transaction(
    'rw',
    [db.deliveries, db.settings, db.cashMovements, db.products, db.stockMovements, db.customerPrices, db.users],
    async () => {
      const products = await db.products.toArray();
      const byId = new Map(products.map((product) => [product.id!, product]));
      const reserved = await loadReservedStock(undefined, warehouseId);
      const stock = new Map<number, number>();
      for (const [productId, totals] of await stockTotalsFor(warehouseId)) stock.set(productId, totals.full);
      const customPrices = customer?.id ? await loadCustomerPriceMap(customer.id) : new Map<number, number>();
      const overridePrices = new Map<number, number>();
      const requestedTiers = new Map<number, PriceTier>();
      for (const line of input.items) {
        if (line.unitPrice !== undefined && Number.isFinite(line.unitPrice) && line.unitPrice > 0) {
          overridePrices.set(line.productId, Math.round(line.unitPrice));
        }
        if (line.priceTier) requestedTiers.set(line.productId, line.priceTier);
      }

      const items: DeliveryItem[] = [];
      let itemsTotal = 0;
      for (const [productId, qty] of consolidated) {
        const product = byId.get(productId);
        if (!product) throw new Error('Produit introuvable.');
        const available = (stock.get(productId) ?? 0) - (reserved.get(productId) ?? 0);
        if (available < qty) {
          throw new Error(
            `Stock insuffisant pour ${product.name} : ${Math.max(0, available)} ${labels.fullBottles.toLowerCase()} disponible(s)` +
              ((reserved.get(productId) ?? 0) > 0 ? ' hors livraisons en attente.' : '.'),
          );
        }
        const resolved = priceFor(product, {
          priceLevel: customer?.priceLevel,
          customPrice: customPrices.get(productId),
          qty,
        });
        const unitPrice = overridePrices.get(productId) ?? resolved.unitPrice;
        assertPriceAllowed(product, unitPrice, {
          priceLevel: customer?.priceLevel,
          customPrice: customPrices.get(productId),
          qty,
        });
        const priceTier: PriceTier = overridePrices.has(productId)
          ? (requestedTiers.get(productId) ?? 'custom')
          : resolved.tier;
        const unitDeposit =
          input.mode === 'with_bottle' && product.kind !== 'accessory' ? product.depositPrice : 0;
        items.push({
          productId,
          qty,
          unitPrice,
          unitDeposit,
          unitCost: product.purchasePrice,
          priceTier,
        });
        itemsTotal += (unitPrice + unitDeposit) * qty;
      }

      const fee = Math.max(0, Math.round(input.fee ?? 0));
      const total = itemsTotal + fee;
      const paymentTiming: DeliveryPaymentTiming =
        paymentMode === 'credit' ? 'delivery' : (input.paymentTiming ?? 'delivery');
      const prepaid = paymentTiming === 'order' ? total : 0;

      let driverName: string | undefined;
      if (input.driverId) {
        driverName = (await db.users.get(input.driverId))?.name;
      }

      const number = await nextDocNumber('delivery', date);
      const id = (await db.deliveries.add({
        number,
        date,
        slot: input.slot ?? 'any',
        status: 'pending',
        customerId: customer?.id,
        customerName,
        warehouseId,
        phone: input.phone?.trim() || customer?.phone,
        area: input.area?.trim() || customer?.area,
        address: input.address?.trim() || customer?.address,
        landmark: input.landmark?.trim() || customer?.landmark,
        note: input.note?.trim() || undefined,
        mode: input.mode,
        paymentMode,
        paymentTiming,
        items,
        fee,
        total,
        driverId: input.driverId,
        driverName,
        prepaid,
        createdBy: input.createdBy,
        createdAt,
      }))!;

      if (prepaid > 0) {
        await db.cashMovements.add({
          date,
          type: 'delivery_prepayment',
          amount: prepaid,
          label: `Acompte ${labels.delivery.toLowerCase()} ${number} — ${customerName}`,
          ref: `delivery:${id}`,
          createdBy: input.createdBy,
          createdAt,
        });
      }
      return id;
    },
  );
}

/** Modifie l'affectation ou le créneau d'une livraison encore en attente. */
export async function updateDelivery(
  id: number,
  values: { driverId?: number | null; date?: string; slot?: DeliverySlot; note?: string },
): Promise<void> {
  assertRoleCan(undefined, 'delivery.manage');
  const delivery = await db.deliveries.get(id);
  if (!delivery) throw new Error('Livraison introuvable.');
  if (delivery.status !== 'pending') {
    throw new Error('Seule une livraison en attente peut être modifiée.');
  }
  const patch: Partial<Delivery> = {};
  if (values.driverId !== undefined) {
    if (values.driverId === null) {
      patch.driverId = undefined;
      patch.driverName = undefined;
    } else {
      const user = await db.users.get(values.driverId);
      if (!user) throw new Error('Livreur introuvable.');
      patch.driverId = user.id;
      patch.driverName = user.name;
    }
  }
  if (values.date !== undefined) patch.date = values.date;
  if (values.slot !== undefined) patch.slot = values.slot;
  if (values.note !== undefined) patch.note = values.note.trim() || undefined;
  await db.deliveries.update(id, patch);
}

/**
 * Valide la livraison : crée la vente réelle (stock, caisse ou crédit),
 * puis marque la commande comme livrée.
 */
export async function validateDelivery(
  id: number,
  options: { createdBy?: string; labels?: StoreLabels; date?: string; actorRole?: UserRole } = {},
): Promise<number> {
  assertRoleCan(options.actorRole, 'delivery.deliver');
  const date = options.date ?? new Date().toISOString();
  // Un rejeu sur une livraison déjà validée renvoie sa vente, même journée clôturée.
  const known = await db.deliveries.get(id);
  if (known?.status === 'delivered' && known.saleId) return known.saleId;
  // Refus avant d'ouvrir la transaction (règle du projet : assertDayOpen d'abord).
  await assertDayOpen(date);

  // B4 : relecture, vente et marquage « livrée » dans une seule transaction. Si une étape
  // échoue, rien n'est écrit ; deux validations simultanées ne créent qu'une vente.
  return db.transaction(
    'rw',
    [
      db.deliveries,
      db.sales,
      db.saleItems,
      db.products,
      db.stockMovements,
      db.cashMovements,
      db.customers,
      db.customerPrices,
      db.creditMovements,
      db.settings,
      db.users,
      db.warehouses,
      db.dayClosures,
      // `saveSale` relit les périodes comptables closes : sans cette table la validation échoue.
      db.cashPeriods,
      db.brandSwaps,
    ],
    async () => {
      const delivery = await db.deliveries.get(id);
      if (!delivery) throw new Error('Livraison introuvable.');
      if (delivery.status === 'delivered') {
        if (delivery.saleId) return delivery.saleId;
        throw new Error('Cette livraison est déjà validée.');
      }
      if (delivery.status !== 'pending') {
        throw new Error('Cette livraison a été annulée.');
      }
      // Un livreur ne confirme que les livraisons qui lui sont affectées.
      const actorId = getActorUserId();
      if ((options.actorRole ?? getActorRole()) === 'driver' && actorId !== undefined && delivery.driverId !== actorId) {
        throw new Error('Cette livraison est affectée à un autre livreur.');
      }

      // Idempotence : une vente a peut-être déjà été créée pour cette livraison.
      const existing = await db.sales.where('deliveryId').equals(id).first();
      if (existing) {
        await db.deliveries.update(id, { status: 'delivered', saleId: existing.id });
        return existing.id!;
      }

      const saleId = await writeSale({
        mode: delivery.mode,
        paymentMode: delivery.paymentMode,
        customerId: delivery.customerId,
        customer: delivery.customerName,
        notes: delivery.number ? `${options.labels?.delivery ?? DEFAULT_LABELS.delivery} ${delivery.number}` : undefined,
        lines: delivery.items.map((item) => ({
          productId: item.productId,
          qty: item.qty,
          unitPrice: item.unitPrice,
          priceTier: item.priceTier,
        })),
        date,
        createdBy: options.createdBy,
        labels: options.labels,
        deliveryFee: delivery.fee,
        deliveryId: id,
        skipCash: delivery.paymentMode === 'cash',
        excludeDeliveryId: id,
        warehouseId: delivery.warehouseId,
      }, false);

      const sale = await db.sales.get(saleId);
      const collectedCash =
        delivery.paymentMode === 'cash' && delivery.paymentTiming === 'delivery'
          ? (sale?.total ?? delivery.total)
          : 0;

      await db.deliveries.update(id, {
        status: 'delivered',
        saleId,
        total: sale?.total ?? delivery.total,
        collectedCash,
        deliveredAt: date,
        deliveredBy: options.createdBy,
      });
      return saleId;
    },
  );
}

/**
 * Annule une livraison en attente. Un acompte déjà encaissé est remboursé
 * par une sortie de caisse tracée.
 */
export async function cancelDelivery(
  id: number,
  options: { reason?: string; status?: Extract<DeliveryStatus, 'failed' | 'cancelled'>; createdBy?: string } = {},
): Promise<void> {
  assertRoleCan(undefined, 'delivery.manage');
  const now = new Date().toISOString();
  await assertDayOpen(now);
  const status = options.status ?? 'cancelled';

  await db.transaction('rw', db.deliveries, db.cashMovements, db.settings, async () => {
    const delivery = await db.deliveries.get(id);
    if (!delivery) throw new Error('Livraison introuvable.');
    if (delivery.status !== 'pending') {
      throw new Error('Seule une livraison en attente peut être annulée.');
    }
    if (delivery.prepaid > 0) {
      await assertWalletCovers(undefined, delivery.prepaid, now);
      await db.cashMovements.add({
        date: now,
        type: 'delivery_prepayment',
        amount: -delivery.prepaid,
        label: `Remboursement acompte ${delivery.number ?? ''} — ${delivery.customerName}`.trim(),
        ref: `delivery:${id}`,
        createdBy: options.createdBy,
        createdAt: now,
      });
    }
    await db.deliveries.update(id, {
      status,
      prepaid: 0,
      failedReason: options.reason?.trim() || undefined,
    });
  });
}

/** Espèces encaissées par livreur et pas encore remises au dépôt. */
export async function loadDriverCash(): Promise<DriverCash[]> {
  const rows = await db.deliveries
    .where('status')
    .equals('delivered')
    .filter(
      (delivery) =>
        delivery.paymentMode === 'cash' &&
        delivery.paymentTiming === 'delivery' &&
        !delivery.settledAt &&
        (delivery.collectedCash ?? 0) > 0,
    )
    .toArray();

  const grouped = new Map<string, DriverCash>();
  for (const row of rows) {
    const key = row.driverId ? `id:${row.driverId}` : 'none';
    const current = grouped.get(key) ?? {
      driverId: row.driverId,
      driverName: row.driverName ?? 'Non affecté',
      count: 0,
      amount: 0,
    };
    current.count += 1;
    current.amount += row.collectedCash ?? 0;
    grouped.set(key, current);
  }
  return [...grouped.values()].sort((a, b) => b.amount - a.amount);
}

/** Enregistre la remise de caisse d'un livreur et solde ses livraisons. */
export async function settleDriverCash(input: {
  driverId?: number;
  counted: number;
  note?: string;
  createdBy?: string;
  labels?: StoreLabels;
  actorRole?: UserRole;
}): Promise<number> {
  assertRoleCan(input.actorRole, 'delivery.settle');
  if (input.counted < 0) throw new Error('Le montant compté ne peut pas être négatif.');
  const now = new Date().toISOString();
  await assertDayOpen(now);

  // Tout est relu dans la transaction : un double clic ne peut pas créer deux
  // remises, car les livraisons sont marquées soldées par la première.
  return db.transaction('rw', [db.deliveries, db.deliverySettlements, db.cashMovements, db.expenses], async () => {
    const rows = await db.deliveries
      .where('status')
      .equals('delivered')
      .filter(
        (delivery) =>
          delivery.paymentMode === 'cash' &&
          delivery.paymentTiming === 'delivery' &&
          !delivery.settledAt &&
          (delivery.collectedCash ?? 0) > 0 &&
          (delivery.driverId ?? null) === (input.driverId ?? null),
      )
      .toArray();
    if (rows.length === 0) {
      throw new Error('Aucune remise de caisse à enregistrer pour ce livreur.');
    }
    const expected = rows.reduce((sum, row) => sum + (row.collectedCash ?? 0), 0);
    const driverName =
      rows.find((row) => row.driverName)?.driverName ??
      (input.driverId ? (await db.users.get(input.driverId))?.name : undefined) ??
      '—';

    const id = (await db.deliverySettlements.add({
      date: now,
      driverId: input.driverId,
      driverName,
      expected,
      counted: input.counted,
      difference: input.counted - expected,
      count: rows.length,
      note: input.note?.trim() || undefined,
      createdBy: input.createdBy,
      createdAt: now,
    }))!;
    // B7 : un manquant n'est plus perdu. La remise entre en caisse pour le montant attendu,
    // puis le manquant en sort comme dépense tracée : la caisse reste égale au montant compté
    // et le résultat net porte la perte. Un excédent entre simplement en caisse.
    const shortfall = Math.max(0, expected - input.counted);
    const cashIn = shortfall > 0 ? expected : input.counted;
    if (cashIn > 0) {
      await db.cashMovements.add({
        date: now,
        type: 'cash_in',
        amount: cashIn,
        label: `Remise livreur ${driverName} — ${rows.length} livraison(s)`,
        ref: `delivery-settlement:${id}`,
        createdBy: input.createdBy,
        createdAt: now,
      });
    }
    if (shortfall > 0) {
      const category = (input.labels ?? DEFAULT_LABELS).driverShortfall;
      const expenseId = (await db.expenses.add({
        date: now,
        category,
        amount: shortfall,
        note: `Remise ${driverName} : attendu ${expected}, compté ${input.counted}${
          input.note?.trim() ? ` · ${input.note.trim()}` : ''
        }`,
        createdBy: input.createdBy,
        createdAt: now,
      }))!;
      await db.cashMovements.add({
        date: now,
        type: 'expense',
        amount: -shortfall,
        label: `${(input.labels ?? DEFAULT_LABELS).expense} · ${category}`,
        ref: `expense:${expenseId}`,
        createdBy: input.createdBy,
        createdAt: now,
      });
    }
    for (const row of rows) {
      await db.deliveries.update(row.id!, {
        settledAt: now,
        settledBy: input.createdBy,
      });
    }
    return id;
  });
}

export async function loadDeliveries(): Promise<Delivery[]> {
  const rows = await db.deliveries.toArray();
  return rows.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

export async function loadDeliverySettlements(): Promise<DeliverySettlement[]> {
  const rows = await db.deliverySettlements.toArray();
  return rows.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

/* -------------------------------------------------------------------------- */
/*                              Approvisionnement                             */
/* -------------------------------------------------------------------------- */

export interface SavePurchaseInput {
  supplierId: number;
  paymentMode?: PurchasePaymentMode;
  /** Mode de paiement d'un achat comptant (espèces par défaut, ou mobile money activé) */
  paymentMethod?: string;
  paymentRef?: string;
  notes?: string;
  lines: PurchaseLineInput[];
  date?: string;
  createdBy?: string;
  labels?: StoreLabels;
  /** Dépôt qui reçoit la marchandise (dépôt actif par défaut) */
  warehouseId?: number;
}

export async function savePurchase(input: SavePurchaseInput): Promise<number> {
  assertRoleCan(undefined, 'purchase.manage');
  const labels = input.labels ?? DEFAULT_LABELS;
  const lines = input.lines
    .map((line) => ({
      ...line,
      qty: Math.round(line.qty),
      emptiesReturned: Math.max(0, Math.round(line.emptiesReturned)),
      unitCost: Math.round(line.unitCost),
    }))
    .filter(
      (line) =>
        Number.isFinite(line.qty) &&
        line.qty > 0 &&
        Number.isFinite(line.unitCost) &&
        line.unitCost >= 0,
    );
  if (lines.length === 0)
    throw new Error(`Ajoutez au moins une ligne : ${labels.purchase.toLowerCase()}.`);
  const supplier = await db.suppliers.get(input.supplierId);
  if (!supplier) throw new Error('Choisissez un fournisseur.');
  const paymentMode: PurchasePaymentMode = input.paymentMode ?? 'cash';
  const payMethod =
    paymentMode === 'cash' ? await resolvePaymentMethod(input.paymentMethod, input.paymentRef) : undefined;

  const date = input.date ?? new Date().toISOString();
  const createdAt = new Date().toISOString();
  await assertDayOpen(date);
  const warehouseId = input.warehouseId ?? (await resolveActiveWarehouseId());

  return db.transaction(
    'rw',
    [db.purchases, db.purchaseItems, db.products, db.stockMovements, db.cashMovements, db.settings],
    async () => {
      let total = 0;
      const emptiesByProduct = new Map<number, number>();
      const products = new Map<number, Product>();

      for (const line of lines) {
        const product = await db.products.get(line.productId);
        if (!product) throw new Error('Produit introuvable.');
        products.set(product.id!, product);
        total += line.qty * line.unitCost;
        if (line.emptiesReturned > 0) {
          emptiesByProduct.set(
            line.productId,
            (emptiesByProduct.get(line.productId) ?? 0) + line.emptiesReturned,
          );
        }
      }

      const emptiesNow = await stockTotalsFor(warehouseId);
      for (const [productId, empties] of emptiesByProduct) {
        const available = emptiesNow.get(productId)?.empty ?? 0;
        if (empties > available) {
          const name = products.get(productId)?.name ?? 'Produit';
          throw new Error(
            `Impossible de rendre ${empties} ${labels.emptyBottles.toLowerCase()} de ${name} au ${labels.supplier.toLowerCase()} : seulement ${Math.max(0, available)} en stock.`,
          );
        }
      }

      const number = await nextDocNumber('purchase', date);
      const purchaseId = (await db.purchases.add({
        number,
        date,
        supplierId: input.supplierId,
        total,
        paymentMode,
        paymentMethod: payMethod && payMethod.code !== CASH_METHOD ? payMethod.code : undefined,
        notes: input.notes?.trim() || undefined,
        createdBy: input.createdBy,
        createdAt,
      }))!;

      for (const line of lines) {
        const product = products.get(line.productId)!;
        await db.purchaseItems.add({
          purchaseId,
          productId: line.productId,
          qty: line.qty,
          unitCost: line.unitCost,
          emptiesReturned: line.emptiesReturned,
        });
        await db.stockMovements.add({
          date,
          productId: line.productId,
          fullDelta: line.qty,
          emptyDelta: -line.emptiesReturned,
          type: 'purchase',
          ref: `purchase:${purchaseId}`,
          note: `${labels.purchase} ${number} · ${supplier.name}`,
          warehouseId,
          createdBy: input.createdBy,
          createdAt,
        });
        // M4 : le coût d'une bouteille est le coût moyen pondéré (stock existant à l'ancien coût +
        // arrivage à son prix), pas le dernier prix payé. Le dernier prix reste mémorisé pour pré-remplir
        // le prochain approvisionnement.
        const stockBefore = Math.max(0, ((await stockFullByProduct()).get(line.productId) ?? 0) - line.qty);
        const currentCost = (await db.products.get(line.productId))?.purchasePrice ?? product.purchasePrice;
        const averageCost =
          stockBefore > 0
            ? Math.round((stockBefore * currentCost + line.qty * line.unitCost) / (stockBefore + line.qty))
            : line.unitCost;
        if (averageCost !== currentCost || line.unitCost !== product.lastPurchasePrice) {
          await db.products.update(line.productId, { purchasePrice: averageCost, lastPurchasePrice: line.unitCost });
        }
      }

      if (paymentMode === 'cash') {
        await assertWalletCovers(payMethod?.code, total, date);
        await db.cashMovements.add({
          date,
          type: 'purchase',
          amount: -total,
          label: `${labels.purchase} ${number} · ${supplier.name} — ${lines.length} ligne(s)`,
          ref: `purchase:${purchaseId}`,
          method: payMethod && payMethod.code !== CASH_METHOD ? payMethod.code : undefined,
          reference: payMethod?.reference,
          createdBy: input.createdBy,
          createdAt,
        });
      }

      return purchaseId;
    },
  );
}

/* -------------------------------------------------------------------------- */
/*                        Reprises de vides & opérations                      */
/* -------------------------------------------------------------------------- */

export interface SaveEmptyReturnInput {
  productId: number;
  qty: number;
  depositRefund: number;
  customer?: string;
  customerId?: number;
  date?: string;
  createdBy?: string;
  labels?: StoreLabels;
  /** Remarque libre (facultative), conservée dans le journal quand il n'y a pas de client */
  note?: string;
}

export async function saveEmptyReturn(input: SaveEmptyReturnInput): Promise<number> {
  assertRoleCan(undefined, 'emptyReturn.create');
  const labels = input.labels ?? DEFAULT_LABELS;
  if (!Number.isFinite(input.qty) || input.qty <= 0) {
    throw new Error('Indiquez une quantité supérieure à zéro.');
  }
  const qty = Math.round(input.qty);
  const depositRefund = Math.max(0, Math.round(input.depositRefund) || 0);
  const product = await db.products.get(input.productId);
  if (!product) throw new Error('Produit introuvable.');
  const date = input.date ?? new Date().toISOString();
  const createdAt = new Date().toISOString();
  await assertDayOpen(date);
  const warehouseId = await resolveActiveWarehouseId();

  // Remboursement de consigne : jamais plus que ce que le client détient réellement (S9, B13).
  // Appelé dans la transaction : deux envois simultanés ne remboursent pas deux fois.
  const assertRefundAllowed = async () => {
    if (depositRefund <= 0) return;
    if (input.customerId) {
      const holdings = await loadCustomerHoldings(input.customerId);
      const held = holdings.rows.find((row) => row.productId === input.productId);
      if (!held || held.qty < qty) {
        throw new Error(
          `Ce client ne détient que ${Math.max(0, held?.qty ?? 0)} ${labels.bottle.toLowerCase()}(s) de ce produit : ` +
            `impossible de rembourser ${qty}. Enregistrez la reprise sans remboursement ou sans client.`,
        );
      }
      // Au prorata : la consigne détenue par bouteille, pas le total de toutes les bouteilles.
      const ceiling = Math.round((held.depositValue / held.qty) * qty);
      if (depositRefund > ceiling + 0.5) {
        throw new Error(
          `Le remboursement dépasse la ${labels.deposit.toLowerCase()} détenue par ce client pour ${qty} ` +
            `${labels.bottle.toLowerCase()}(s) (${ceiling.toLocaleString('fr-FR')} FCFA).`,
        );
      }
    } else if (depositRefund > qty * product.depositPrice + 0.5) {
      throw new Error(
        `Le remboursement dépasse la ${labels.deposit.toLowerCase()} de ${qty} ${labels.bottle.toLowerCase()}(s) ` +
          `(${(qty * product.depositPrice).toLocaleString('fr-FR')} FCFA).`,
      );
    }
  };

  return db.transaction(
    'rw',
    [db.emptyReturns, db.stockMovements, db.cashMovements, db.creditMovements, db.customers, db.settings, db.auditLog, db.sales, db.saleItems, db.products],
    async () => {
      await assertRefundAllowed();
      const customer = input.customerId ? await db.customers.get(input.customerId) : undefined;
      const customerName = customer?.name ?? input.customer?.trim() ?? '';
      const id = (await db.emptyReturns.add({
        date,
        productId: input.productId,
        qty,
        depositRefund,
        customer: customerName || undefined,
        customerId: customer?.id,
        createdBy: input.createdBy,
        createdAt,
      }))!;
      await db.stockMovements.add({
        date,
        productId: input.productId,
        fullDelta: 0,
        emptyDelta: qty,
        type: 'empty_return',
        ref: `empty:${id}`,
        note: labels.emptyReturn,
        warehouseId,
        createdBy: input.createdBy,
        createdAt,
      });

      let cashRefund = depositRefund;
      // Si le client a une dette, la consigne est d'abord imputée sur son crédit.
      if (depositRefund > 0 && customer) {
        const movements = await db.creditMovements
          .where('customerId')
          .equals(customer.id!)
          .toArray();
        const balance = movements.reduce((sum, movement) => sum + movement.amount, 0);
        const applied = Math.min(depositRefund, Math.max(0, balance));
        if (applied > 0) {
          await db.creditMovements.add({
            date,
            customerId: customer.id!,
            type: 'consigne_refund',
            amount: -applied,
            label: `${labels.deposit} · imputation — ${product.name}`,
            ref: `empty:${id}`,
            createdBy: input.createdBy,
            createdAt,
          });
          cashRefund -= applied;
        }
      }

      if (cashRefund > 0) {
        await assertWalletCovers(undefined, cashRefund, date);
        await db.cashMovements.add({
          date,
          type: 'empty_return',
          amount: -cashRefund,
          label: `${labels.deposit} · remboursement — ${product.name}`,
          ref: `empty:${id}`,
          createdBy: input.createdBy,
          createdAt,
        });
      }
      // M9 : sans client, la reprise reste libre (plafonnée à quantité × consigne) mais tracée :
      // chaque remboursement de consigne sans client laisse une ligne au journal, avec son auteur.
      if (depositRefund > 0 && !customer) {
        await db.auditLog.add({
          at: createdAt,
          userName: input.createdBy,
          action: 'anonymous_refund',
          entity: 'emptyReturn',
          entityId: id,
          ref: `empty:${id}`,
          reason: input.note?.trim() || undefined,
          summary: `${labels.deposit} remboursée sans client : ${depositRefund.toLocaleString('fr-FR')} FCFA pour ${qty} ${labels.bottle.toLowerCase()}(s) — ${product.name}`,
        });
      }
      return id;
    },
  );
}

export interface SaveAdjustmentInput {
  productId: number;
  fullDelta: number;
  emptyDelta: number;
  reason: string;
  date?: string;
  createdBy?: string;
  /** Dépôt ajusté (dépôt actif par défaut) */
  warehouseId?: number;
  /** Rôle de l'appelant (garde S13) */
  actorRole?: UserRole;
}

export async function saveAdjustment(input: SaveAdjustmentInput): Promise<number> {
  assertRoleCan(input.actorRole, 'stock.adjust');
  const fullDelta = Math.round(input.fullDelta);
  const emptyDelta = Math.round(input.emptyDelta);
  if (!Number.isFinite(fullDelta) || !Number.isFinite(emptyDelta)) {
    throw new Error('Indiquez des quantités valides.');
  }
  if (fullDelta === 0 && emptyDelta === 0) {
    throw new Error('Aucun écart à enregistrer.');
  }
  const date = input.date ?? new Date().toISOString();
  const createdAt = new Date().toISOString();
  await assertDayOpen(date);
  const warehouseId = input.warehouseId ?? (await resolveActiveWarehouseId());
  // B35 : un ajustement ne peut jamais ramener un stock sous zéro.
  return db.transaction('rw', db.adjustments, db.stockMovements, async () => {
    const current = await getProductStock(input.productId, warehouseId);
    if (current.full + fullDelta < 0 || current.empty + emptyDelta < 0) {
      throw new Error('Cet ajustement rendrait le stock négatif : vérifiez les quantités comptées.');
    }
    const id = (await db.adjustments.add({
      date,
      productId: input.productId,
      fullDelta,
      emptyDelta,
      reason: input.reason,
      warehouseId,
      createdBy: input.createdBy,
      createdAt,
    }))!;
    await db.stockMovements.add({
      date,
      productId: input.productId,
      fullDelta,
      emptyDelta,
      type: 'adjustment',
      ref: `adjust:${id}`,
      note: input.reason,
      warehouseId,
      createdBy: input.createdBy,
      createdAt,
    });
    return id;
  });
}

/* -------------------------------------------------------------------------- */
/*                            Inventaire tournant                             */
/* -------------------------------------------------------------------------- */

export interface InventoryCountInput {
  productId: number;
  /** Absent ou invalide = non compté. */
  countedFull?: number;
  countedEmpty?: number;
}

/** Quantité comptée valide (entier ≥ 0) ou `undefined` si non comptée. */
function normalizeCount(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.max(0, n) : undefined;
}

/** Écart de valorisation d'une ligne : pleines au prix d'achat, vides à la consigne. */
export function inventoryLineValue(line: InventoryLine): number {
  if (line.countedFull === undefined || line.countedEmpty === undefined) return 0;
  return (
    (line.countedFull - line.expectedFull) * line.purchasePrice +
    (line.countedEmpty - line.expectedEmpty) * line.depositPrice
  );
}

/**
 * Ouvre une feuille de comptage : photographie le stock théorique de chaque
 * produit actif. Les quantités comptées peuvent être saisies immédiatement ou
 * plus tard (brouillon modifiable).
 */
export async function createInventory(input: {
  date?: string;
  note?: string;
  lines?: InventoryCountInput[];
  createdBy?: string;
  warehouseId?: number;
}): Promise<number> {
  assertRoleCan(undefined, 'stock.adjust');
  const date = input.date ?? new Date().toISOString();
  await assertDayOpen(date);
  const warehouseId = input.warehouseId ?? (await resolveActiveWarehouseId());
  const stock = (await loadStock(warehouseId)).filter((row) => row.active);
  if (stock.length === 0) throw new Error('Aucun produit actif à compter.');
  const counts = new Map((input.lines ?? []).map((line) => [line.productId, line]));
  const createdAt = new Date().toISOString();
  const markerNow = await lastStockMovementId();
  const lines: InventoryLine[] = stock.map((row) => {
    const count = counts.get(row.id!);
    const counted = normalizeCount(count?.countedFull) !== undefined && normalizeCount(count?.countedEmpty) !== undefined;
    return {
      ...(counted ? { countedAtMovementId: markerNow } : {}),
      productId: row.id!,
      productName: row.name,
      brandName: row.brandName,
      expectedFull: row.full,
      expectedEmpty: row.empty,
      countedFull: normalizeCount(count?.countedFull),
      countedEmpty: normalizeCount(count?.countedEmpty),
      purchasePrice: row.purchasePrice,
      depositPrice: row.depositPrice,
    };
  });
  return db.transaction('rw', [db.inventories, db.settings], async () => {
    const number = await nextDocNumber('inventory', date);
    return (await db.inventories.add({
      number,
      date,
      status: 'draft',
      warehouseId,
      lines,
      note: input.note?.trim() || undefined,
      createdBy: input.createdBy,
      createdAt,
    }))!;
  });
}

/** Identifiant du dernier mouvement de stock (repère « à ce moment-là » d'un comptage). */
async function lastStockMovementId(): Promise<number> {
  const last = await db.stockMovements.orderBy(':id').last();
  return last?.id ?? 0;
}

/** Enregistre les quantités comptées d'un brouillon (refusé une fois clôturé). */
export async function updateInventoryCounts(
  id: number,
  counts: InventoryCountInput[],
): Promise<void> {
  assertRoleCan(undefined, 'stock.adjust');
  const inventory = await db.inventories.get(id);
  if (!inventory) throw new Error('Inventaire introuvable.');
  if (inventory.status === 'closed') {
    throw new Error('Cet inventaire est clôturé : les quantités ne sont plus modifiables.');
  }
  const byProduct = new Map(counts.map((count) => [count.productId, count]));
  const markerNow = await lastStockMovementId();
  const lines = inventory.lines.map((line) => {
    const count = byProduct.get(line.productId);
    if (!count) return line;
    const countedFull = normalizeCount(count.countedFull);
    const countedEmpty = normalizeCount(count.countedEmpty);
    const unchanged = countedFull === line.countedFull && countedEmpty === line.countedEmpty;
    const complete = countedFull !== undefined && countedEmpty !== undefined;
    return {
      ...line,
      countedFull,
      countedEmpty,
      // Le comptage est daté de son enregistrement ; une ligne inchangée garde sa date.
      countedAtMovementId: !complete ? undefined : unchanged && line.countedAtMovementId !== undefined ? line.countedAtMovementId : markerNow,
    };
  });
  await db.inventories.update(id, { lines });
}

/**
 * Clôture l'inventaire : recalcule le théorique courant, écrit un ajustement
 * motivé par produit en écart et fige la feuille. La journée doit être ouverte.
 */
export async function closeInventory(
  id: number,
  options: { createdBy?: string; actorRole?: UserRole } = {},
): Promise<void> {
  assertRoleCan(options.actorRole, 'stock.adjust');
  const inventory = await db.inventories.get(id);
  if (!inventory) throw new Error('Inventaire introuvable.');
  if (inventory.status === 'closed') return;
  const date = new Date().toISOString();
  await assertDayOpen(date);
  const warehouseId = inventory.warehouseId ?? (await resolveActiveWarehouseId());
  const stock = new Map((await loadStock(warehouseId)).map((row) => [row.id!, row]));

  // B25 : aucune ligne ne doit être déduite du théorique ; tout doit avoir été compté.
  const uncounted = inventory.lines.filter(
    (line) =>
      stock.has(line.productId) &&
      (line.countedFull === undefined || line.countedEmpty === undefined),
  );
  if (uncounted.length > 0) {
    throw new Error(
      `Comptage incomplet : ${uncounted.length} ligne(s) non comptée(s) (${uncounted
        .slice(0, 3)
        .map((line) => line.productName)
        .join(', ')}${uncounted.length > 3 ? '…' : ''}).`,
    );
  }

  await db.transaction(
    'rw',
    [db.inventories, db.adjustments, db.stockMovements],
    async () => {
      // M3 : le statut est relu DANS la transaction (une double validation rapide ne doit pas
      // doubler les ajustements) et les mouvements postérieurs au comptage sont conservés.
      const fresh = await db.inventories.get(id);
      if (!fresh || fresh.status === 'closed') return;
      const markers = inventory.lines
        .map((line) => line.countedAtMovementId)
        .filter((marker): marker is number => marker !== undefined);
      const afterCount =
        markers.length === 0
          ? []
          : (await db.stockMovements.where(':id').above(Math.min(...markers)).toArray()).filter(
              (movement) => movement.warehouseId === warehouseId,
            );
      const reason = `Inventaire ${inventory.number ?? id}`;
      const totalsNow = await stockTotalsFor(warehouseId);
      const lines: InventoryLine[] = [];
      for (const line of inventory.lines) {
        const row = stock.get(line.productId);
        if (!row) {
          lines.push(line);
          continue;
        }
        let expectedFull = totalsNow.get(line.productId)?.full ?? 0;
        let expectedEmpty = totalsNow.get(line.productId)?.empty ?? 0;
        if (line.countedAtMovementId !== undefined) {
          for (const movement of afterCount) {
            if (movement.productId !== line.productId || movement.id! <= line.countedAtMovementId) continue;
            expectedFull -= movement.fullDelta;
            expectedEmpty -= movement.emptyDelta;
          }
        }
        const next: InventoryLine = {
          ...line,
          expectedFull,
          expectedEmpty,
          purchasePrice: row.purchasePrice,
          depositPrice: row.depositPrice,
        };
        lines.push(next);
        const fullDelta = next.countedFull! - next.expectedFull;
        const emptyDelta = next.countedEmpty! - next.expectedEmpty;
        if (fullDelta === 0 && emptyDelta === 0) continue;
        await db.adjustments.add({
          date,
          productId: next.productId,
          fullDelta,
          emptyDelta,
          reason,
          warehouseId,
          createdBy: options.createdBy,
          createdAt: date,
        });
        await db.stockMovements.add({
          date,
          productId: next.productId,
          fullDelta,
          emptyDelta,
          type: 'adjustment',
          ref: `inventory:${id}`,
          note: reason,
          warehouseId,
          createdBy: options.createdBy,
          createdAt: date,
        });
      }
      await db.inventories.update(id, {
        status: 'closed',
        lines,
        closedAt: date,
        closedBy: options.createdBy,
      });
    },
  );
}

/** Supprime un brouillon. Un inventaire clôturé reste dans l'historique. */
export async function deleteInventory(id: number): Promise<void> {
  assertRoleCan(undefined, 'stock.adjust');
  const inventory = await db.inventories.get(id);
  if (!inventory) return;
  if (inventory.status === 'closed') {
    throw new Error('Un inventaire clôturé ne peut pas être supprimé.');
  }
  await db.inventories.delete(id);
}

/* -------------------------------------------------------------------------- */
/*                         Transferts entre dépôts                            */
/* -------------------------------------------------------------------------- */

export async function loadTransfers(): Promise<Transfer[]> {
  const rows = await db.transfers.toArray();
  return rows.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

export interface SaveTransferInput {
  fromWarehouseId: number;
  toWarehouseId: number;
  lines: { productId: number; qty: number; emptyQty: number }[];
  date?: string;
  note?: string;
  createdBy?: string;
  labels?: StoreLabels;
  /** Rôle de l'appelant (garde S13) */
  actorRole?: UserRole;
}

/**
 * Déplace des bouteilles pleines et/ou vides d'un dépôt vers un autre.
 * Deux mouvements symétriques par ligne ; le stock global reste inchangé.
 */
export async function saveTransfer(input: SaveTransferInput): Promise<number> {
  assertRoleCan(input.actorRole, 'stock.transfer');
  const labels = input.labels ?? DEFAULT_LABELS;
  if (input.fromWarehouseId === input.toWarehouseId) {
    throw new Error(`Choisissez deux ${labels.warehouses.toLowerCase()} différents.`);
  }
  const [from, to] = await Promise.all([
    db.warehouses.get(input.fromWarehouseId),
    db.warehouses.get(input.toWarehouseId),
  ]);
  if (!from || !to) throw new Error(`${labels.warehouse} introuvable.`);
  if (!from.active) throw new Error(`Le ${labels.warehouse.toLowerCase()} « ${from.name} » est désactivé.`);
  if (!to.active) throw new Error(`Le ${labels.warehouse.toLowerCase()} « ${to.name} » est désactivé.`);

  const lines = input.lines
    .map((line) => ({
      productId: line.productId,
      qty: Math.max(0, Math.round(line.qty)),
      emptyQty: Math.max(0, Math.round(line.emptyQty)),
    }))
    .filter((line) => line.qty > 0 || line.emptyQty > 0);
  if (lines.length === 0) throw new Error('Indiquez au moins une quantité à transférer.');

  const date = input.date ?? new Date().toISOString();
  const createdAt = new Date().toISOString();
  await assertDayOpen(date);

  // B3 : le stock source est relu dans la transaction qui écrit les mouvements.
  return db.transaction('rw', [db.transfers, db.stockMovements, db.settings, db.products], async () => {
    const products = new Map((await db.products.toArray()).map((product) => [product.id!, product]));
    const source = await stockTotalsFor(input.fromWarehouseId);

    const prepared: TransferLine[] = [];
    for (const line of lines) {
      const product = products.get(line.productId);
      if (!product) throw new Error('Produit introuvable.');
      const available = source.get(line.productId) ?? { full: 0, empty: 0 };
      if (line.qty > available.full) {
        throw new Error(
          `Stock insuffisant dans « ${from.name} » pour ${product.name} : ` +
            `${Math.max(0, available.full)} ${labels.fullBottles.toLowerCase()} disponible(s).`,
        );
      }
      if (line.emptyQty > available.empty) {
        throw new Error(
          `${labels.emptyBottles} insuffisantes dans « ${from.name} » pour ${product.name} : ` +
            `${Math.max(0, available.empty)} disponible(s).`,
        );
      }
      prepared.push({
        productId: line.productId,
        productName: product.name,
        qty: line.qty,
        emptyQty: line.emptyQty,
      });
    }

    const number = await nextDocNumber('transfer', date);
    const id = (await db.transfers.add({
      number,
      date,
      fromWarehouseId: input.fromWarehouseId,
      toWarehouseId: input.toWarehouseId,
      lines: prepared,
      note: input.note?.trim() || undefined,
      createdBy: input.createdBy,
      createdAt,
    }))!;
    for (const line of prepared) {
      await db.stockMovements.add({
        date,
        productId: line.productId,
        fullDelta: -line.qty,
        emptyDelta: -line.emptyQty,
        type: 'transfer_out',
        ref: `transfer:${id}`,
        note: `${labels.transfer} ${number} · ${from.name} → ${to.name}`,
        warehouseId: input.fromWarehouseId,
        createdBy: input.createdBy,
        createdAt,
      });
      await db.stockMovements.add({
        date,
        productId: line.productId,
        fullDelta: line.qty,
        emptyDelta: line.emptyQty,
        type: 'transfer_in',
        ref: `transfer:${id}`,
        note: `${labels.transfer} ${number} · ${from.name} → ${to.name}`,
        warehouseId: input.toWarehouseId,
        createdBy: input.createdBy,
        createdAt,
      });
    }
    return id;
  });
}

/**
 * Annule un transfert du jour : mouvements inverses, transfert marqué, journal d'audit. Refusé si le
 * dépôt d'arrivée n'a plus les bouteilles (vendues, réservées ou reparties).
 */
export async function deleteTransfer(id: number, actorRole?: UserRole, by?: string): Promise<void> {
  assertRoleCan(actorRole, 'stock.transfer');
  const known = await db.transfers.get(id);
  if (!known) return;
  const now = new Date().toISOString();
  if (dayKey(known.date) !== dayKey(now)) {
    throw new Error('Seul un transfert du jour peut être annulé : faites un transfert en sens inverse.');
  }
  await assertDayOpen(now);
  await db.transaction(
    'rw',
    [db.transfers, db.stockMovements, db.deliveries, db.products, db.auditLog],
    async () => {
      const transfer = await db.transfers.get(id);
      if (!transfer || transfer.voidedAt) throw new Error('Cette opération est déjà annulée.');
      const stock = await stockTotalsFor(transfer.toWarehouseId);
      const reserved = await loadReservedStock(undefined, transfer.toWarehouseId);
      for (const line of transfer.lines) {
        const available = stock.get(line.productId) ?? { full: 0, empty: 0 };
        if (line.qty > available.full - (reserved.get(line.productId) ?? 0) || line.emptyQty > available.empty) {
          throw new Error(
            `Annulation impossible : le dépôt d’arrivée n’a plus assez de ${line.productName} (vendu, réservé ou déplacé).`,
          );
        }
      }
      for (const line of transfer.lines) {
        const inverse = {
          date: now,
          productId: line.productId,
          ref: `void:transfer:${id}`,
          note: `Annulation — ${transfer.number ?? id}`,
          createdBy: by,
          createdAt: now,
        };
        await db.stockMovements.add({
          ...inverse,
          fullDelta: -line.qty,
          emptyDelta: -line.emptyQty,
          type: 'transfer_out',
          warehouseId: transfer.toWarehouseId,
        });
        await db.stockMovements.add({
          ...inverse,
          fullDelta: line.qty,
          emptyDelta: line.emptyQty,
          type: 'transfer_in',
          warehouseId: transfer.fromWarehouseId,
        });
      }
      await db.transfers.update(id, { voidedAt: now, voidedBy: by });
      await db.auditLog.add({
        at: now,
        userId: getActorUserId(),
        userName: by,
        action: 'void',
        entity: 'transfer',
        entityId: id,
        ref: `transfer:${id}`,
        summary: `Transfert ${transfer.number ?? `#${id}`} annulé`,
      });
    },
  );
}

export interface SaveExpenseInput {
  category: string;
  amount: number;
  /** Mode de paiement (espèces par défaut, ou mobile money activé) */
  method?: string;
  reference?: string;
  note?: string;
  date?: string;
  createdBy?: string;
  labels?: StoreLabels;
}

export async function saveExpense(input: SaveExpenseInput): Promise<number> {
  assertRoleCan(undefined, 'expense.manage');
  const labels = input.labels ?? DEFAULT_LABELS;
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Le montant doit être supérieur à zéro.');
  }
  const date = input.date ?? new Date().toISOString();
  const createdAt = new Date().toISOString();
  await assertDayOpen(date);
  const amount = Math.round(input.amount);
  if (amount <= 0) throw new Error('Le montant doit être supérieur à zéro.');
  const payMethod = await resolvePaymentMethod(input.method, input.reference);
  return db.transaction('rw', db.expenses, db.cashMovements, db.settings, async () => {
    await assertWalletCovers(payMethod.code, amount, date);
    const id = (await db.expenses.add({
      date,
      category: input.category,
      amount,
      note: input.note?.trim() || undefined,
      createdBy: input.createdBy,
      createdAt,
    }))!;
    await db.cashMovements.add({
      date,
      type: 'expense',
      amount: -amount,
      label: `${labels.expense} · ${input.category}`,
      ref: `expense:${id}`,
      method: payMethod.code !== CASH_METHOD ? payMethod.code : undefined,
      reference: payMethod.reference,
      createdBy: input.createdBy,
      createdAt,
    });
    return id;
  });
}

export async function saveCashEntry(input: {
  direction: 'in' | 'out';
  amount: number;
  label: string;
  /** Mode concerné (espèces par défaut) : utile pour un retrait ou un dépôt de mobile money. */
  method?: string;
  reference?: string;
  date?: string;
  createdBy?: string;
  labels?: StoreLabels;
}): Promise<number> {
  assertRoleCan(undefined, 'cash.manage');
  const labels = input.labels ?? DEFAULT_LABELS;
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Le montant doit être supérieur à zéro.');
  }
  const date = input.date ?? new Date().toISOString();
  const createdAt = new Date().toISOString();
  await assertDayOpen(date);
  const type: CashMovementType = input.direction === 'in' ? 'cash_in' : 'cash_out';
  const method = await resolvePaymentMethod(input.method, input.reference);
  const cashAmount = Math.round(input.amount);
  if (cashAmount <= 0) throw new Error('Le montant doit être supérieur à zéro.');
  return db.transaction('rw', db.cashMovements, db.settings, async () => {
    if (input.direction === 'out') await assertWalletCovers(method.code, cashAmount, date);
    const id = (await db.cashMovements.add({
      date,
      type,
      amount: input.direction === 'in' ? cashAmount : -cashAmount,
      label:
        input.label.trim() ||
        (input.direction === 'in' ? labels.cashIn : labels.cashOut),
      ref: '',
      method: method.code !== CASH_METHOD ? method.code : undefined,
      reference: method.reference,
      createdBy: input.createdBy,
      createdAt,
    }))!;
    await db.cashMovements.update(id, { ref: `cash:${id}` });
    return id;
  });
}

export function stockTypeLabel(
  type: StockMovementType,
  labels: StoreLabels = DEFAULT_LABELS,
): string {
  const map: Record<StockMovementType, string> = {
    purchase: labels.purchase,
    sale: labels.sale,
    empty_return: labels.emptyReturn,
    adjustment: labels.adjustment,
    transfer_in: `${labels.transfer} · entrée`,
    transfer_out: `${labels.transfer} · sortie`,
    delete_sale: `Annulation · ${labels.sale}`,
    delete_purchase: `Annulation · ${labels.purchase}`,
    delete_empty_return: `Annulation · ${labels.emptyReturn}`,
  };
  return map[type] ?? type;
}
