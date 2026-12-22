import type { StoreLabels, User, UserRole } from '../db/types';
import { getActorPermissions, getActorRole } from './actor';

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
  | 'records.voidAny'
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
  'records.voidAny',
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
 * Droit d'un niveau, en tenant compte des droits réels de la session ouverte (profil, niveau
 * modifié, exceptions de la personne) quand il s'agit du sien.
 */
export function actorCan(role: UserRole | undefined, permission: Permission): boolean {
  const session = getActorPermissions();
  if (session && (role === undefined || role === getActorRole())) return session.has(permission);
  return can(role ?? getActorRole(), permission);
}

/**
 * Qui peut annuler une écriture : avec le droit d'annuler à toute date, à tout moment ; avec le
 * seul droit d'annuler, le jour même. Par défaut : administrateur et propriétaire à toute date,
 * gérant le jour même, vendeur et livreur jamais.
 */
export function canVoidDocument(
  role: UserRole | undefined,
  documentDate: string | Date,
  now: Date = new Date(),
): boolean {
  if (actorCan(role, 'records.voidAny')) return true;
  if (!actorCan(role, 'records.delete')) return false;
  const same = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  return same(new Date(documentDate), now);
}

/* -------------------------------------------------------------------------- */
/*                 Profils personnalisés et droits sur mesure                 */
/* -------------------------------------------------------------------------- */

/** Niveaux dont les droits se modifient (l'administrateur garde toujours tout). */
export type EditableRole = Exclude<UserRole, 'admin'>;
export type ProfileBase = 'manager' | 'seller' | 'driver';

/** Profil créé par le magasin : un nom, un niveau de base (comportement) et ses droits. */
export interface AccessProfile {
  id: string;
  name: string;
  base: ProfileBase;
  permissions: Permission[];
}

export interface AccessConfig {
  /** Droits modifiés des niveaux fournis (absent = droits d'origine) */
  roles: Partial<Record<EditableRole, Permission[]>>;
  profiles: AccessProfile[];
}

export const EMPTY_ACCESS: AccessConfig = { roles: {}, profiles: [] };

/** Droits réservés à l'administrateur : ils ne se distribuent pas. */
export const ADMIN_ONLY: Permission[] = ['data.reset', 'demo.load'];

/** Un droit n'a d'effet que si les droits dont il dépend sont aussi accordés. */
export const REQUIRES: Partial<Record<Permission, Permission>> = {
  'delivery.manage': 'delivery.view',
  'delivery.deliver': 'delivery.view',
  'delivery.settle': 'delivery.view',
  'stock.adjust': 'stock.view',
  'stock.transfer': 'stock.view',
  'customer.create': 'customer.view',
  'customer.manage': 'customer.view',
  'credit.delete': 'customer.view',
  'settings.store': 'settings.view',
  'catalog.manage': 'settings.view',
  'backup.export': 'settings.view',
  'backup.import': 'settings.view',
  'users.manage': 'settings.view',
  'records.voidAny': 'records.delete',
};

/** Retire les droits inconnus et ceux dont le prérequis manque. */
export function normalizePermissions(list: readonly string[]): Permission[] {
  const wanted = new Set(list);
  return ALL.filter((permission) => {
    if (!wanted.has(permission)) return false;
    const needed = REQUIRES[permission];
    return !needed || wanted.has(needed);
  });
}

export function parseAccessConfig(value: string | undefined): AccessConfig {
  if (!value) return EMPTY_ACCESS;
  try {
    const raw = JSON.parse(value) as Partial<AccessConfig>;
    const roles: AccessConfig['roles'] = {};
    for (const role of ['owner', 'manager', 'seller', 'driver'] as const) {
      const list = raw.roles?.[role];
      if (Array.isArray(list)) roles[role] = normalizePermissions(list);
    }
    const profiles = (Array.isArray(raw.profiles) ? raw.profiles : [])
      .filter(
        (profile): profile is AccessProfile =>
          Boolean(profile) &&
          typeof profile.id === 'string' &&
          typeof profile.name === 'string' &&
          ['manager', 'seller', 'driver'].includes(profile.base) &&
          Array.isArray(profile.permissions),
      )
      .map((profile) => ({ ...profile, permissions: normalizePermissions(profile.permissions) }));
    return { roles, profiles };
  } catch {
    return EMPTY_ACCESS;
  }
}

export type AccessSubject = Pick<User, 'role' | 'profileId' | 'grants' | 'revokes'>;

export function profileOf(user: AccessSubject, config: AccessConfig): AccessProfile | undefined {
  return user.profileId ? config.profiles.find((profile) => profile.id === user.profileId) : undefined;
}

/** Droits du niveau ou du profil, avant les exceptions de la personne. */
export function basePermissions(
  role: UserRole,
  profile: AccessProfile | undefined,
  config: AccessConfig,
): Permission[] {
  if (role === 'admin') return ALL;
  return profile?.permissions ?? config.roles[role] ?? ROLE_PERMISSIONS[role];
}

/** Droits réels d'une personne : niveau ou profil, plus ses ajouts, moins ses retraits. */
export function effectivePermissions(user: AccessSubject, config: AccessConfig): Permission[] {
  if (user.role === 'admin') return ALL;
  const revoked = new Set<string>(user.revokes ?? []);
  const list = [...basePermissions(user.role, profileOf(user, config), config), ...(user.grants ?? [])];
  return normalizePermissions(
    list.filter((permission) => !revoked.has(permission) && !ADMIN_ONLY.includes(permission)),
  );
}

export function accessLabel(user: AccessSubject, config: AccessConfig): string {
  return profileOf(user, config)?.name ?? ROLE_LABELS[user.role];
}

/** Présentation des droits dans les écrans de réglage. */
export function permissionGroups(
  labels: StoreLabels,
): { title: string; items: { key: Permission; label: string; sensitive?: boolean }[] }[] {
  const sales = labels.sales.toLowerCase();
  const deliveries = labels.deliveries.toLowerCase();
  const credit = labels.credit.toLowerCase();
  return [
    {
      title: 'Quotidien',
      items: [
        { key: 'dashboard.view', label: 'Voir l’accueil' },
        { key: 'sale.create', label: `Enregistrer des ${sales}` },
        { key: 'emptyReturn.create', label: `Enregistrer des ${labels.emptyReturns.toLowerCase()}` },
        { key: 'credit.use', label: `Vendre à ${credit} et encaisser les règlements` },
      ],
    },
    {
      title: labels.deliveries,
      items: [
        { key: 'delivery.view', label: `Voir les ${deliveries}` },
        { key: 'delivery.manage', label: `Créer et organiser les ${deliveries}` },
        { key: 'delivery.deliver', label: `Confirmer une ${labels.delivery.toLowerCase()} et encaisser` },
        { key: 'delivery.settle', label: 'Recevoir la caisse d’un livreur' },
      ],
    },
    {
      title: labels.customers,
      items: [
        { key: 'customer.view', label: `Voir les ${labels.customers.toLowerCase()}` },
        { key: 'customer.create', label: `Créer une fiche` },
        { key: 'customer.manage', label: `Modifier les fiches, plafonds de ${credit} et tarifs`, sensitive: true },
        { key: 'credit.delete', label: `Supprimer des écritures de ${credit}`, sensitive: true },
      ],
    },
    {
      title: 'Stock et achats',
      items: [
        { key: 'stock.view', label: 'Voir le stock et les dépôts' },
        { key: 'stock.adjust', label: 'Ajuster le stock et faire l’inventaire', sensitive: true },
        { key: 'stock.transfer', label: 'Transférer entre dépôts' },
        { key: 'purchase.manage', label: `Gérer les ${labels.purchases.toLowerCase()}` },
      ],
    },
    {
      title: 'Argent',
      items: [
        { key: 'finance.view', label: 'Voir les marges, résultats et analyses', sensitive: true },
        { key: 'accounting.view', label: 'Voir la comptabilité' },
        { key: 'expense.manage', label: `Saisir des ${labels.expenses.toLowerCase()}` },
        { key: 'cash.manage', label: 'Gérer la caisse, la banque, les dettes et clôturer', sensitive: true },
        { key: 'records.delete', label: 'Annuler une écriture du jour', sensitive: true },
        { key: 'records.voidAny', label: 'Annuler à toute date et rouvrir une journée', sensitive: true },
        { key: 'audit.view', label: 'Consulter le journal d’audit' },
      ],
    },
    {
      title: 'Administration',
      items: [
        { key: 'settings.view', label: 'Ouvrir les paramètres' },
        { key: 'settings.store', label: `Modifier les réglages du ${labels.warehouse.toLowerCase()}`, sensitive: true },
        { key: 'catalog.manage', label: 'Modifier les produits, prix et fournisseurs', sensitive: true },
        { key: 'users.manage', label: 'Gérer les utilisateurs et leurs droits', sensitive: true },
        { key: 'backup.export', label: 'Exporter une sauvegarde (toutes les données)', sensitive: true },
        { key: 'backup.import', label: 'Importer une sauvegarde (remplace tout)', sensitive: true },
      ],
    },
  ];
}
