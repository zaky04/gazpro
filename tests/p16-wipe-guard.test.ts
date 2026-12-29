import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db, resetDb, seedProduct } from './helpers';
import { addUser } from '../src/lib/auth';
import { requireActor, setActorRole, setActorUserId } from '../src/lib/actor';
import { buildBackupBlob, clearHistory, importBackup } from '../src/lib/backup';
import { authorizeWipe, saveWipePassword, WIPE_GUARD_KEY } from '../src/lib/wipe-guard';

const PIN = '5829';
const PASSWORD = 'suppression-2026';
let adminId: number;

function as(role: 'admin' | 'owner' | undefined, id?: number) {
  requireActor(Boolean(role));
  setActorRole(role);
  setActorUserId(id);
}

beforeEach(async () => {
  localStorage?.clear?.();
  await resetDb();
  await seedProduct(5);
  adminId = await addUser({ name: 'Admin', role: 'admin', pin: PIN });
  as('admin', adminId);
});
afterEach(() => as(undefined));

const reset = () => authorizeWipe({ action: 'reset', pin: PIN, password: PASSWORD, word: 'effacer' });

describe('verrou de suppression', () => {
  it('refuse d’effacer ou d’importer sans les trois preuves', async () => {
    const file = await (await buildBackupBlob()).text();
    await expect(clearHistory()).rejects.toThrow(/verrouillée/);
    await expect(importBackup(file)).rejects.toThrow(/verrouillée/);
    await expect(reset()).rejects.toThrow(/Définissez/);

    await saveWipePassword({ pin: PIN, password: PASSWORD });
    const base = { action: 'reset' as const, pin: PIN, password: PASSWORD, word: 'EFFACER' };
    await expect(authorizeWipe({ ...base, pin: '0001' })).rejects.toThrow(/PIN/);
    await expect(authorizeWipe({ ...base, password: 'autre-chose' })).rejects.toThrow(/incorrect/);
    await expect(authorizeWipe({ ...base, word: 'oui' })).rejects.toThrow(/EFFACER/);
    await expect(clearHistory()).rejects.toThrow(/verrouillée/);
  });

  it('une autorisation ne sert qu’une fois et pour la seule opération demandée', async () => {
    await saveWipePassword({ pin: PIN, password: PASSWORD });
    const file = await (await buildBackupBlob()).text();
    await reset();
    await expect(importBackup(file)).rejects.toThrow(/verrouillée/);
    await reset();
    await clearHistory();
    await expect(clearHistory()).rejects.toThrow(/verrouillée/);
  });

  it('refuse le propriétaire et exige l’ancien mot de passe pour en changer', async () => {
    await saveWipePassword({ pin: PIN, password: PASSWORD });
    await expect(saveWipePassword({ pin: PIN, password: 'nouveau-mot-2026' })).rejects.toThrow(/incorrect/);
    const ownerId = await addUser({ name: 'Proprio', role: 'owner', pin: '7351' }, 'admin');
    as('owner', ownerId);
    await expect(authorizeWipe({ action: 'reset', pin: '7351', password: PASSWORD, word: 'EFFACER' })).rejects.toThrow(
      /administrateur/,
    );
    await expect(clearHistory()).rejects.toThrow();
  });

  it('ne part dans aucune sauvegarde et survit à un import', async () => {
    await saveWipePassword({ pin: PIN, password: PASSWORD });
    const file = await (await buildBackupBlob()).text();
    expect(file).not.toContain(WIPE_GUARD_KEY + '","value');
    expect(JSON.parse(file).settings.map((row: { key: string }) => row.key)).not.toContain(WIPE_GUARD_KEY);
    as(undefined);
    await importBackup(file);
    expect(await db.settings.get(WIPE_GUARD_KEY)).toBeDefined();
  });
});
