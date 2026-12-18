import { beforeEach, describe, expect, it } from 'vitest';
import { db, resetDb, seedProduct } from './helpers';
import { BACKUP_TABLES, buildBackup, buildBackupBlob, exportBackupText, importBackup } from '../src/lib/backup';

beforeEach(resetDb);

async function seedMany(count: number) {
  const now = new Date().toISOString();
  const rows = Array.from({ length: count }, (_, i) => ({
    date: now,
    type: 'cash_in',
    amount: 100 + i,
    label: `Apport ${i} « accentué » \\ "guillemets"`,
    createdAt: now,
  }));
  await db.cashMovements.bulkAdd(rows as never[]);
}

describe('H1 : export compact par lots', () => {
  it('liste toutes les tables de la base', () => {
    const real = db.tables.map((t) => t.name).sort();
    expect([...BACKUP_TABLES].sort()).toEqual(real);
  });

  it('produit exactement le même contenu que l’ancien export, sur plusieurs pages', async () => {
    await seedProduct(5);
    await seedMany(4500); // > 2 pages de 2 000 lignes
    await db.users.add({ name: 'Admin', role: 'admin', pinHash: 'secret', pinSalt: 'sel', active: true, createdAt: new Date().toISOString() } as never);
    const streamed = JSON.parse(await (await buildBackupBlob()).text());
    const reference = JSON.parse(JSON.stringify(await buildBackup()));
    delete streamed.exportedAt;
    delete reference.exportedAt;
    expect(streamed.cashMovements).toHaveLength(await db.cashMovements.count());
    expect(streamed.cashMovements.length).toBeGreaterThan(4500);
    expect(streamed).toEqual(reference);
  });

  it('n’expose jamais les empreintes de PIN et reste compact', async () => {
    await db.users.add({ name: 'Admin', role: 'admin', pinHash: 'secret', pinSalt: 'sel', active: true, createdAt: new Date().toISOString() } as never);
    const text = await exportBackupText();
    expect(text).not.toContain('secret');
    expect(text).not.toContain('\n  '); // plus d'indentation
  });

  it('reste importable et conserve les montants', async () => {
    await seedProduct(5);
    await seedMany(2500);
    await db.users.add({ name: 'Admin', role: 'admin', pinHash: 'x', pinSalt: 'y', active: true, createdAt: new Date().toISOString() } as never);
    const raw = await exportBackupText();
    const count = await db.cashMovements.count();
    const before = (await db.cashMovements.toArray()).reduce((s, m) => s + m.amount, 0);
    await resetDb();
    await importBackup(raw);
    expect(await db.cashMovements.count()).toBe(count);
    expect((await db.cashMovements.toArray()).reduce((s, m) => s + m.amount, 0)).toBe(before);
  });
});
