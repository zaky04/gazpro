import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db, resetDb } from './helpers';
import { assertRoleCan } from '../src/db/db';
import { deleteProfile, loadAccessConfig, saveProfile, saveRolePermissions } from '../src/lib/access';
import { addUser, removeUser, updateUser } from '../src/lib/auth';
import { setActorRole, setActorUserId } from '../src/lib/actor';
import {
  canVoidDocument,
  effectivePermissions,
  EMPTY_ACCESS,
  normalizePermissions,
  ROLE_PERMISSIONS,
} from '../src/lib/permissions';

/** Ouvre la « session » d'un compte, comme le fait AuthProvider. */
async function signIn(id: number) {
  const user = (await db.users.get(id))!;
  setActorRole(user.role, effectivePermissions(user, await loadAccessConfig()));
  setActorUserId(id);
}

let admin: number;
let sellerA: number;
let sellerB: number;

beforeEach(async () => {
  await resetDb();
  admin = await addUser({ name: 'Admin', role: 'admin', pin: '4821' }, 'admin');
  sellerA = await addUser({ name: 'A', role: 'seller', pin: '4822' }, 'admin');
  sellerB = await addUser({ name: 'B', role: 'seller', pin: '4823' }, 'admin');
});

afterEach(() => {
  setActorRole(undefined);
  setActorUserId(undefined);
});

describe('droits sur mesure', () => {
  it('sans réglage, chaque niveau garde ses droits d’origine', () => {
    for (const role of ['owner', 'manager', 'seller', 'driver'] as const) {
      expect([...effectivePermissions({ role }, EMPTY_ACCESS)].sort()).toEqual([...ROLE_PERMISSIONS[role]].sort());
    }
  });

  it('un droit accordé au vendeur A ne l’est pas au vendeur B', async () => {
    await signIn(admin);
    await updateUser(sellerA, { grants: ['purchase.manage'] }, 'admin');
    await signIn(sellerA);
    expect(() => assertRoleCan(undefined, 'purchase.manage')).not.toThrow();
    await signIn(sellerB);
    expect(() => assertRoleCan(undefined, 'purchase.manage')).toThrow();
  });

  it('modifier le niveau vendeur vaut pour tous les vendeurs, retraits compris', async () => {
    await signIn(admin);
    await saveRolePermissions('seller', ['dashboard.view', 'sale.create', 'expense.manage'], 'admin');
    await updateUser(sellerB, { revokes: ['sale.create'] }, 'admin');
    const config = await loadAccessConfig();
    expect(effectivePermissions((await db.users.get(sellerA))!, config)).toContain('expense.manage');
    expect(effectivePermissions((await db.users.get(sellerB))!, config)).not.toContain('sale.create');
    await saveRolePermissions('seller', null, 'admin');
    expect((await loadAccessConfig()).roles.seller).toBeUndefined();
  });

  it('un profil créé s’attribue, et ne se supprime pas tant qu’il sert', async () => {
    await signIn(admin);
    const id = await saveProfile({ name: 'Vendeur de confiance', base: 'seller', permissions: ['dashboard.view', 'records.delete'] }, 'admin');
    await updateUser(sellerA, { role: 'seller', profileId: id }, 'admin');
    const user = (await db.users.get(sellerA))!;
    expect(effectivePermissions(user, await loadAccessConfig())).toEqual(['dashboard.view', 'records.delete']);
    await expect(deleteProfile(id, 'admin')).rejects.toThrow(/attribué/);
    await updateUser(sellerA, { profileId: null }, 'admin');
    await deleteProfile(id, 'admin');
    expect((await loadAccessConfig()).profiles).toHaveLength(0);
  });

  it('les droits sans leur prérequis sont ignorés, la remise à zéro reste à l’administrateur', () => {
    expect(normalizePermissions(['stock.adjust'])).toEqual([]);
    expect(effectivePermissions({ role: 'seller', grants: ['data.reset'] }, EMPTY_ACCESS)).not.toContain('data.reset');
  });

  it('annuler suit les droits réels de la personne', async () => {
    await signIn(admin);
    await updateUser(sellerA, { grants: ['records.delete'] }, 'admin');
    await signIn(sellerA);
    expect(canVoidDocument('seller', new Date())).toBe(true);
    expect(canVoidDocument('seller', new Date('2020-01-01'))).toBe(false);
    await signIn(sellerB);
    expect(canVoidDocument('seller', new Date())).toBe(false);
  });

  it('on ne se donne pas de droits et on ne distribue pas ceux qu’on n’a pas', async () => {
    await signIn(admin);
    await updateUser(sellerA, { grants: ['users.manage', 'settings.view'] }, 'admin');
    const owner = await addUser({ name: 'Patron', role: 'owner', pin: '4824' }, 'admin');
    await signIn(sellerA);
    await expect(updateUser(sellerA, { grants: ['users.manage', 'settings.view', 'purchase.manage'] }, 'seller')).rejects.toThrow();
    await expect(updateUser(sellerB, { grants: ['purchase.manage'] }, 'seller')).rejects.toThrow(/pas vous-même/);
    await expect(updateUser(sellerB, { role: 'manager' }, 'seller')).rejects.toThrow(/pas vous-même/);
    await expect(updateUser(owner, { pin: '9753' }, 'seller')).rejects.toThrow(/pas vous-même/);
    await expect(removeUser(owner, sellerA, 'seller')).rejects.toThrow(/pas vous-même/);
    await expect(saveRolePermissions('seller', [], 'seller')).rejects.toThrow(/propre niveau/);
    await expect(saveRolePermissions('driver', ['purchase.manage'], 'seller')).rejects.toThrow(/pas vous-même/);
    // Ce qui reste dans ses droits est permis.
    await updateUser(sellerB, { revokes: ['sale.create'] }, 'seller');
  });

  it('le propriétaire ne modifie pas les droits du niveau propriétaire', async () => {
    const owner = await addUser({ name: 'Patron', role: 'owner', pin: '4824' }, 'admin');
    await signIn(owner);
    await expect(saveRolePermissions('owner', ['dashboard.view'], 'owner')).rejects.toThrow(/administrateur/);
    await saveRolePermissions('seller', ['dashboard.view'], 'owner');
  });
});
