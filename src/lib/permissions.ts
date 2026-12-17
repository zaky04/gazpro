import type { StoreLabels, UserRole } from '../db/types';

/** Rôles et droits de l'application. */

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrateur',
  owner: 'Propriétaire',
  manager: 'Gérant',
  seller: 'Vendeur',
  driver: 'Livreur',
};

export const ROLE_SHORT: Record<UserRole, string> = {
  admin: 'Admin',
  owner: 'Proprio',
  manager: 'Gérant',
  seller: 'Vendeur',
  driver: 'Livreur',
};

export function roleDescription(role: UserRole, labels: StoreLabels): string {
  switch (role) {
    case 'admin':
      return 'Accès complet : utilisateurs, sauvegardes, remise à zéro et toutes les opérations du dépôt.';
    case 'owner':
      return 'Le patron du dépôt : toutes les opérations, comptabilité, paramètres et gestion du personnel (hors comptes administrateur).';
    case 'manager':
      return `Gère les ${labels.sales.toLowerCase()}, le stock, les ${labels.purchases.toLowerCase()}, les clients et la comptabilité. Pas d’accès aux utilisateurs ni aux sauvegardes.`;
    case 'seller':
      return `Enregistre les ${labels.sales.toLowerCase()}, les ${labels.deliveries.toLowerCase()}, les ${labels.emptyReturns.toLowerCase()} et les ${labels.creditPayments.toLowerCase()} clients. Pas d’accès aux ${labels.purchases.toLowerCase()}, à la comptabilité ni aux paramètres.`;
    case 'driver':
      return `Voit uniquement ses ${labels.deliveries.toLowerCase()} du jour, encaisse et confirme la remise des ${labels.bottles.toLowerCase()}. Pas d’accès au stock, aux ${labels.purchases.toLowerCase()}, à la comptabilité ni aux clients.`;
  }
}

export type Permission =
  | 'dashboard.view'
  | 'finance.view'
  | 'sale.create'
  | 'delivery.view'
  | 'delivery.manage'
  | 'delivery.deliver'
  | 'delivery.settle'
  | 'stock.view'
  | 'stock.adjust'
  | 'stock.transfer'
  | 'emptyReturn.create'
  | 'purchase.manage'
  | 'accounting.view'
  | 'expense.manage'
  | 'cash.manage'
  | 'customer.view'
  | 'customer.create'
  | 'customer.manage'
  | 'credit.use'
  | 'credit.delete'
  | 'settings.view'
  | 'settings.store'
  | 'catalog.manage'
  | 'backup.export'
  | 'backup.import'
  | 'data.reset'
  | 'demo.load'
  | 'users.manage'
  | 'records.delete'
  | 'audit.view';

const ALL: Permission[] = [
  'dashboard.view',
  'finance.view',
  'sale.create',
  'delivery.view',
  'delivery.manage',
  'delivery.deliver',
  'delivery.settle',
  'stock.view',
  'stock.adjust',
  'stock.transfer',
  'emptyReturn.create',
  'purchase.manage',
  'accounting.view',
  'expense.manage',
  'cash.manage',
  'customer.view',
  'customer.create',
  'customer.manage',
  'credit.use',
  'credit.delete',
  'settings.view',
  'settings.store',
  'catalog.manage',
  'backup.export',
  'backup.import',
  'data.reset',
  'demo.load',
  'users.manage',
  'records.delete',
  'audit.view',
];

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  admin: ALL,
  owner: ALL.filter((permission) => !['data.reset', 'demo.load'].includes(permission)),
  manager: [
    'dashboard.view',
    'finance.view',
    'sale.create',
    'delivery.view',
    'delivery.manage',
    'delivery.deliver',
    'delivery.settle',
    'stock.view',
    'stock.adjust',
    'stock.transfer',
    'emptyReturn.create',
    'purchase.manage',
    'accounting.view',
    'expense.manage',
    'cash.manage',
    'customer.view',
    'customer.create',
    'customer.manage',
    'credit.use',
    'credit.delete',
    'settings.view',
    'settings.store',
    'catalog.manage',
    'records.delete',
  ],
  seller: [
    'dashboard.view',
    'sale.create',
    'delivery.view',
    'delivery.manage',
    'stock.view',
    'emptyReturn.create',
    'customer.view',
    'customer.create',
    'credit.use',
  ],
  driver: ['delivery.view', 'delivery.deliver'],
};

export function can(role: UserRole | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role].includes(permission);
}

/**
 * Qui peut annuler une écriture : administrateur et propriétaire à tout moment, gérant le jour même
 * seulement, vendeur et livreur jamais.
 */
export function canVoidDocument(
  role: UserRole | undefined,
  documentDate: string | Date,
  now: Date = new Date(),
): boolean {
  if (role === 'admin' || role === 'owner') return true;
  if (role !== 'manager') return false;
  const same = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  return same(new Date(documentDate), now);
}
