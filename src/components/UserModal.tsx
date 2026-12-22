import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { loadAccessConfig } from '../lib/access';
import { PermissionChecklist } from './PermissionChecklist';
import { addUser, updateUser } from '../lib/auth';
import { useAuth } from '../lib/auth-context';
import { useSettings } from '../lib/hooks';
import {
  basePermissions,
  effectivePermissions,
  EMPTY_ACCESS,
  roleDescription,
  ROLE_LABELS,
  type Permission,
} from '../lib/permissions';
import type { User, UserRole } from '../db/types';
import { Button, Field, inputCls, Modal, selectCls } from './ui';
import { useToast } from './Toast';

export function UserModal({
  user,
  onClose,
}: {
  user: User | null;
  onClose: () => void;
}) {
  const { show } = useToast();
  const { user: currentUser } = useAuth();
  const settings = useSettings();
  const isAdmin = currentUser?.role === 'admin';
  const editingAdmin = user?.role === 'admin';

  const [name, setName] = useState(user?.name ?? '');
  const [role, setRole] = useState<UserRole>(
    user?.role ?? (isAdmin ? 'seller' : 'seller'),
  );
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [active, setActive] = useState(user?.active ?? true);
  const [target, setTarget] = useState(
    user?.salesTarget ? String(user.salesTarget) : '',
  );
  const [rate, setRate] = useState(
    user?.commissionRate ? String(user.commissionRate) : '',
  );
  const [saving, setSaving] = useState(false);
  const config = useLiveQuery(() => loadAccessConfig(), [], EMPTY_ACCESS);
  const [profileId, setProfileId] = useState(user?.profileId);
  const [grants, setGrants] = useState<Permission[]>(user?.grants ?? []);
  const [revokes, setRevokes] = useState<Permission[]>(user?.revokes ?? []);
  const [showRights, setShowRights] = useState(
    Boolean(user?.grants?.length || user?.revokes?.length),
  );
  const isSelf = user !== null && user.id === currentUser?.id;
  const profile = config.profiles.find((item) => item.id === profileId);
  const base = basePermissions(role, profile, config);
  const effective = effectivePermissions({ role, profileId, grants, revokes }, config);

  // Les exceptions sont l'écart avec le niveau ou le profil choisi.
  function changeRights(next: Permission[]) {
    setGrants(next.filter((permission) => !base.includes(permission)));
    setRevokes(base.filter((permission) => !next.includes(permission)));
  }

  function chooseRole(value: string) {
    const picked = config.profiles.find((item) => `profile:${item.id}` === value);
    setRole(picked ? picked.base : (value as UserRole));
    setProfileId(picked?.id);
    setGrants([]);
    setRevokes([]);
  }

  const roleOptions: UserRole[] = isAdmin
    ? ['admin', 'owner', 'manager', 'seller', 'driver']
    : ['owner', 'manager', 'seller', 'driver'];

  async function submit() {
    if (!name.trim()) {
      show('Indiquez le nom de l’utilisateur.', 'error');
      return;
    }
    if (!user) {
      if (!/^\d{4,8}$/.test(pin)) {
        show('Le code PIN doit contenir de 4 à 8 chiffres.', 'error');
        return;
      }
      if (pin !== confirm) {
        show('Les deux codes PIN ne correspondent pas.', 'error');
        return;
      }
    } else if (pin && !/^\d{4,8}$/.test(pin)) {
      show('Le code PIN doit contenir de 4 à 8 chiffres.', 'error');
      return;
    } else if (pin && pin !== confirm) {
      show('Les deux codes PIN ne correspondent pas.', 'error');
      return;
    }

    if (!isAdmin && role === 'admin') {
      show('Seul un administrateur peut créer un compte administrateur.', 'error');
      return;
    }

    setSaving(true);
    try {
      const salesTarget = Math.max(0, Number.parseInt(target, 10) || 0);
      const commissionRate = Math.min(
        100,
        Math.max(0, Number.parseFloat(rate.replace(',', '.')) || 0),
      );
      if (user) {
        await updateUser(user.id!, {
          name,
          role,
          active,
          pin: pin || undefined,
          salesTarget,
          commissionRate,
          ...(isSelf ? {} : { profileId: profileId ?? null, grants, revokes }),
        }, currentUser?.role);
        show('Utilisateur modifié.');
      } else {
        await addUser(
          { name, role, pin, active, salesTarget, commissionRate, profileId, grants, revokes },
          currentUser?.role,
        );
        show('Utilisateur créé.');
      }
      onClose();
    } catch (error) {
      show(error instanceof Error ? error.message : 'Enregistrement impossible.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      title={user ? 'Modifier l’utilisateur' : 'Nouvel utilisateur'}
      subtitle={`Chaque personne ouvre le ${settings.labels.warehouse.toLowerCase()} avec son propre code PIN.`}
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={submit} disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="Nom complet">
          <input
            className={inputCls}
            placeholder="Ex. Awa Traoré"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
            maxLength={80}
          />
        </Field>

        <Field
          label="Niveau de droit"
          hint={profile ? `Profil créé par le magasin, comme un ${ROLE_LABELS[profile.base].toLowerCase()}.` : roleDescription(role, settings.labels)}
        >
          <select
            className={selectCls}
            value={profile ? `profile:${profile.id}` : role}
            onChange={(event) => chooseRole(event.target.value)}
            disabled={(editingAdmin && !isAdmin) || isSelf}
          >
            {roleOptions.map((value) => (
              <option key={value} value={value}>
                {ROLE_LABELS[value]}
              </option>
            ))}
            {config.profiles.map((item) => (
              <option key={item.id} value={`profile:${item.id}`}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>

        {role !== 'admin' && !isSelf ? (
          <div>
            <Button variant="outline" size="sm" onClick={() => setShowRights((value) => !value)}>
              {showRights ? 'Masquer les droits' : 'Droits de cette personne…'}
            </Button>
            {grants.length + revokes.length > 0 ? (
              <span className="ml-2 text-[12px] text-slate-500">
                {grants.length} ajouté(s), {revokes.length} retiré(s)
              </span>
            ) : null}
            {showRights ? (
              <div className="mt-2">
                <PermissionChecklist value={effective} onChange={changeRights} compareWith={base} />
              </div>
            ) : null}
          </div>
        ) : null}

        <Field
          label={`${settings.labels.salesTarget} (FCFA / mois)`}
          hint="Laisser vide ou 0 pour aucun objectif."
        >
          <input
            className={inputCls}
            type="number"
            min={0}
            step={1000}
            inputMode="numeric"
            placeholder="0"
            value={target}
            onChange={(event) => setTarget(event.target.value)}
          />
        </Field>

        <Field
          label={`${settings.labels.commission} (% du chiffre d’affaires)`}
          hint={`Ex. 2 = 2 % des ${settings.labels.sales.toLowerCase()} du mois. Laisser vide pour aucune.`}
        >
          <input
            className={inputCls}
            type="number"
            min={0}
            max={100}
            step="0.5"
            inputMode="decimal"
            placeholder="0"
            value={rate}
            onChange={(event) => setRate(event.target.value)}
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field
            label={user ? 'Nouveau PIN' : 'Code PIN'}
            hint={user ? 'Laisser vide pour conserver' : '4 à 8 chiffres'}
          >
            <input
              className={clsPin}
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={8}
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
            />
          </Field>
          <Field label="Confirmer le PIN">
            <input
              className={clsPin}
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={8}
              value={confirm}
              onChange={(event) => setConfirm(event.target.value.replace(/\D/g, ''))}
            />
          </Field>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-md border border-slate-200 px-3.5 py-2.5">
          <input
            type="checkbox"
            checked={active}
            onChange={(event) => setActive(event.target.checked)}
            className="size-4 rounded border-slate-300 text-brand-700 focus:ring-brand-500"
            disabled={editingAdmin && !isAdmin}
          />
          <span className="text-[12.5px] font-medium text-slate-700">
            Compte actif (peut se connecter)
          </span>
        </label>
      </div>
    </Modal>
  );
}

const clsPin =
  'w-full rounded-[4px] border border-slate-300 bg-surface px-3.5 py-2.5 text-center text-[15px] font-semibold tracking-[0.3em] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-brand-500 focus:ring-[3px] focus:ring-brand-500/12';
