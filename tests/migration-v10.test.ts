import { describe, expect, it } from 'vitest';
import Dexie from 'dexie';

// Une base v9 existante est migrée en v10 sans perte, ventes rattachées à leur auteur.
describe('migration v9 → v10', () => {
  it('rattache createdById quand le nom est unique et conserve les données', async () => {
    await Dexie.delete('gazpro-db');
    const old = new Dexie('gazpro-db');
    old.version(9).stores({ users: '++id, name, role, active', sales: '++id, date, mode', settings: 'key' });
    await old.open();
    await old.table('users').bulkAdd([
      { name: 'Nadia', role: 'seller', active: true },
      { name: 'Doublon', role: 'seller', active: true },
      { name: 'doublon', role: 'seller', active: true },
    ]);
    await old.table('sales').bulkAdd([
      { date: '2026-12-01', mode: 'exchange', createdBy: 'nadia', total: 2000, gasTotal: 2000 },
      { date: '2026-12-01', mode: 'exchange', createdBy: 'Doublon', total: 2000, gasTotal: 2000 },
      { date: '2026-12-01', mode: 'exchange', createdBy: 'Inconnu', total: 2000, gasTotal: 2000 },
    ]);
    old.close();

    const { db } = await import('../src/db/db');
    await db.open();
    expect(db.verno).toBe(10);
    const sales = await db.sales.toArray();
    expect(sales).toHaveLength(3);
    expect(sales[0].createdById).toBeTypeOf('number'); // nom unique
    expect(sales[1].createdById).toBeUndefined(); // ambigu : repli sur le nom
    expect(sales[2].createdById).toBeUndefined();
    expect(sales.every((s) => s.voidedAt === undefined)).toBe(true);
    expect(await db.auditLog.count()).toBe(0);
  });
});
