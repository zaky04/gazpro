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
    // La liquidité ne peut pas être négative : l'achat initial est financé par un apport de
    // départ du montant exact, de sorte que la caisse repart de zéro (et non en négatif).
    await db.cashMovements.add({
      date: now,
      type: 'cash_in',
      amount: initialQty * 1840,
      label: 'Apport de départ (tests)',
      createdAt: now,
    } as never);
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

/** Apport de caisse (ou d'un mode non espèces) : la liquidité ne pouvant pas être négative, un test qui dépense doit d'abord financer. */
export async function fundCash(amount: number, method?: string): Promise<void> {
  const now = new Date().toISOString();
  await db.cashMovements.add({
    date: now,
    type: 'cash_in',
    amount,
    label: 'Apport (tests)',
    method,
    createdAt: now,
  } as never);
}
