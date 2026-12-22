import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setActorRole } from '../src/lib/actor';
import { loadDemoData } from '../src/db/demo';
import { ensureSeeded } from '../src/db/seed';
import { exportBackupText, importBackup } from '../src/lib/backup';
import { changeFor, countTotal, parseDenominations } from '../src/lib/cash';
import { db, dbm, fundCash, resetDb, seedProduct } from './helpers';

beforeEach(async () => {
  await resetDb();
  setActorRole(undefined);
});
afterEach(() => setActorRole(undefined));

describe('droits du vendeur sur les clients', () => {
  it('ignore le plafond et le tarif choisis, et bloque le crédit par défaut', async () => {
    const { productId } = await seedProduct();
    setActorRole('seller');
    const id = await dbm.saveCustomer({ name: 'Awa', creditLimit: 900_000, priceLevel: 'wholesale' });
    const customer = (await db.customers.get(id))!;
    expect(customer.creditLimit).toBeUndefined();
    expect(customer.priceLevel).toBeUndefined();
    expect(customer.creditBlocked).toBe(true);
    await expect(
      dbm.saveSale({ mode: 'exchange', paymentMode: 'credit', customerId: id, lines: [{ productId, qty: 1 }] }),
    ).rejects.toThrow(/non autorisé/);
  });

  it('applique le plafond par défaut quand le patron en a fixé un', async () => {
    await dbm.saveSettings({ newCustomerCreditLimit: 5000 });
    setActorRole('seller');
    const id = await dbm.saveCustomer({ name: 'Koffi' });
    const customer = (await db.customers.get(id))!;
    expect(customer.creditLimit).toBe(5000);
    expect(customer.creditBlocked).toBeUndefined();
  });

  it('refuse de modifier une fiche ou un prix négocié', async () => {
    const id = await dbm.saveCustomer({ name: 'Yao' });
    setActorRole('seller');
    await expect(dbm.updateCustomer(id, { creditLimit: 1 })).rejects.toThrow();
    await expect(dbm.setCustomerPrice({ customerId: id, productId: 1, price: 1 })).rejects.toThrow();
  });

  it('le gérant ouvre le crédit', async () => {
    setActorRole('seller');
    const id = await dbm.saveCustomer({ name: 'Grace' });
    setActorRole('manager');
    await dbm.updateCustomer(id, { creditBlocked: false, creditLimit: 10_000 });
    expect((await db.customers.get(id))!.creditBlocked).toBeUndefined();
  });
});

describe('démonstration sur un dépôt neuf', () => {
  it('crée son catalogue marqué « (démo) » puis les opérations', async () => {
    await ensureSeeded();
    await loadDemoData('Patron');
    const products = await db.products.toArray();
    expect(products.map((p) => p.name)).toEqual(['B6 (démo)', 'B12 (démo)']);
    expect(await db.sales.count()).toBeGreaterThan(0);
  });
});

describe('caisse du mode simple', () => {
  it('lit les billets, compte et rend la monnaie', () => {
    expect(parseDenominations('500, 10000;500 100 abc')).toEqual([10000, 500, 100]);
    expect(countTotal({ 10000: 2, 500: 3 })).toBe(21500);
    expect(changeFor(5000, 2000)).toBe(3000);
    expect(changeFor(1000, 2000)).toBe(-1000);
  });

  it('attend le même montant que la clôture', async () => {
    await fundCash(12_000);
    await fundCash(4_000, 'wave');
    const { dayKey } = await import('../src/lib/dates');
    expect(await dbm.expectedCashFor(dayKey(new Date()))).toBe(12_000);
  });
});

describe('non-régression du changement', () => {
  it('garde le crédit ouvert aux fiches existantes (sans le nouveau champ)', async () => {
    const { productId } = await seedProduct();
    const id = (await db.customers.add({ name: 'Ancien', active: true, createdAt: new Date().toISOString() } as never)) as number;
    setActorRole('seller');
    await dbm.saveSale({ mode: 'exchange', paymentMode: 'credit', customerId: id, lines: [{ productId, qty: 1 }] });
    expect(await db.sales.count()).toBe(1);
  });

  it('ne bloque pas les ventes au comptant d’un client sans crédit', async () => {
    const { productId } = await seedProduct();
    setActorRole('seller');
    const id = await dbm.saveCustomer({ name: 'Fatou' });
    await dbm.saveSale({ mode: 'exchange', paymentMode: 'cash', customerId: id, lines: [{ productId, qty: 1 }] });
    expect(await db.sales.count()).toBe(1);
  });

  it('refuse aussi la commande de livraison à crédit', async () => {
    const { productId } = await seedProduct();
    setActorRole('seller');
    const id = await dbm.saveCustomer({ name: 'Ali' });
    await expect(
      dbm.saveDelivery({ customerId: id, mode: 'exchange', paymentMode: 'credit', items: [{ productId, qty: 1 }], lines: [{ productId, qty: 1 }] } as never),
    ).rejects.toThrow(/non autorisé/);
  });

  it('respecte le choix « crédit non autorisé » à la création par un gérant', async () => {
    setActorRole('manager');
    const id = await dbm.saveCustomer({ name: 'Bakary', creditBlocked: true });
    expect((await db.customers.get(id))!.creditBlocked).toBe(true);
  });

  it('conserve les nouveaux champs après sauvegarde et restauration', async () => {
    await dbm.saveSettings({ simpleMode: true, voiceEnabled: true, newCustomerCreditLimit: 7000, cashDenominations: '1000,500' });
    await dbm.saveCustomer({ name: 'Mariam', creditBlocked: true });
    const text = await exportBackupText();
    await resetDb();
    await importBackup(text);
    const settings = await dbm.getSettings();
    expect(settings).toMatchObject({ simpleMode: true, voiceEnabled: true, newCustomerCreditLimit: 7000, cashDenominations: '1000,500' });
    expect((await db.customers.toArray())[0].creditBlocked).toBe(true);
  });

  it('laisse les réglages d’une ancienne base à leurs valeurs désactivées', async () => {
    await ensureSeeded();
    await db.settings.bulkDelete(['simpleMode', 'voiceEnabled', 'cashDenominations', 'newCustomerCreditLimit']);
    const settings = await dbm.getSettings();
    expect(settings.simpleMode).toBe(false);
    expect(settings.voiceEnabled).toBe(false);
    expect(settings.cashDenominations).toContain('10000');
    expect(settings.labels.owedToMe).toBe('On me doit');
  });
});
