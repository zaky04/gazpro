import { beforeEach, describe, expect, it } from 'vitest';
import { db, resetDb } from './helpers';
import {
  buildBackup,
  clearHistory,
  exportBackupText,
  importBackup,
  isEncryptedBackup,
  PassphraseRequiredError,
  readBackup,
} from '../src/lib/backup';
import { decryptText, encryptText, WrongPassphraseError } from '../src/lib/vault';
import { authenticate, hashPin, pinlessAdmins, recoverAdminPin } from '../src/lib/auth';

beforeEach(async () => {
  await resetDb();
});

async function addAdmin(pin = '4821') {
  const salt = 'seltest';
  return (await db.users.add({
    name: 'Admin', role: 'admin', pinHash: await hashPin(pin, salt), pinSalt: salt,
    active: true, createdAt: new Date().toISOString(),
  } as never)) as number;
}

describe('S2 : chiffrement par mot de passe', () => {
  it('chiffre puis déchiffre, et refuse un mauvais mot de passe', async () => {
    const env = await encryptText('{"a":1}', 'motdepasse-solide');
    expect(JSON.stringify(env)).not.toContain('"a"');
    expect(await decryptText(env, 'motdepasse-solide')).toBe('{"a":1}');
    await expect(decryptText(env, 'autre-mot-de-passe')).rejects.toBeInstanceOf(WrongPassphraseError);
  });

  it('refuse un fichier dont les paramètres ont été modifiés', async () => {
    const env = await encryptText('secret', 'motdepasse-solide');
    const tampered = { ...env, iterations: env.iterations + 1 };
    await expect(decryptText(tampered, 'motdepasse-solide')).rejects.toBeInstanceOf(WrongPassphraseError);
  });

  it('refuse un mot de passe trop court et des itérations abusives', async () => {
    await expect(encryptText('x', 'court')).rejects.toThrow(/au moins/);
    const env = await encryptText('x', 'motdepasse-solide');
    await expect(decryptText({ ...env, iterations: 999_999_999 }, 'motdepasse-solide')).rejects.toThrow(/hors limites/);
  });

  it('la sauvegarde en clair ne contient aucune empreinte de PIN', async () => {
    await addAdmin();
    const raw = await exportBackupText();
    expect(raw).not.toContain('pbkdf2');
    expect(isEncryptedBackup(raw)).toBe(false);
  });

  it('la sauvegarde chiffrée conserve les PIN et se restaure avec le mot de passe', async () => {
    await addAdmin('4821');
    const raw = await exportBackupText('motdepasse-solide');
    expect(isEncryptedBackup(raw)).toBe(true);
    expect(raw).not.toContain('Admin');
    await expect(importBackup(raw)).rejects.toBeInstanceOf(PassphraseRequiredError);
    await expect(importBackup(raw, 'mauvais-mot-de-passe')).rejects.toBeInstanceOf(WrongPassphraseError);
    await resetDb();
    await importBackup(raw, 'motdepasse-solide');
    const user = (await db.users.toArray())[0];
    await expect(authenticate(user.id!, '4821')).resolves.toMatchObject({ name: 'Admin' });
  });

  it('import d’une sauvegarde en clair : les PIN locaux du même compte sont conservés', async () => {
    const id = await addAdmin('4821');
    const raw = await exportBackupText();
    await importBackup(raw);
    await expect(authenticate(id, '4821')).resolves.toMatchObject({ name: 'Admin' });
  });

  it('import en clair sur un appareil vierge : compte sans PIN, récupération possible', async () => {
    await addAdmin('4821');
    const raw = await exportBackupText();
    await resetDb();
    await importBackup(raw);
    const user = (await db.users.toArray())[0];
    await expect(authenticate(user.id!, '4821')).rejects.toThrow(/pas de code PIN/);
    expect(await pinlessAdmins()).toHaveLength(1);
    await expect(recoverAdminPin(user.id!, '1234')).rejects.toThrow(/trop simple/);
    await recoverAdminPin(user.id!, '4821');
    await expect(authenticate(user.id!, '4821')).resolves.toBeTruthy();
    // La récupération n'est plus possible une fois un administrateur doté d'un PIN.
    expect(await pinlessAdmins()).toHaveLength(0);
    await expect(recoverAdminPin(user.id!, '9275')).rejects.toThrow(/possède déjà/);
  });
});

describe('S4/S5 : journal d’audit préservé', () => {
  it('la remise à zéro conserve le journal et y ajoute une entrée', async () => {
    await db.auditLog.add({ at: new Date().toISOString(), action: 'void', entity: 'sale', summary: 'ancienne annulation' } as never);
    await clearHistory();
    const log = await db.auditLog.toArray();
    expect(log.map((e) => e.action).sort()).toEqual(['reset', 'void']);
  });

  it('l’import conserve les entrées locales absentes de la sauvegarde, sans doublon', async () => {
    await addAdmin();
    await db.auditLog.add({ at: '2026-01-01T00:00:00.000Z', action: 'void', entity: 'sale', summary: 'dans la sauvegarde' } as never);
    const raw = await exportBackupText();
    await db.auditLog.add({ at: '2026-02-02T00:00:00.000Z', action: 'void', entity: 'sale', summary: 'locale seulement' } as never);
    await importBackup(raw);
    const summaries = (await db.auditLog.toArray()).map((e) => e.summary).sort();
    expect(summaries.filter((s) => s === 'dans la sauvegarde')).toHaveLength(1);
    expect(summaries).toContain('locale seulement');
  });

  it('readBackup valide sans rien écrire', async () => {
    await addAdmin();
    const raw = await exportBackupText();
    await resetDb();
    await readBackup(raw);
    expect(await db.users.count()).toBe(0);
    await expect(readBackup('pas du json')).rejects.toThrow(/JSON valide/);
    expect((await buildBackup()).users).toEqual([]);
  });
});
