/**
 * Mise en service guidée : enregistre en une fois les réponses d'un dépôt qui démarre
 * (magasin, fournisseur, marques, tailles, prix, bouteilles présentes, argent en caisse).
 * Peut être relancée : ce qui existe déjà n'est ni doublé ni réécrit.
 */
import {
  assertDayOpen,
  assertRoleCan,
  db,
  invalidateAggregates,
  resolveActiveWarehouseId,
  saveSettings,
} from './db';
import type { StoreLabels } from './types';

export interface SetupProduct {
  brand: string;
  size: string;
  salePrice: number;
  purchasePrice: number;
  depositPrice: number;
  full: number;
  empty: number;
}

export interface SetupInput {
  storeName: string;
  supplierName: string;
  brands: { name: string; color?: string; photo?: string }[];
  products: SetupProduct[];
  /** Espèces comptées au départ ; ignorées si la caisse a déjà des écritures. */
  cash: number;
  createdBy?: string;
  labels: StoreLabels;
}

/** Motif inscrit sur les quantités de départ. */
export const SETUP_REASON = 'Stock de départ';

export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export async function applyGuidedSetup(input: SetupInput): Promise<{ products: number }> {
  assertRoleCan(undefined, 'catalog.manage');
  assertRoleCan(undefined, 'settings.store');
  assertRoleCan(undefined, 'stock.adjust');
  const whole = (value: number) => Number.isInteger(value) && value >= 0;
  for (const product of input.products) {
    if (!product.brand.trim() || !product.size.trim()) throw new Error('Une marque ou une taille est vide.');
    if (!whole(product.salePrice) || product.salePrice === 0) {
      throw new Error(`Indiquez le prix de vente de ${product.brand} ${product.size}.`);
    }
    if (![product.purchasePrice, product.depositPrice, product.full, product.empty].every(whole)) {
      throw new Error(`Vérifiez les chiffres de ${product.brand} ${product.size}.`);
    }
  }
  if (!whole(input.cash)) throw new Error('Le montant en caisse n’est pas valide.');
  if (input.cash > 0) assertRoleCan(undefined, 'cash.manage');

  const date = new Date().toISOString();
  // Une journée fermée bloque le stock et l'argent, pas l'ajout d'une photo ou d'une couleur.
  if (input.cash > 0 || input.products.some((item) => item.full > 0 || item.empty > 0)) await assertDayOpen(date);
  const warehouseId = await resolveActiveWarehouseId();

  const created = await db.transaction(
    'rw',
    [db.settings, db.suppliers, db.brands, db.products, db.adjustments, db.stockMovements, db.cashMovements],
    async () => {
      if (input.storeName.trim()) await saveSettings({ storeName: input.storeName.trim() });

      const supplier = input.supplierName.trim();
      if (supplier && !(await db.suppliers.toArray()).some((row) => sameName(row.name, supplier))) {
        await db.suppliers.add({ name: supplier, createdAt: date });
      }

      const brandIds = new Map<string, number>();
      for (const row of await db.brands.toArray()) brandIds.set(row.name.trim().toLowerCase(), row.id!);
      for (const brand of input.brands) {
        const key = brand.name.trim().toLowerCase();
        if (!key) continue;
        const existing = brandIds.get(key);
        if (existing === undefined) {
          const id = (await db.brands.add({
            name: brand.name.trim(),
            color: brand.color,
            photo: brand.photo,
            active: true,
            createdAt: date,
          }))!;
          brandIds.set(key, id);
        } else {
          // Seul ce qui est renseigné remplace : un champ vide n'efface rien.
          const look = { ...(brand.color && { color: brand.color }), ...(brand.photo && { photo: brand.photo }) };
          if (Object.keys(look).length > 0) await db.brands.update(existing, look);
        }
      }

      const known = await db.products.toArray();
      let count = 0;
      for (const item of input.products) {
        const brandId = brandIds.get(item.brand.trim().toLowerCase());
        if (brandId === undefined) throw new Error(`Marque inconnue : ${item.brand}.`);
        if (known.some((row) => row.brandId === brandId && sameName(row.name, item.size))) continue;
        const productId = (await db.products.add({
          brandId,
          name: item.size.trim(),
          purchasePrice: item.purchasePrice,
          salePrice: item.salePrice,
          depositPrice: item.depositPrice,
          lowStock: 3,
          active: true,
          createdAt: date,
        }))!;
        count += 1;
        if (item.full === 0 && item.empty === 0) continue;
        const adjustment = {
          date,
          productId,
          fullDelta: item.full,
          emptyDelta: item.empty,
          warehouseId,
          createdBy: input.createdBy,
          createdAt: date,
        };
        const id = (await db.adjustments.add({ ...adjustment, reason: SETUP_REASON }))!;
        await db.stockMovements.add({ ...adjustment, type: 'adjustment', ref: `adjust:${id}`, note: SETUP_REASON });
      }

      if (input.cash > 0 && (await db.cashMovements.count()) === 0) {
        const id = (await db.cashMovements.add({
          date,
          type: 'cash_in',
          amount: input.cash,
          label: `${input.labels.cashIn} · argent de départ`,
          ref: '',
          createdBy: input.createdBy,
          createdAt: date,
        }))!;
        await db.cashMovements.update(id, { ref: `cash:${id}` });
      }
      return count;
    },
  );
  invalidateAggregates();
  return { products: created };
}
