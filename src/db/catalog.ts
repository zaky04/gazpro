/**
 * Catalogue (produits, marques, fournisseurs) et messages vocaux : les écrans n'écrivent pas
 * directement dans la base, le droit est contrôlé ici.
 */
import { assertRoleCan, db } from './db';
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
  if (id) await db.products.update(id, values);
  else await db.products.add({ ...values, createdAt: now() } as Product);
}

export async function deleteProduct(id: number): Promise<void> {
  catalog();
  await db.products.delete(id);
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
