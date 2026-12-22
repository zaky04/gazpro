import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setActorRole } from '../src/lib/actor';
import { applyGuidedSetup, type SetupInput } from '../src/db/setup';
import { exportBackupText, importBackup } from '../src/lib/backup';
import { safeColor, safePhoto } from '../src/lib/brand';
import { plural } from '../src/lib/format';
import { cashTotal, db, dbm, resetDb } from './helpers';

beforeEach(async () => {
  await resetDb();
  setActorRole(undefined);
});
afterEach(() => setActorRole(undefined));

const input = (over: Partial<SetupInput> = {}): SetupInput => ({
  storeName: 'Chez Awa',
  supplierName: 'Grossiste',
  brands: [{ name: 'Marque A', color: '#c62828' }],
  products: [
    { brand: 'Marque A', size: '6 kg', salePrice: 2000, purchasePrice: 1800, depositPrice: 6000, full: 10, empty: 4 },
  ],
  cash: 25_000,
  labels: dbm.DEFAULT_LABELS,
  ...over,
});

describe('mise en service guidée', () => {
  it('crée le catalogue, le stock de départ et la caisse', async () => {
    await expect(applyGuidedSetup(input())).resolves.toEqual({ products: 1 });
    const [row] = await dbm.loadStock();
    expect(row).toMatchObject({ brandName: 'Marque A', brandColor: '#c62828', full: 10, empty: 4, salePrice: 2000 });
    expect(await cashTotal()).toBe(25_000);
    expect(await dbm.loadCashBalance()).toBe(25_000);
    expect((await dbm.getSettings()).storeName).toBe('Chez Awa');
    expect(await db.suppliers.count()).toBe(1);
  });

  it('relancée, ne double ni le stock, ni l’argent, ni les produits', async () => {
    await applyGuidedSetup(input());
    await expect(applyGuidedSetup(input())).resolves.toEqual({ products: 0 });
    expect(await db.products.count()).toBe(1);
    expect(await db.brands.count()).toBe(1);
    expect(await db.suppliers.count()).toBe(1);
    expect((await dbm.loadStock())[0].full).toBe(10);
    expect(await cashTotal()).toBe(25_000);
  });

  it('ajoute une photo même quand la journée est fermée, sans toucher au stock ni à la caisse', async () => {
    await applyGuidedSetup(input());
    const { dayKey } = await import('../src/lib/dates');
    await dbm.closeDay({ day: dayKey(new Date()), countedCash: 25_000 });
    await applyGuidedSetup(
      input({ brands: [{ name: 'Marque A', photo: 'data:image/jpeg;base64,BBBB' }], products: [], cash: 0 }),
    );
    expect((await db.brands.toArray())[0]).toMatchObject({ color: '#c62828', photo: 'data:image/jpeg;base64,BBBB' });
    await expect(applyGuidedSetup(input({ cash: 100 }))).rejects.toThrow();
  });

  it('n’écrit rien quand une réponse est invalide ou le compte non autorisé', async () => {
    const bad = input();
    bad.products[0].salePrice = 0;
    await expect(applyGuidedSetup(bad)).rejects.toThrow(/prix de vente/);
    setActorRole('seller');
    await expect(applyGuidedSetup(input())).rejects.toThrow();
    expect(await db.brands.count()).toBe(0);
    expect(await db.cashMovements.count()).toBe(0);
  });

  it('garde couleur, photo et messages vocaux dans la sauvegarde', async () => {
    await applyGuidedSetup(input());
    const [brand] = await db.brands.toArray();
    await db.brands.update(brand.id!, { photo: 'data:image/jpeg;base64,AAAA' });
    await db.settings.put({ key: 'voice:cashOk', value: 'data:audio/webm;base64,AAAA' });
    const text = await exportBackupText();
    await resetDb();
    await importBackup(text);
    expect((await db.brands.toArray())[0]).toMatchObject({ color: '#c62828', photo: 'data:image/jpeg;base64,AAAA' });
    expect((await db.settings.get('voice:cashOk'))?.value).toBe('data:audio/webm;base64,AAAA');
  });
});

describe('petites aides', () => {
  it('accorde au singulier et au pluriel', () => {
    expect(plural(1, 'Vente', 'Ventes')).toBe('vente');
    expect(plural(0, 'Vente', 'Ventes')).toBe('vente');
    expect(plural(2, 'Vente', 'Ventes')).toBe('ventes');
  });

  it('refuse une image venue d’internet', () => {
    expect(safePhoto('https://exemple.test/x.png')).toBeUndefined();
    expect(safeColor('url(x)')).toBeUndefined();
  });
});
