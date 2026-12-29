/** Audit du 29 décembre 2026 : droits dans la couche données, transfert, caisse, import, doubles envois. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cashTotal, db, dbm, fundCash, resetDb, seedProduct } from './helpers';
import { saveProduct, saveSupplier } from '../src/db/catalog';
import { loadDemoData } from '../src/db/demo';
import { requireActor, setActorRole, setActorUserId } from '../src/lib/actor';
import { ACCESS_KEY, saveRolePermissions } from '../src/lib/access';
import { addUser, authenticate, changeOwnPin, hashPin, randomSalt, removeUser, updateUser } from '../src/lib/auth';
import { buildBackupBlob, downloadBackup, importBackup } from '../src/lib/backup';
import { exportStockCsv } from '../src/lib/exports';
import type { UserRole } from '../src/db/types';

function as(role: UserRole | undefined, userId?: number) {
  requireActor(Boolean(role));
  setActorRole(role);
  setActorUserId(userId);
}

const DENIED = /pas le droit/;
const sell = (productId: number, unitPrice?: number) =>
  dbm.saveSale({ mode: 'exchange', lines: [{ productId, qty: 1, unitPrice }] });
const newCustomer = async (name = 'Awa') =>
  (await db.customers.add({ name, active: true, createdAt: new Date().toISOString() } as never)) as number;
const fulfilled = async (runs: Promise<unknown>[]) =>
  (await Promise.allSettled(runs)).filter((r) => r.status === 'fulfilled').length;

beforeEach(async () => {
  as(undefined);
  await resetDb();
});
afterEach(() => as(undefined));

describe('droits dans la couche données', () => {
  it('refuse au livreur tout ce qui ne le concerne pas', async () => {
    const { productId, supplierId } = await seedProduct(10);
    const customerId = await newCustomer();
    as('driver', 99);
    const attempts: (() => Promise<unknown>)[] = [
      () => sell(productId),
      () => dbm.saveDelivery({ mode: 'exchange', customerName: 'X', items: [{ productId, qty: 1 }] }),
      () => dbm.cancelDelivery(1),
      () => dbm.updateDelivery(1, { note: 'x' }),
      () => dbm.recordCreditPayment({ customerId, amount: 100 }),
      () => dbm.recordSupplierPayment({ supplierId, amount: 100 }),
      () => dbm.saveSettings({ storeName: 'X' }),
      () => dbm.saveWarehouse({ name: 'X' }),
      () => dbm.deleteWarehouse(1),
      () => dbm.setActiveWarehouse(1),
      () => dbm.saveCustomer({ name: 'X' }),
      () => dbm.deleteCustomer(customerId),
      () => dbm.saveCreditReminder({ customerId, amount: 1, channel: 'call' }),
      () => dbm.deleteCreditReminder(1),
      () => dbm.saveEmptyReturn({ productId, qty: 1, depositRefund: 0 }),
      () => dbm.createInventory({}),
      () => dbm.updateInventoryCounts(1, []),
      () => dbm.deleteInventory(1),
      () => dbm.saveCommissionPayment({ userId: 1, period: '2026-01', amount: 1 }),
      () => saveProduct({ salePrice: 1 }, productId),
      () => saveSupplier({ name: 'X' }),
      () => loadDemoData(),
      () => buildBackupBlob(),
    ];
    for (const attempt of attempts) await expect(attempt()).rejects.toThrow(DENIED);
  });

  it('laisse le vendeur faire son travail mais pas brader', async () => {
    const { productId } = await seedProduct(10);
    as('seller', 99);
    await sell(productId, 2000);
    await sell(productId, 2500);
    await expect(sell(productId, 1)).rejects.toThrow(/Prix refusé/);
    await expect(
      dbm.saveDelivery({ mode: 'exchange', customerName: 'X', items: [{ productId, qty: 1, unitPrice: 1 }] }),
    ).rejects.toThrow(/Prix refusé/);
    await dbm.saveDelivery({ mode: 'exchange', customerName: 'X', items: [{ productId, qty: 1, unitPrice: 2000 }] });
    await expect(buildBackupBlob()).rejects.toThrow(DENIED);
    await dbm.saveSettings({ lastBackupAt: new Date().toISOString() });
  });

  it('accepte le prix négocié du client', async () => {
    const { productId } = await seedProduct(10);
    const customerId = await newCustomer();
    await dbm.setCustomerPrice({ customerId, productId, price: 1800 });
    as('seller', 99);
    await dbm.saveSale({ mode: 'exchange', paymentMode: 'credit', customerId, lines: [{ productId, qty: 1, unitPrice: 1800 }] });
  });

  it('un livreur ne valide que ses livraisons, et le peut sans droit de vente', async () => {
    const { productId } = await seedProduct(10);
    const mine = await addUser({ name: 'Moi', role: 'driver', pin: '5829' });
    const other = await addUser({ name: 'Autre', role: 'driver', pin: '7351' });
    const order = (driverId: number) =>
      dbm.saveDelivery({ mode: 'exchange', customerName: 'X', driverId, items: [{ productId, qty: 1 }] });
    const [a, b] = [await order(mine), await order(other)];
    as('driver', mine);
    await expect(dbm.validateDelivery(b)).rejects.toThrow(/autre livreur/);
    await dbm.validateDelivery(a);
    expect((await db.deliveries.get(a))?.status).toBe('delivered');
  });
});

describe('annulation de transfert', () => {
  async function transfer() {
    const { productId } = await seedProduct(10);
    const main = (await db.warehouses.toArray())[0].id!;
    const second = await dbm.saveWarehouse({ name: 'B' });
    const id = await dbm.saveTransfer({ fromWarehouseId: main, toWarehouseId: second, lines: [{ productId, qty: 5, emptyQty: 0 }] });
    return { productId, main, second, id };
  }

  it('inverse les mouvements, marque le transfert et le journalise', async () => {
    const { productId, main, second, id } = await transfer();
    const movements = await db.stockMovements.count();
    await dbm.deleteTransfer(id, undefined, 'Patron');
    expect((await dbm.getProductStock(productId, main)).full).toBe(10);
    expect((await dbm.getProductStock(productId, second)).full).toBe(0);
    expect(await db.stockMovements.count()).toBe(movements + 2);
    expect((await db.transfers.get(id))?.voidedBy).toBe('Patron');
    expect((await db.auditLog.toArray()).some((e) => e.entity === 'transfer')).toBe(true);
    await expect(dbm.deleteTransfer(id)).rejects.toThrow(/déjà annulée/);
  });

  it('est refusée si les bouteilles sont vendues à l’arrivée', async () => {
    const { productId, second, id } = await transfer();
    await dbm.saveSale({ mode: 'exchange', warehouseId: second, lines: [{ productId, qty: 1 }] });
    await expect(dbm.deleteTransfer(id)).rejects.toThrow(/n’a plus assez/);
    expect((await dbm.getProductStock(productId, second)).full).toBe(4);
  });

  it('est refusée pour un autre jour', async () => {
    const { id } = await transfer();
    await db.transfers.update(id, { date: new Date(Date.now() - 3 * 86_400_000).toISOString() });
    await expect(dbm.deleteTransfer(id)).rejects.toThrow(/du jour/);
  });
});

describe('caisse et doubles envois', () => {
  it('n’annule pas une livraison prépayée dont l’argent est sorti', async () => {
    const { productId } = await seedProduct(10);
    const id = await dbm.saveDelivery({ mode: 'exchange', customerName: 'X', paymentTiming: 'order', items: [{ productId, qty: 2 }] });
    await dbm.saveCashEntry({ direction: 'out', amount: await cashTotal(), label: 'vidage' });
    await expect(dbm.cancelDelivery(id)).rejects.toThrow(/Solde insuffisant/);
    expect(await cashTotal()).toBe(0);
    expect((await db.deliveries.get(id))?.status).toBe('pending');
  });

  it('ne rembourse l’acompte qu’une fois', async () => {
    const { productId } = await seedProduct(10);
    const id = await dbm.saveDelivery({ mode: 'exchange', customerName: 'X', paymentTiming: 'order', items: [{ productId, qty: 2 }] });
    expect(await fulfilled([dbm.cancelDelivery(id), dbm.cancelDelivery(id)])).toBe(1);
    expect(await cashTotal()).toBe(0);
  });

  it('commission, consigne, sortie de caisse, ajustement', async () => {
    const { productId } = await seedProduct(10);
    await fundCash(100_000);
    const userId = await addUser({ name: 'V', role: 'seller', pin: '5829', commissionRate: 10 });
    await dbm.saveSale({ mode: 'exchange', createdBy: 'V', lines: [{ productId, qty: 5 }] });
    const pay = () => dbm.saveCommissionPayment({ userId, period: dbm.monthKeyOf(), amount: 1000 });
    expect(await fulfilled([pay(), pay()])).toBe(1);

    const customerId = await newCustomer();
    await dbm.saveSale({ mode: 'with_bottle', customerId, lines: [{ productId, qty: 1 }] });
    const refund = () => dbm.saveEmptyReturn({ productId, qty: 1, depositRefund: 6000, customerId });
    expect(await fulfilled([refund(), refund()])).toBe(1);

    const all = await cashTotal();
    const out = () => dbm.saveCashEntry({ direction: 'out', amount: all, label: 'x' });
    expect(await fulfilled([out(), out()])).toBe(1);

    const stock = (await dbm.getProductStock(productId)).full;
    const adjust = () => dbm.saveAdjustment({ productId, fullDelta: -stock, emptyDelta: 0, reason: 'x' });
    expect(await fulfilled([adjust(), adjust()])).toBe(1);
  });
});

describe('import par un compte non administrateur', () => {
  it('ne remplace ni les comptes, ni les codes, ni les droits', async () => {
    const adminId = await addUser({ name: 'Admin', role: 'admin', pin: '5829' });
    const ownerId = await addUser({ name: 'Proprio', role: 'owner', pin: '7351' });
    const data = JSON.parse(await (await buildBackupBlob()).text());
    const salt = randomSalt();
    Object.assign(data.users[0], { pinSalt: salt, pinHash: await hashPin('2468', salt) });
    data.users.push(
      { id: 50, name: 'Intrus', role: 'admin', active: true, pinSalt: salt, pinHash: data.users[0].pinHash },
      { id: 51, name: 'Ancien vendeur', role: 'seller', active: true, pinHash: '', pinSalt: '', grants: ['users.manage'] },
    );
    data.settings.push({ key: ACCESS_KEY, value: JSON.stringify({ roles: { seller: ['users.manage'] }, profiles: [] }) });

    as('owner', ownerId);
    await importBackup(JSON.stringify(data));
    as(undefined);

    await expect(authenticate(adminId, '2468')).rejects.toThrow(/incorrect/);
    await authenticate(adminId, '5829');
    expect(await db.users.get(50)).toBeUndefined();
    expect(await db.users.get(51)).toMatchObject({ active: false, pinHash: '' });
    expect((await db.users.get(51))?.grants).toBeUndefined();
    expect(await db.settings.get(ACCESS_KEY)).toBeUndefined();
  });
});

describe('journal d’audit', () => {
  const entries = async (action: string) =>
    (await db.auditLog.toArray()).filter((e) => e.action === action).map((e) => e.summary);

  it('trace les changements de prix, sans montant d’achat', async () => {
    const { productId } = await seedProduct(10);
    const customerId = await newCustomer();
    await saveProduct({ salePrice: 2600, purchasePrice: 1234 }, productId);
    await saveProduct({ salePrice: 2600 }, productId);
    await dbm.setCustomerPrice({ customerId, productId, price: 1800 });
    await dbm.setCustomerPrice({ customerId, productId, price: 0 });
    await dbm.updateCustomer(customerId, { priceLevel: 'wholesale' });
    const lines = await entries('price_change');
    expect(lines).toHaveLength(4);
    expect(lines[0]).toMatch(/→ 2600/);
    expect(lines.join()).not.toContain('1234');
  });

  it('trace les comptes, les droits et les codes sans jamais écrire un code', async () => {
    const id = await addUser({ name: 'V', role: 'seller', pin: '5829' });
    await updateUser(id, { role: 'manager', pin: '7351' });
    await updateUser(id, { salesTarget: 10 });
    await changeOwnPin(id, '7351', '8264');
    await updateUser(id, { active: false });
    await saveRolePermissions('seller', ['sale.create']);
    await removeUser(id);
    expect(await entries('access_change')).toHaveLength(5);
    expect(await entries('pin_change')).toHaveLength(2);
    expect(JSON.stringify(await db.auditLog.toArray())).not.toMatch(/5829|7351|8264|pbkdf2/i);
  });
});

describe('journal d’audit : exports', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('trace la sauvegarde et les fichiers CSV', async () => {
    await seedProduct(1);
    const link = { click: () => {}, remove: () => {} };
    vi.stubGlobal('document', { createElement: () => ({ ...link }), body: { appendChild: () => {} } });
    vi.stubGlobal('window', { setTimeout: () => 0 });
    await downloadBackup();
    await exportStockCsv();
    const lines = (await db.auditLog.toArray()).filter((e) => e.action === 'export').map((e) => e.summary);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe('Sauvegarde téléchargée');
    expect(lines[1]).toMatch(/gazpro-stock-/);
  });
});
