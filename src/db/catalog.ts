/**
 * Catalogue (produits, marques, fournisseurs) et messages vocaux : les écrans n'écrivent pas
 * directement dans la base, le droit est contrôlé ici.
 */
import { assertRoleCan, db } from './db';
import { recordAudit } from './audit';
import type { Brand, Product, Supplier } from './types';

const catalog = () => assertRoleCan(undefined, 'catalog.manage');
const now = () => new Date().toISOString();

export async function saveSupplier(input: { id?: number; name: string; phone?: string }): Promise<void> {
  catalog();
  const values = { name: input.name.trim(), phone: input.phone?.trim() || undefined };
  if (input.id) await db.suppliers.update(input.id, values);
  else await db.suppliers.add({ ...values, createdAt: now() } as Supplier);
}

export async function deleteSupplier(id: number): Promise<void> {
  catalog();
  await db.suppliers.delete(id);
}

export async function saveProduct(
  values: Partial<Omit<Product, 'id' | 'createdAt'>>,
  id?: number,
): Promise<void> {
  catalog();
  await db.transaction('rw', [db.products, db.auditLog], async () => {
    const before = id ? await db.products.get(id) : undefined;
    const saved = id ?? ((await db.products.add({ ...values, createdAt: now() } as Product)) as number);
    if (id) await db.products.update(id, values);
    const changes = priceChanges(before, values);
    if (changes.length === 0) return;
    await recordAudit({
      action: 'price_change',
      entity: 'product',
      entityId: saved,
      summary: `${before ? 'Prix modifiés' : 'Nouveau produit'} : ${values.name ?? before?.name} — ${changes.join(', ')}`,
    });
  });
}

const PRICE_FIELDS = [
  ['salePrice', 'vente'],
  ['wholesalePrice', 'gros'],
  ['wholesaleMinQty', 'gros à partir de'],
  ['depositPrice', 'consigne'],
  ['officialPrice', 'prix officiel'],
] as const;

function priceChanges(before: Product | undefined, values: Partial<Product>): string[] {
  const changes: string[] = [];
  for (const [key, label] of PRICE_FIELDS) {
    if (!(key in values)) continue;
    const from = before?.[key] ?? 0;
    const to = values[key] ?? 0;
    if (from !== to) changes.push(before ? `${label} ${from} → ${to}` : `${label} ${to}`);
  }
  // Le prix d'achat est signalé sans montant : le journal est lu sans le droit de voir les marges.
  if (before && 'purchasePrice' in values && values.purchasePrice !== before.purchasePrice) {
    changes.push('prix d’achat modifié');
  }
  return changes;
}

export async function deleteProduct(id: number): Promise<void> {
  catalog();
  await db.transaction('rw', [db.products, db.auditLog], async () => {
    const product = await db.products.get(id);
    await db.products.delete(id);
    if (!product) return;
    await recordAudit({
      action: 'price_change',
      entity: 'product',
      entityId: id,
      summary: `Produit supprimé : ${product.name} (vente ${product.salePrice})`,
    });
  });
}

export async function addBrand(name: string): Promise<void> {
  catalog();
  await db.brands.add({ name: name.trim(), active: true, createdAt: now() } as Brand);
}

export async function updateBrand(id: number, values: Partial<Pick<Brand, 'name' | 'color' | 'photo'>>): Promise<void> {
  catalog();
  await db.brands.update(id, values);
}

export async function deleteBrand(id: number): Promise<void> {
  catalog();
  await db.brands.delete(id);
}

export async function saveVoiceClip(key: string, data: string): Promise<void> {
  assertRoleCan(undefined, 'settings.store');
  await db.settings.put({ key, value: data });
}

export async function deleteVoiceClip(key: string): Promise<void> {
  assertRoleCan(undefined, 'settings.store');
  await db.settings.delete(key);
}
