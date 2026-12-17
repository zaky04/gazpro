import { beforeEach, describe, expect, it } from 'vitest';
import { cashTotal, db, dbm, resetDb, seedProduct } from './helpers';

beforeEach(resetDb);

async function newDelivery(productId: number, qty: number, extra: Record<string, unknown> = {}) {
  const customerId = await dbm.saveCustomer({ name: `Client ${Math.random()}` } as never);
  return dbm.saveDelivery({
    mode: 'exchange',
    customerId,
    area: 'Angré',
    items: [{ productId, qty }],
    createdBy: 'admin',
    ...extra,
  } as never);
}

describe('B4 : validation de livraison atomique', () => {
  it('deux validations simultanées ne créent qu’une seule vente', async () => {
    const { productId } = await seedProduct(10);
    const id = await newDelivery(productId, 3);
    const res = await Promise.allSettled([dbm.validateDelivery(id), dbm.validateDelivery(id)]);
    expect(res.every((r) => r.status === 'fulfilled')).toBe(true);
    expect(await db.sales.count()).toBe(1);
    expect((await dbm.getProductStock(productId)).full).toBe(7);
  });

  it('un échec en cours de route n’écrit rien et laisse la livraison en attente', async () => {
    const { productId } = await seedProduct(10);
    const id = await newDelivery(productId, 3);
    // Le stock disparaît entre la commande et la livraison.
    await dbm.saveAdjustment({ productId, fullDelta: -10, emptyDelta: 0, reason: 'casse' } as never);
    await expect(dbm.validateDelivery(id)).rejects.toThrow();
    expect(await db.sales.count()).toBe(0);
    expect((await db.deliveries.get(id))?.status).toBe('pending');
  });

  it('rejouer une livraison déjà validée renvoie la même vente', async () => {
    const { productId } = await seedProduct(10);
    const id = await newDelivery(productId, 2);
    const first = await dbm.validateDelivery(id);
    expect(await dbm.validateDelivery(id)).toBe(first);
    expect(await db.sales.count()).toBe(1);
  });
});

describe('B3 : vente et livraison simultanées', () => {
  it('une vente comptoir et une livraison se disputent 5 bouteilles : une seule passe', async () => {
    const { productId } = await seedProduct(5);
    const res = await Promise.allSettled([
      dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 4 }], createdBy: 'admin' } as never),
      newDelivery(productId, 4),
    ]);
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });
});

describe('B7 : manquant à la remise de caisse du livreur', () => {
  async function deliveredCash(productId: number) {
    const driverId = (await db.users.add({
      name: 'Idriss', role: 'driver', pinHash: 'x', pinSalt: 'y', active: true,
      createdAt: new Date().toISOString(),
    } as never)) as number;
    const id = await newDelivery(productId, 2, { driverId });
    await dbm.validateDelivery(id, { createdBy: 'Idriss' });
    return driverId;
  }

  it('enregistre le manquant en dépense tracée sans fausser la caisse', async () => {
    const { productId } = await seedProduct(10);
    const driverId = await deliveredCash(productId);
    const before = await cashTotal();
    await dbm.settleDriverCash({ driverId, counted: 3000, createdBy: 'admin' });
    // attendu 4 000 (2 × 2 000), compté 3 000 : la caisse reçoit exactement 3 000
    expect((await cashTotal()) - before).toBe(3000);
    const expenses = await db.expenses.toArray();
    expect(expenses).toHaveLength(1);
    expect(expenses[0].amount).toBe(1000);
    expect(expenses[0].category).toBe(dbm.DEFAULT_LABELS.driverShortfall);
    const settlement = (await db.deliverySettlements.toArray())[0];
    expect(settlement.difference).toBe(-1000);
  });

  it('sans écart ni excédent, aucune dépense', async () => {
    const { productId } = await seedProduct(10);
    const driverId = await deliveredCash(productId);
    const before = await cashTotal();
    await dbm.settleDriverCash({ driverId, counted: 4000, createdBy: 'admin' });
    expect((await cashTotal()) - before).toBe(4000);
    expect(await db.expenses.count()).toBe(0);
  });
});

describe('S13 : gardes de rôle dans la couche données', () => {
  it('un vendeur ne peut ni transférer ni ajuster le stock', async () => {
    const { productId } = await seedProduct(10);
    const w2 = await dbm.saveWarehouse({ name: 'Annexe' } as never);
    const w1 = await dbm.resolveActiveWarehouseId();
    await expect(
      dbm.saveTransfer({
        fromWarehouseId: w1, toWarehouseId: w2, lines: [{ productId, qty: 1, emptyQty: 0 }], actorRole: 'seller',
      } as never),
    ).rejects.toThrow(/droit/);
    await expect(
      dbm.saveAdjustment({ productId, fullDelta: -1, emptyDelta: 0, reason: 'x', actorRole: 'seller' } as never),
    ).rejects.toThrow(/droit/);
    await dbm.saveTransfer({
      fromWarehouseId: w1, toWarehouseId: w2, lines: [{ productId, qty: 1, emptyQty: 0 }], actorRole: 'manager',
    } as never);
  });

  it('un livreur ne peut pas enregistrer une remise de caisse', async () => {
    await expect(dbm.settleDriverCash({ counted: 0, actorRole: 'driver' })).rejects.toThrow(/droit/);
  });

  it('un propriétaire ne touche pas aux comptes administrateur', async () => {
    const auth = await import('../src/lib/auth');
    const adminId = await auth.addUser({ name: 'Boss', role: 'admin', pin: '482916' });
    await auth.addUser({ name: 'Second', role: 'admin', pin: '739105' });
    await expect(auth.updateUser(adminId, { name: 'Boss2' }, 'owner')).rejects.toThrow(/administrateur/);
    await expect(auth.removeUser(adminId, undefined, 'owner')).rejects.toThrow(/administrateur/);
    await expect(auth.addUser({ name: 'Faux', role: 'admin', pin: '582913' }, 'owner')).rejects.toThrow();
    await expect(auth.addUser({ name: 'Vend', role: 'seller', pin: '582913' }, 'seller')).rejects.toThrow(/droit/);
    await auth.addUser({ name: 'Vend', role: 'seller', pin: '582913' }, 'owner');
  });
});
