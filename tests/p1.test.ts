import { beforeEach, describe, expect, it } from 'vitest';
import { db, dbm, fundCash, resetDb, seedProduct } from './helpers';

beforeEach(resetDb);

describe('B25 : un inventaire entièrement compté s’applique', () => {
  it('clôture avec écart : ajustement créé, clôture refusée si une ligne n’est pas comptée', async () => {
    const { productId } = await seedProduct(20);
    const invId = await dbm.createInventory({ createdBy: 'admin' } as never);
    await expect(dbm.closeInventory(invId, { createdBy: 'admin' } as never)).rejects.toThrow(/incomplet/i);
    await dbm.updateInventoryCounts(invId, [{ productId, countedFull: 19, countedEmpty: 0 }]);
    await dbm.closeInventory(invId, { createdBy: 'admin' } as never);
    expect((await dbm.getProductStock(productId)).full).toBe(19);
  });
});

describe('B27 / S11 : démonstration sur base vide uniquement', () => {
  it('ne crée ni compte ni caisse fictive et ne touche pas au catalogue', async () => {
    const { productId } = await seedProduct(0);
    const demo = await import('../src/db/demo');
    await demo.loadDemoData('admin');
    expect(await db.users.count()).toBe(0);
    const fake = (await db.cashMovements.toArray()).filter((m) => /apport/i.test(m.label));
    expect(fake).toHaveLength(0);
    expect((await db.products.get(productId))?.wholesalePrice).toBeUndefined();
    expect(await db.sales.count()).toBeGreaterThan(0);
  });

  it('refuse de s’exécuter sur une base contenant des opérations', async () => {
    await seedProduct(10);
    const demo = await import('../src/db/demo');
    await expect(demo.loadDemoData('admin')).rejects.toThrow();
  });
});

describe('S11 : PIN triviaux refusés', () => {
  it.each(['0000', '1234', '4321', '1111', '123456', '1212'])('refuse %s', async (pin) => {
    const auth = await import('../src/lib/auth');
    expect(auth.isTrivialPin(pin)).toBe(true);
    await expect(auth.addUser({ name: 'X', role: 'seller', pin })).rejects.toThrow(/simple/i);
  });
  it('accepte un PIN non trivial', async () => {
    const auth = await import('../src/lib/auth');
    expect(auth.isTrivialPin('4821')).toBe(false);
    await expect(auth.addUser({ name: 'Y', role: 'seller', pin: '4821' })).resolves.toBeTypeOf('number');
  });
});

describe('B24 : import avec administrateur', () => {
  it('accepte une sauvegarde qui contient un administrateur actif', async () => {
    await db.users.add({
      name: 'Admin', role: 'admin', pinHash: 'x', pinSalt: 'y', active: true, createdAt: new Date().toISOString(),
    } as never);
    const backup = await import('../src/lib/backup');
    const b = await backup.buildBackup();
    await expect(backup.importBackup(JSON.stringify(b))).resolves.toBeUndefined();
  });
});

describe('B35 : ajustement de stock', () => {
  it('refuse un ajustement qui rend le stock négatif', async () => {
    const { productId } = await seedProduct(5);
    await expect(
      dbm.saveAdjustment({ productId, fullDelta: -6, emptyDelta: 0, reason: 'test' } as never),
    ).rejects.toThrow(/négatif/);
  });
});
