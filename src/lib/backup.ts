import { db } from '../db/db';

const APP_ID = 'gazpro-backup';
const BACKUP_VERSION = 10;

export interface BackupFile {
  app: string;
  version: number;
  exportedAt: string;
  suppliers: unknown[];
  products: unknown[];
  purchases: unknown[];
  purchaseItems: unknown[];
  sales: unknown[];
  saleItems: unknown[];
  expenses: unknown[];
  emptyReturns: unknown[];
  adjustments: unknown[];
  inventories?: unknown[];
  warehouses?: unknown[];
  transfers?: unknown[];
  stockMovements: unknown[];
  cashMovements: unknown[];
  customers: unknown[];
  customerPrices?: unknown[];
  creditMovements: unknown[];
  creditReminders?: unknown[];
  commissionPayments?: unknown[];
  supplierPayments?: unknown[];
  dayClosures?: unknown[];
  deliveries?: unknown[];
  deliverySettlements?: unknown[];
  auditLog?: unknown[];
  users: unknown[];
  settings: unknown[];
}

export async function buildBackup(): Promise<BackupFile> {
  const [
    suppliers,
    products,
    purchases,
    purchaseItems,
    sales,
    saleItems,
    expenses,
    emptyReturns,
    adjustments,
    inventories,
    warehouses,
    transfers,
    stockMovements,
    cashMovements,
    customers,
    customerPrices,
    creditMovements,
    creditReminders,
    commissionPayments,
    supplierPayments,
    dayClosures,
    deliveries,
    deliverySettlements,
    auditLog,
    users,
    settings,
  ] = await Promise.all([
    db.suppliers.toArray(),
    db.products.toArray(),
    db.purchases.toArray(),
    db.purchaseItems.toArray(),
    db.sales.toArray(),
    db.saleItems.toArray(),
    db.expenses.toArray(),
    db.emptyReturns.toArray(),
    db.adjustments.toArray(),
    db.inventories.toArray(),
    db.warehouses.toArray(),
    db.transfers.toArray(),
    db.stockMovements.toArray(),
    db.cashMovements.toArray(),
    db.customers.toArray(),
    db.customerPrices.toArray(),
    db.creditMovements.toArray(),
    db.creditReminders.toArray(),
    db.commissionPayments.toArray(),
    db.supplierPayments.toArray(),
    db.dayClosures.toArray(),
    db.deliveries.toArray(),
    db.deliverySettlements.toArray(),
    db.auditLog.toArray(),
    db.users.toArray(),
    db.settings.toArray(),
  ]);

  return {
    app: APP_ID,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    suppliers,
    products,
    purchases,
    purchaseItems,
    sales,
    saleItems,
    expenses,
    emptyReturns,
    adjustments,
    inventories,
    warehouses,
    transfers,
    stockMovements,
    cashMovements,
    customers,
    customerPrices,
    creditMovements,
    creditReminders,
    commissionPayments,
    supplierPayments,
    dayClosures,
    deliveries,
    deliverySettlements,
    auditLog,
    users,
    settings,
  };
}

export async function downloadBackup(): Promise<void> {
  const backup = await buildBackup();
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const date = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `gazpro-sauvegarde-${date}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function importBackup(json: string): Promise<void> {
  let data: BackupFile;
  try {
    data = JSON.parse(json) as BackupFile;
  } catch {
    throw new Error('Le fichier sélectionné n’est pas un fichier JSON valide.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Sauvegarde incomplète ou corrompue.');
  }
  if (data.app !== APP_ID) {
    throw new Error('Ce fichier ne provient pas de GazPro.');
  }
  const version = typeof data.version === 'number' ? data.version : 1;
  if (!Number.isFinite(version) || version < 1) {
    throw new Error('Version de sauvegarde inconnue.');
  }
  if (version > BACKUP_VERSION) {
    throw new Error(
      'Cette sauvegarde provient d’une version plus récente de l’application. Mettez à jour GazPro avant de l’importer.',
    );
  }

  // Contrôle strict de la structure : un fichier tronqué ou bricolé ne doit
  // jamais pouvoir vider la base puis échouer à mi-chemin.
  const requiredArrays = [
    'suppliers',
    'products',
    'purchases',
    'purchaseItems',
    'sales',
    'saleItems',
    'expenses',
    'emptyReturns',
    'adjustments',
    'stockMovements',
    'cashMovements',
    'settings',
  ] as const;
  for (const key of requiredArrays) {
    if (!Array.isArray(data[key])) {
      throw new Error(`Sauvegarde incomplète : la section « ${key} » est absente.`);
    }
  }
  const optionalArrays = [
    'inventories',
    'warehouses',
    'transfers',
    'customers',
    'customerPrices',
    'creditMovements',
    'creditReminders',
    'commissionPayments',
    'supplierPayments',
    'dayClosures',
    'deliveries',
    'deliverySettlements',
    'auditLog',
    'users',
  ] as const;
  for (const key of [...requiredArrays, ...optionalArrays]) {
    const value = data[key];
    if (value === undefined) continue;
    if (!Array.isArray(value)) {
      throw new Error(`Sauvegarde corrompue : la section « ${key} » n’est pas une liste.`);
    }
    if (value.some((item) => !item || typeof item !== 'object' || Array.isArray(item))) {
      throw new Error(`Sauvegarde corrompue : la section « ${key} » contient des données invalides.`);
    }
  }
  const settingsRows = data.settings.filter(
    (item): item is { key: string; value: string } =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as { key?: unknown }).key === 'string' &&
      ['string', 'number', 'boolean'].includes(typeof (item as { value?: unknown }).value),
  );
  if (settingsRows.length !== data.settings.length) {
    throw new Error('Sauvegarde corrompue : les paramètres sont invalides.');
  }

  // Les sauvegardes v1 ne contiennent ni clients, ni crédits, ni utilisateurs.
  const hasCustomers = Array.isArray(data.customers);
  const hasUsers = Array.isArray(data.users);
  // B24 : une sauvegarde avec comptes mais sans administrateur actif verrouillerait l'application.
  if (hasUsers && data.users!.length > 0) {
    const hasActiveAdmin = (data.users as { role?: unknown; active?: unknown }[]).some(
      (user) => user.role === 'admin' && user.active !== false,
    );
    if (!hasActiveAdmin) {
      throw new Error(
        'Import refusé : la sauvegarde ne contient aucun administrateur actif. L’application serait verrouillée.',
      );
    }
  }

  await db.transaction(
    'rw',
    [
      db.suppliers,
      db.products,
      db.purchases,
      db.purchaseItems,
      db.sales,
      db.saleItems,
      db.expenses,
      db.emptyReturns,
      db.adjustments,
      db.inventories,
      db.warehouses,
      db.transfers,
      db.stockMovements,
      db.cashMovements,
      db.customers,
      db.customerPrices,
      db.creditMovements,
      db.creditReminders,
      db.commissionPayments,
      db.supplierPayments,
      db.dayClosures,
      db.deliveries,
      db.deliverySettlements,
      db.auditLog,
      db.users,
      db.settings,
    ],
    async () => {
      await Promise.all([
        db.suppliers.clear(),
        db.products.clear(),
        db.purchases.clear(),
        db.purchaseItems.clear(),
        db.sales.clear(),
        db.saleItems.clear(),
        db.expenses.clear(),
        db.emptyReturns.clear(),
        db.adjustments.clear(),
        db.inventories.clear(),
        db.warehouses.clear(),
        db.transfers.clear(),
        db.stockMovements.clear(),
        db.cashMovements.clear(),
        db.creditMovements.clear(),
        db.creditReminders.clear(),
        db.commissionPayments.clear(),
        db.supplierPayments.clear(),
        db.dayClosures.clear(),
        db.deliveries.clear(),
        db.deliverySettlements.clear(),
        db.auditLog.clear(),
        db.settings.clear(),
      ]);
      if (hasCustomers) await db.customers.clear();
      await db.customerPrices.clear();
      if (hasUsers) await db.users.clear();

      await db.suppliers.bulkPut(data.suppliers as never[]);
      await db.products.bulkPut(data.products as never[]);
      await db.purchases.bulkPut((data.purchases ?? []) as never[]);
      await db.purchaseItems.bulkPut((data.purchaseItems ?? []) as never[]);
      await db.sales.bulkPut((data.sales ?? []) as never[]);
      await db.saleItems.bulkPut((data.saleItems ?? []) as never[]);
      await db.expenses.bulkPut((data.expenses ?? []) as never[]);
      await db.emptyReturns.bulkPut((data.emptyReturns ?? []) as never[]);
      await db.adjustments.bulkPut((data.adjustments ?? []) as never[]);
      if (Array.isArray(data.inventories)) {
        await db.inventories.bulkPut(data.inventories as never[]);
      }
      if (Array.isArray(data.warehouses) && data.warehouses.length > 0) {
        await db.warehouses.bulkPut(data.warehouses as never[]);
      }
      if (Array.isArray(data.transfers)) {
        await db.transfers.bulkPut(data.transfers as never[]);
      }
      await db.stockMovements.bulkPut((data.stockMovements ?? []) as never[]);
      await db.cashMovements.bulkPut((data.cashMovements ?? []) as never[]);
      if (hasCustomers) await db.customers.bulkPut((data.customers ?? []) as never[]);
      if (Array.isArray(data.customerPrices)) {
        await db.customerPrices.bulkPut(data.customerPrices as never[]);
      }
      await db.creditMovements.bulkPut((data.creditMovements ?? []) as never[]);
      if (Array.isArray(data.creditReminders)) {
        await db.creditReminders.bulkPut(data.creditReminders as never[]);
      }
      if (Array.isArray(data.commissionPayments)) {
        await db.commissionPayments.bulkPut(data.commissionPayments as never[]);
      }
      if (Array.isArray(data.supplierPayments)) {
        await db.supplierPayments.bulkPut(data.supplierPayments as never[]);
      }
      if (Array.isArray(data.dayClosures)) {
        await db.dayClosures.bulkPut(data.dayClosures as never[]);
      }
      if (Array.isArray(data.deliveries)) {
        await db.deliveries.bulkPut(data.deliveries as never[]);
      }
      if (Array.isArray(data.deliverySettlements)) {
        await db.deliverySettlements.bulkPut(data.deliverySettlements as never[]);
      }
      if (Array.isArray(data.auditLog)) await db.auditLog.bulkPut(data.auditLog as never[]);
      await db.auditLog.add({
        at: new Date().toISOString(),
        action: 'import',
        entity: 'backup',
        summary: `Sauvegarde du ${String(data.exportedAt ?? '').slice(0, 10) || 'date inconnue'} importée`,
      });
      if (hasUsers) await db.users.bulkPut((data.users ?? []) as never[]);
      await db.settings.bulkPut(settingsRows as never[]);
      if (!settingsRows.some((s) => s.key === 'seeded')) {
        await db.settings.put({ key: 'seeded', value: '1' });
      }

      // Nom du dépôt principal issu du vocabulaire personnalisé de la sauvegarde.
      let principalName = 'Dépôt principal';
      const labelsRow = settingsRows.find((row) => row.key === 'labels');
      if (labelsRow) {
        try {
          const parsed = JSON.parse(String(labelsRow.value)) as { warehouseDefault?: string };
          if (parsed?.warehouseDefault?.trim()) principalName = parsed.warehouseDefault.trim();
        } catch {
          // Libellés illisibles : nom par défaut.
        }
      }

      // Sauvegardes antérieures au multi-dépôts : l'historique non rattaché
      // appartient au dépôt principal, recréé si le fichier n'en contient pas.
      let principal = await db.warehouses.orderBy('id').first();
      if (!principal) {
        const createdAt = new Date().toISOString();
        const createdId = (await db.warehouses.add({
          name: principalName,
          isDefault: true,
          active: true,
          createdAt,
        }))!;
        principal = await db.warehouses.get(createdId);
      }
      const principalId = principal!.id!;
      await db.stockMovements.toCollection().modify((movement) => {
        if (movement.warehouseId == null) movement.warehouseId = principalId;
      });
      await db.adjustments.toCollection().modify((adjustment) => {
        if (adjustment.warehouseId == null) adjustment.warehouseId = principalId;
      });
      await db.inventories.toCollection().modify((inventory) => {
        if (inventory.warehouseId == null) inventory.warehouseId = principalId;
      });
      await db.deliveries.toCollection().modify((delivery) => {
        if (delivery.warehouseId == null) delivery.warehouseId = principalId;
      });
      const activeRow = await db.settings.get('activeWarehouseId');
      const activeId = activeRow ? Number.parseInt(activeRow.value, 10) : Number.NaN;
      if (!Number.isFinite(activeId) || !(await db.warehouses.get(activeId))) {
        await db.settings.put({ key: 'activeWarehouseId', value: String(principalId) });
      }
    },
  );
}

export async function clearHistory(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.purchases,
      db.purchaseItems,
      db.sales,
      db.saleItems,
      db.expenses,
      db.emptyReturns,
      db.adjustments,
      db.inventories,
      db.warehouses,
      db.transfers,
      db.stockMovements,
      db.cashMovements,
      db.creditMovements,
      db.creditReminders,
      db.commissionPayments,
      db.supplierPayments,
      db.dayClosures,
      db.deliveries,
      db.deliverySettlements,
      db.auditLog,
      db.settings,
    ],
    async () => {
      await Promise.all([
        db.purchases.clear(),
        db.purchaseItems.clear(),
        db.sales.clear(),
        db.saleItems.clear(),
        db.expenses.clear(),
        db.emptyReturns.clear(),
        db.adjustments.clear(),
        db.inventories.clear(),
        db.warehouses.clear(),
        db.transfers.clear(),
        db.stockMovements.clear(),
        db.cashMovements.clear(),
        db.creditMovements.clear(),
        db.creditReminders.clear(),
        db.commissionPayments.clear(),
        db.supplierPayments.clear(),
        db.dayClosures.clear(),
        db.deliveries.clear(),
        db.deliverySettlements.clear(),
        db.auditLog.clear(),
      ]);
      const labelsRow = await db.settings.get('labels');
      let principalName = 'Dépôt principal';
      if (labelsRow?.value) {
        try {
          const parsed = JSON.parse(labelsRow.value) as { warehouseDefault?: string };
          if (parsed?.warehouseDefault?.trim()) principalName = parsed.warehouseDefault.trim();
        } catch {
          // Libellés illisibles : nom par défaut.
        }
      }
      const id = (await db.warehouses.add({
        name: principalName,
        isDefault: true,
        active: true,
        createdAt: new Date().toISOString(),
      }))!;
      await db.settings.put({ key: 'activeWarehouseId', value: String(id) });
      await db.auditLog.add({
        at: new Date().toISOString(),
        action: 'reset',
        entity: 'history',
        summary: 'Historique effacé (remise à zéro)',
      });
    },
  );
}
