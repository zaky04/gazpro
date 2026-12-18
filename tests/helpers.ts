import * as dbm from '../src/db/db';

export const { db } = dbm;
export { dbm };

/** Repart d'une base vide (schéma courant) avec le dépôt principal. */
export async function resetDb(): Promise<void> {
  db.close();
  await db.delete();
  await db.open();
  await dbm.ensureDefaultWarehouse();
}

/** Fournisseur + produit B6 (achat 1 840, vente 2 000, consigne 6 000) + achat initial. */
export async function seedProduct(initialQty = 20) {
  const now = new Date().toISOString();
  const supplierId = (await db.suppliers.add({ name: 'Oryx', createdAt: now } as never)) as number;
  const brandId = (await db.brands.add({ name: 'Oryx', active: true, createdAt: now } as never)) as number;
  const productId = (await db.products.add({
    brandId,
    supplierId,
    name: 'B6',
    purchasePrice: 1840,
    salePrice: 2000,
    depositPrice: 6000,
    lowStock: 5,
    active: true,
    createdAt: now,
  } as never)) as number;
  if (initialQty > 0) {
    await dbm.savePurchase({
      supplierId,
      lines: [{ productId, qty: initialQty, unitCost: 1840, emptiesReturned: 0 }],
      createdBy: 'admin',
    } as never);
  }
  return { supplierId, productId, brandId };
}

export async function cashTotal(): Promise<number> {
  return (await db.cashMovements.toArray()).reduce((s, m) => s + m.amount, 0);
}
