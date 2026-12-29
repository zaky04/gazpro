import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db, resetDb, seedProduct } from './helpers';
import { addUser } from '../src/lib/auth';
import { requireActor, setActorRole, setActorUserId } from '../src/lib/actor';
import { buildBackupBlob, clearHistory, importBackup } from '../src/lib/backup';
import { authorizeWipe, LEGACY_WIPE_KEY, newWipeWord } from '../src/lib/wipe-guard';

const PIN = '5829';
let adminId: number;

function as(role: 'admin' | 'owner' | undefined, id?: number) {
  requireActor(Boolean(role));
  setActorRole(role);
  setActorUserId(id);
}

beforeEach(async () => {
  await resetDb();
  await seedProduct(5);
  adminId = await addUser({ name: 'Admin', role: 'admin', pin: PIN });
  as('admin', adminId);
});
afterEach(() => as(undefined));

const reset = () => authorizeWipe({ action: 'reset', pin: PIN, word: newWipeWord().toLowerCase() });

describe('verrou de suppression', () => {
  it('refuse d’effacer ou d’importer sans le PIN et le mot affiché', async () => {
    const file = await (await buildBackupBlob()).text();
    await expect(clearHistory()).rejects.toThrow(/verrouillée/);
    await expect(importBackup(file)).rejects.toThrow(/verrouillée/);
    await expect(authorizeWipe({ action: 'reset', pin: '0001', word: newWipeWord() })).rejects.toThrow(/PIN/);
    newWipeWord();
    await expect(authorizeWipe({ action: 'reset', pin: PIN, word: 'EFFACER' })).rejects.toThrow(/mot/);
    await expect(clearHistory()).rejects.toThrow(/verrouillée/);
  });

  it('tire un mot différent et ne l’accepte qu’une fois', async () => {
    const word = newWipeWord();
    expect(word).toMatch(/^[A-Z]{6}$/);
    expect(new Set(Array.from({ length: 20 }, newWipeWord)).size).toBeGreaterThan(1);
    const current = newWipeWord();
    await authorizeWipe({ action: 'reset', pin: PIN, word: current });
    await expect(authorizeWipe({ action: 'reset', pin: PIN, word: current })).rejects.toThrow(/mot/);
  });

  it('une autorisation ne sert qu’une fois et pour la seule opération demandée', async () => {
    const file = await (await buildBackupBlob()).text();
    await reset();
    await expect(importBackup(file)).rejects.toThrow(/verrouillée/);
    await reset();
    await clearHistory();
    await expect(clearHistory()).rejects.toThrow(/verrouillée/);
  });

  it('refuse le propriétaire', async () => {
    const ownerId = await addUser({ name: 'Proprio', role: 'owner', pin: '7351' }, 'admin');
    as('owner', ownerId);
    await expect(authorizeWipe({ action: 'reset', pin: '7351', word: newWipeWord() })).rejects.toThrow(
      /administrateur/,
    );
    await expect(clearHistory()).rejects.toThrow();
  });

  it('n’exporte ni ne reprend l’ancien mot de passe de suppression', async () => {
    await db.settings.put({ key: LEGACY_WIPE_KEY, value: 'empreinte' });
    const data = JSON.parse(await (await buildBackupBlob()).text());
    expect(data.settings.map((row: { key: string }) => row.key)).not.toContain(LEGACY_WIPE_KEY);
    data.settings.push({ key: LEGACY_WIPE_KEY, value: 'piege' });
    as(undefined);
    await importBackup(JSON.stringify(data));
    expect(await db.settings.get(LEGACY_WIPE_KEY)).toBeUndefined();
  });
});
