import { recordAudit } from '../db/audit';
import { dayKey } from './dates';
import { assertAnyCan, assertRoleCan, canAny, COMMISSION_FROZEN_PREFIX, db, ensureProductBrands, invalidateAggregates, saveSettings } from '../db/db';
import type { AuditEntry, User } from '../db/types';
import {
  decryptText,
  encryptText,
  isVaultEnvelope,
  WrongPassphraseError,
} from './vault';
import { ACCESS_KEY } from './access';
import { getActorRole } from './actor';

export { WrongPassphraseError };

export class PassphraseRequiredError extends Error {
  constructor() {
    super('Cette sauvegarde est chiffrée : saisissez son mot de passe.');
    this.name = 'PassphraseRequiredError';
  }
}

const APP_ID = 'gazpro-backup';
const BACKUP_VERSION = 14;

export interface BackupFile {
  app: string;
  version: number;
  exportedAt: string;
  suppliers: unknown[];
  brands?: unknown[];
  brandSwaps?: unknown[];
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
  cashPeriods?: unknown[];
  bankEntries?: unknown[];
  obligations?: unknown[];
  obligationPayments?: unknown[];
  deliveries?: unknown[];
  deliverySettlements?: unknown[];
  auditLog?: unknown[];
  users: unknown[];
  settings: unknown[];
}

export interface BuildOptions {
  /**
   * Inclut les empreintes de PIN (pinHash / pinSalt). À réserver aux sauvegardes
   * chiffrées : en clair, elles permettraient d'attaquer les PIN hors de l'appareil (S2).
   */
  includeSecrets?: boolean;
}

/**
 * Qui peut produire un fichier contenant toute la base : le droit d'exporter, ou celui d'une
 * opération qui exige une copie préalable (import, effacement).
 */
export function canBackup(): boolean {
  return canAny('backup.export', 'backup.import', 'data.reset');
}

function assertCanBackup(): void {
  assertAnyCan('backup.export', 'backup.import', 'data.reset');
}

export async function buildBackup(options: BuildOptions = {}): Promise<BackupFile> {
  assertCanBackup();
  const [
    suppliers,
    brands,
    brandSwaps,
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
    cashPeriods,
    bankEntries,
    obligations,
    obligationPayments,
    deliveries,
    deliverySettlements,
    auditLog,
    users,
    settings,
  ] = await Promise.all([
    db.suppliers.toArray(),
    db.brands.toArray(),
    db.brandSwaps.toArray(),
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
    db.cashPeriods.toArray(),
    db.bankEntries.toArray(),
    db.obligations.toArray(),
    db.obligationPayments.toArray(),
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
    brands,
    brandSwaps,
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
    cashPeriods,
    bankEntries,
    obligations,
    obligationPayments,
    deliveries,
    deliverySettlements,
    auditLog,
    users: options.includeSecrets
      ? users
      : (users as User[]).map((user) => ({ ...user, pinHash: '', pinSalt: '' })),
    settings,
  };
}

/** Tables exportées, dans l'ordre du fichier (doit rester alignée sur `BackupFile`). */
export const BACKUP_TABLES = [
  'suppliers',
  'brands',
  'brandSwaps',
  'products',
  'purchases',
  'purchaseItems',
  'sales',
  'saleItems',
  'expenses',
  'emptyReturns',
  'adjustments',
  'inventories',
  'warehouses',
  'transfers',
  'stockMovements',
  'cashMovements',
  'customers',
  'customerPrices',
  'creditMovements',
  'creditReminders',
  'commissionPayments',
  'supplierPayments',
  'dayClosures',
  'cashPeriods',
  'bankEntries',
  'obligations',
  'obligationPayments',
  'deliveries',
  'deliverySettlements',
  'auditLog',
  'users',
  'settings',
] as const;

/** Lignes lues et sérialisées par lot : la mémoire ne grossit pas avec l'historique (H1). */
const EXPORT_PAGE_SIZE = 2000;

/**
 * Construit le fichier de sauvegarde en clair **table par table, par lots**, dans une seule
 * transaction de lecture (instantané cohérent). Avant, tout l'historique était chargé en objets
 * puis sérialisé en une seule chaîne indentée : environ 54 Mo pour 4 ans d'activité, avec un
 * pic de mémoire bien supérieur. Ici le JSON est compact et n'existe jamais en entier en mémoire
 * sous forme de chaîne. Les empreintes de PIN en sont toujours exclues (S2).
 */
export async function buildBackupBlob(): Promise<Blob> {
  assertCanBackup();
  const exportedAt = new Date().toISOString();
  return db.transaction('r', db.tables, async () => {
    const blobs: BlobPart[] = [
      `{"app":${JSON.stringify(APP_ID)},"version":${BACKUP_VERSION},"exportedAt":${JSON.stringify(exportedAt)}`,
    ];
    for (const name of BACKUP_TABLES) {
      const table = db.table(name);
      const keyPath = table.schema.primKey.keyPath as string;
      const parts: string[] = [`,${JSON.stringify(name)}:[`];
      let last: unknown;
      let first = true;
      for (;;) {
        const rows: Record<string, unknown>[] = await (
          last === undefined ? table.toCollection() : table.where(':id').above(last)
        )
          .limit(EXPORT_PAGE_SIZE)
          .toArray();
        if (rows.length === 0) break;
        const safe =
          name === 'users' ? rows.map((user) => ({ ...user, pinHash: '', pinSalt: '' })) : rows;
        parts.push((first ? '' : ',') + safe.map((row) => JSON.stringify(row)).join(','));
        first = false;
        last = rows[rows.length - 1][keyPath];
        if (rows.length < EXPORT_PAGE_SIZE) break;
      }
      parts.push(']');
      blobs.push(new Blob(parts));
    }
    blobs.push('}');
    return new Blob(blobs, { type: 'application/json' });
  });
}

/** Fichier de sauvegarde : JSON compact en clair (sans PIN) ou enveloppe chiffrée. */
export async function exportBackupBlob(passphrase?: string): Promise<Blob> {
  if (!passphrase) return buildBackupBlob();
  // Le chiffrement travaille sur le texte entier : ce chemin garde toute la base en mémoire.
  const backup = await buildBackup({ includeSecrets: true });
  const envelope = await encryptText(JSON.stringify(backup), passphrase);
  return new Blob([JSON.stringify(envelope)], { type: 'application/json' });
}

/** Texte du fichier de sauvegarde (tests et petits volumes). */
export async function exportBackupText(passphrase?: string): Promise<string> {
  return (await exportBackupBlob(passphrase)).text();
}

export function backupFileName(options: { passphrase?: string; prefix?: string }): string {
  const now = new Date();
  const stamp = `${dayKey(now)}_${String(now.getHours()).padStart(2, '0')}h${String(now.getMinutes()).padStart(2, '0')}`;
  const prefix = options.prefix ?? 'gazpro-sauvegarde';
  return `${prefix}-${stamp}${options.passphrase ? '.chiffree' : ''}.json`;
}

const traceExport = (summary: string) => recordAudit({ action: 'export', entity: 'backup', summary });

export async function downloadBackup(
  options: { passphrase?: string; prefix?: string } = {},
): Promise<void> {
  const blob = await exportBackupBlob(options.passphrase);
  if (!options.prefix) await saveSettings({ lastBackupAt: new Date().toISOString() });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = backupFileName(options);
  document.body.appendChild(link);
  link.click();
  link.remove();
  await traceExport(
    options.prefix
      ? 'Copie de sécurité téléchargée'
      : `Sauvegarde ${options.passphrase ? 'chiffrée ' : ''}téléchargée`,
  );
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Le navigateur sait-il envoyer un fichier vers une autre application (WhatsApp, Drive, e-mail…) ? */
export function canShareBackup(): boolean {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
    const probe = new File(['{}'], 'test.json', { type: 'application/json' });
    return Boolean(navigator.canShare?.({ files: [probe] }));
  } catch {
    return false;
  }
}

export class ShareNotAllowedError extends Error {
  constructor() {
    super('Le navigateur a refusé le partage (délai dépassé). Le fichier peut être téléchargé à la place.');
    this.name = 'ShareNotAllowedError';
  }
}

/**
 * Envoie la sauvegarde vers une autre application (feuille de partage du téléphone). C'est la
 * seule copie qui sort réellement de l'appareil : Drive, e-mail, WhatsApp à soi-même…
 * Renvoie `false` si l'utilisateur ferme la feuille sans envoyer (la date de sauvegarde n'est
 * alors pas mise à jour).
 */
export async function shareBackup(options: { passphrase?: string } = {}): Promise<boolean> {
  const blob = await exportBackupBlob(options.passphrase);
  const file = new File([blob], backupFileName(options), { type: 'application/json' });
  try {
    await navigator.share({ files: [file], title: 'Sauvegarde GazPro' });
  } catch (error) {
    const name = (error as { name?: string })?.name;
    if (name === 'AbortError') return false;
    // Un export long peut faire expirer le geste de l'utilisateur exigé par le navigateur.
    if (name === 'NotAllowedError') throw new ShareNotAllowedError();
    throw error;
  }
  await saveSettings({ lastBackupAt: new Date().toISOString() });
  await traceExport(`Sauvegarde ${options.passphrase ? 'chiffrée ' : ''}envoyée par partage`);
  return true;
}

/** Indique si le fichier est une sauvegarde chiffrée (mot de passe à demander). */
export function isEncryptedBackup(json: string): boolean {
  try {
    return isVaultEnvelope(JSON.parse(json));
  } catch {
    return false;
  }
}

/** Déchiffre (si besoin), analyse et valide un fichier de sauvegarde sans rien écrire. */
export async function readBackup(json: string, passphrase?: string) {
  let data: BackupFile;
  try {
    let parsed: unknown = JSON.parse(json);
    if (isVaultEnvelope(parsed)) {
      if (!passphrase) throw new PassphraseRequiredError();
      parsed = JSON.parse(await decryptText(parsed, passphrase));
    }
    data = parsed as BackupFile;
  } catch (error) {
    if (error instanceof PassphraseRequiredError || error instanceof WrongPassphraseError) throw error;
    if (error instanceof Error && !(error instanceof SyntaxError)) throw error;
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
    'brands',
    'brandSwaps',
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
    'cashPeriods',
    'bankEntries',
    'obligations',
    'obligationPayments',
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

  return { data, settingsRows, hasCustomers, hasUsers };
}

/** H2 : un remplacement en bloc des données invalide les soldes en cache (même en cas d'échec). */
export async function importBackup(json: string, passphrase?: string): Promise<void> {
  try {
    await importBackupUnchecked(json, passphrase);
  } finally {
    invalidateAggregates();
  }
}

async function importBackupUnchecked(json: string, passphrase?: string): Promise<void> {
  assertRoleCan(undefined, 'backup.import');
  // Seul un administrateur remplace les comptes et les droits : sinon un fichier retouché suffirait à
  // prendre son code PIN.
  const actorRole = getActorRole();
  const keepAccounts = actorRole !== undefined && actorRole !== 'admin';
  const { data, settingsRows, hasCustomers, hasUsers } = await readBackup(json, passphrase);
  await db.transaction(
    'rw',
    [
      db.suppliers,
      db.brands,
      db.brandSwaps,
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
      db.cashPeriods,
      db.bankEntries,
      db.obligations,
      db.obligationPayments,
      db.deliveries,
      db.deliverySettlements,
      db.auditLog,
      db.users,
      db.settings,
    ],
    async () => {
      // S4/S5 : le journal local n'est jamais perdu ; les empreintes de PIN locales
      // servent à compléter une sauvegarde exportée sans elles (S2).
      const localAudit = await db.auditLog.toArray();
      const localUsers = await db.users.toArray();
      const localAccess = await db.settings.get(ACCESS_KEY);
      await Promise.all([
        db.suppliers.clear(),
        db.brands.clear(),
        db.brandSwaps.clear(),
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
        db.cashPeriods.clear(),
        db.bankEntries.clear(),
        db.obligations.clear(),
        db.obligationPayments.clear(),
        db.deliveries.clear(),
        db.deliverySettlements.clear(),
        db.auditLog.clear(),
        db.settings.clear(),
      ]);
      if (hasCustomers) await db.customers.clear();
      await db.customerPrices.clear();
      if (hasUsers && !keepAccounts) await db.users.clear();

      await db.suppliers.bulkPut(data.suppliers as never[]);
      if (Array.isArray(data.brands)) await db.brands.bulkPut(data.brands as never[]);
      if (Array.isArray(data.brandSwaps)) await db.brandSwaps.bulkPut(data.brandSwaps as never[]);
      await db.products.bulkPut(data.products as never[]);
      // Sauvegarde antérieure à la v11 : une marque est créée pour chaque fournisseur de produit.
      await ensureProductBrands(db.brands, db.products, db.suppliers);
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
      if (Array.isArray(data.cashPeriods)) {
        await db.cashPeriods.bulkPut(data.cashPeriods as never[]);
      }
      if (Array.isArray(data.bankEntries)) {
        await db.bankEntries.bulkPut(data.bankEntries as never[]);
      }
      if (Array.isArray(data.obligations)) {
        await db.obligations.bulkPut(data.obligations as never[]);
      }
      if (Array.isArray(data.obligationPayments)) {
        await db.obligationPayments.bulkPut(data.obligationPayments as never[]);
      }
      if (Array.isArray(data.deliveries)) {
        await db.deliveries.bulkPut(data.deliveries as never[]);
      }
      if (Array.isArray(data.deliverySettlements)) {
        await db.deliverySettlements.bulkPut(data.deliverySettlements as never[]);
      }
      const importedLog = Array.isArray(data.auditLog) ? (data.auditLog as AuditEntry[]) : [];
      if (importedLog.length > 0) await db.auditLog.bulkPut(importedLog as never[]);
      const logKey = (entry: AuditEntry) =>
        `${entry.at}|${entry.action}|${entry.entity}|${entry.entityId ?? ''}|${entry.summary}`;
      const known = new Set(importedLog.map(logKey));
      for (const entry of localAudit) {
        if (known.has(logKey(entry))) continue;
        const { id: _discard, ...rest } = entry;
        void _discard;
        await db.auditLog.add(rest as never);
      }
      await db.auditLog.add({
        at: new Date().toISOString(),
        action: 'import',
        entity: 'backup',
        summary: `Sauvegarde du ${String(data.exportedAt ?? '').slice(0, 10) || 'date inconnue'} importée`,
      });
      if (hasUsers && keepAccounts) {
        // Les comptes locaux restent tels quels ; ceux qui n'existent que dans le fichier sont ajoutés
        // désactivés, sans code ni droits particuliers (l'historique leur reste rattaché).
        const ids = new Set(localUsers.map((user) => user.id));
        const names = new Set(localUsers.map((user) => user.name.trim().toLowerCase()));
        const added = (data.users as User[])
          .filter(
            (user) =>
              user.role !== 'admin' &&
              !ids.has(user.id) &&
              !names.has(String(user.name ?? '').trim().toLowerCase()),
          )
          .map((user) => ({
            ...user,
            active: false,
            pinHash: '',
            pinSalt: '',
            profileId: undefined,
            grants: undefined,
            revokes: undefined,
          }));
        await db.users.bulkPut(added as never[]);
      } else if (hasUsers) {
        const restored = (data.users as User[]).map((user) => {
          if (user.pinHash) return user;
          const local = localUsers.find((row) => row.id === user.id && row.name === user.name);
          return local?.pinHash
            ? { ...user, pinHash: local.pinHash, pinSalt: local.pinSalt }
            : { ...user, pinHash: '', pinSalt: '' };
        });
        await db.users.bulkPut(restored as never[]);
      }
      await db.settings.bulkPut(settingsRows as never[]);
      if (keepAccounts) {
        if (localAccess) await db.settings.put(localAccess);
        else await db.settings.delete(ACCESS_KEY);
      }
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
  try {
    await clearHistoryUnchecked();
  } finally {
    invalidateAggregates();
  }
}

async function clearHistoryUnchecked(): Promise<void> {
  assertRoleCan(undefined, 'data.reset');
  await db.transaction(
    'rw',
    [
      db.brandSwaps,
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
      db.cashPeriods,
      db.bankEntries,
      db.obligations,
      db.obligationPayments,
      db.deliveries,
      db.deliverySettlements,
      db.auditLog,
      db.settings,
    ],
    async () => {
      await Promise.all([
        db.brandSwaps.clear(),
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
        db.cashPeriods.clear(),
        db.bankEntries.clear(),
        db.obligations.clear(),
        db.obligationPayments.clear(),
        db.deliveries.clear(),
        db.deliverySettlements.clear(),
        // S4 : le journal d'audit est conservé (ajout seul) ; la remise à zéro y est tracée.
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
      // Les commissions figées décrivent des ventes qui viennent d'être effacées.
      await db.settings.where('key').startsWith(COMMISSION_FROZEN_PREFIX).delete();
      await db.auditLog.add({
        at: new Date().toISOString(),
        action: 'reset',
        entity: 'history',
        summary: 'Historique effacé (remise à zéro)',
      });
    },
  );
}
