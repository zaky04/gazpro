import { beforeEach, describe, expect, it } from 'vitest';
import { db, dbm, fundCash, resetDb, seedProduct } from './helpers';
import { ensureProductBrands, findBrandReferences } from '../src/db/db';
import { buildBackup, importBackup } from '../src/lib/backup';

beforeEach(async () => {
  await resetDb();
});

describe('P6a : marques indépendantes des fournisseurs', () => {
  it('le stock expose la marque du produit', async () => {
    await seedProduct(5);
    const row = (await dbm.loadStock())[0];
    expect(row.brandName).toBe('Oryx');
  });

  it('un achat peut se faire auprès de n’importe quel fournisseur, pour n’importe quelle marque', async () => {
    const { productId } = await seedProduct(5);
    const other = (await db.suppliers.add({ name: 'Rechargeur B', createdAt: new Date().toISOString() } as never)) as number;
    await fundCash(3 * 1800);
    await dbm.savePurchase({
      supplierId: other,
      lines: [{ productId, qty: 3, unitCost: 1800, emptiesReturned: 0 }],
      createdBy: 'admin',
    } as never);
    expect((await dbm.getProductStock(productId)).full).toBe(8);
    expect((await db.purchases.toArray()).map((p) => p.supplierId)).toContain(other);
  });

  it('plusieurs fournisseurs pour une même marque, un fournisseur pour plusieurs marques', async () => {
    const a = await seedProduct(0);
    const now = new Date().toISOString();
    const brand2 = (await db.brands.add({ name: 'Petro Ivoire', active: true, createdAt: now } as never)) as number;
    const product2 = (await db.products.add({
      brandId: brand2, name: 'B6', purchasePrice: 1840, salePrice: 2000, depositPrice: 6000,
      lowStock: 3, active: true, createdAt: now,
    } as never)) as number;
    await fundCash(6 * 1840);
    await dbm.savePurchase({
      supplierId: a.supplierId,
      lines: [
        { productId: a.productId, qty: 2, unitCost: 1840, emptiesReturned: 0 },
        { productId: product2, qty: 4, unitCost: 1840, emptiesReturned: 0 },
      ],
      createdBy: 'admin',
    } as never);
    const rows = await dbm.loadStock();
    expect(rows.map((r) => `${r.brandName}:${r.full}`).sort()).toEqual(['Oryx:2', 'Petro Ivoire:4']);
  });

  it('ensureProductBrands rattache les anciens produits à une marque du nom de leur fournisseur, sans doublon', async () => {
    const now = new Date().toISOString();
    const s1 = (await db.suppliers.add({ name: 'Oryx', createdAt: now } as never)) as number;
    const s2 = (await db.suppliers.add({ name: 'Vivo', createdAt: now } as never)) as number;
    for (const [supplierId, name] of [[s1, 'B6'], [s1, 'B12'], [s2, 'B6']] as const) {
      await db.products.add({ supplierId, name, purchasePrice: 1, salePrice: 2, depositPrice: 0, lowStock: 1, active: true, createdAt: now } as never);
    }
    await ensureProductBrands(db.brands, db.products, db.suppliers);
    await ensureProductBrands(db.brands, db.products, db.suppliers);
    expect((await db.brands.toArray()).map((b) => b.name).sort()).toEqual(['Oryx', 'Vivo']);
    expect((await db.products.toArray()).every((p) => p.brandId != null)).toBe(true);
  });

  it('une sauvegarde v10 (sans marques) s’importe et obtient ses marques', async () => {
    await seedProduct(2);
    await db.users.add({ name: 'Admin', role: 'admin', pinHash: 'x', pinSalt: 'y', active: true, createdAt: new Date().toISOString() } as never);
    const backup = (await buildBackup()) as unknown as Record<string, unknown>;
    expect(backup.version).toBe(14);
    delete backup.brands;
    backup.version = 10;
    (backup.products as { brandId?: number }[]).forEach((p) => delete p.brandId);
    await resetDb();
    await importBackup(JSON.stringify(backup));
    const rows = await dbm.loadStock();
    expect(rows[0].brandName).toBe('Oryx');
  });

  it('une marque utilisée par un produit ne peut pas être supprimée', async () => {
    const { brandId } = await seedProduct(0);
    expect(await findBrandReferences(brandId)).toEqual(['produits']);
  });
});
