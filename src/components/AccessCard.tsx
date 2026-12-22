import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Pencil, Plus, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react';
import { deleteProfile, loadAccessConfig, saveProfile, saveRolePermissions } from '../lib/access';
import { useAuth } from '../lib/auth-context';
import {
  EMPTY_ACCESS,
  ROLE_LABELS,
  ROLE_PERMISSIONS,
  type AccessProfile,
  type EditableRole,
  type Permission,
  type ProfileBase,
} from '../lib/permissions';
import { confirmDialog } from './Dialog';
import { PermissionChecklist } from './PermissionChecklist';
import { useToast } from './Toast';
import { Button, Card, CardHeader, Field, inputCls, Modal, selectCls } from './ui';

const ROLES: EditableRole[] = ['owner', 'manager', 'seller', 'driver'];
const BASES: ProfileBase[] = ['seller', 'manager', 'driver'];

type Editing =
  | { kind: 'role'; role: EditableRole }
  | { kind: 'profile'; profile?: AccessProfile }
  | null;

/** Droits de chaque niveau et profils créés par le magasin. */
export function AccessCard() {
  const { user, isRole } = useAuth();
  const { show } = useToast();
  const config = useLiveQuery(() => loadAccessConfig(), [], EMPTY_ACCESS);
  const [editing, setEditing] = useState<Editing>(null);

  // Ni les droits du propriétaire ni ceux de son propre niveau (hors administrateur).
  const lockedRole = (role: EditableRole) =>
    !isRole('admin') && (role === 'owner' || (role === user?.role && !user.profileId));

  async function run(action: () => Promise<unknown>, success: string) {
    try {
      await action();
      show(success);
    } catch (error) {
      show(error instanceof Error ? error.message : 'Enregistrement impossible.', 'error');
    }
  }

  async function reset(role: EditableRole) {
    const ok = await confirmDialog({
      title: `Droits d’origine : ${ROLE_LABELS[role]}`,
      message: 'Les modifications apportées à ce niveau seront effacées.',
      confirmLabel: 'Rétablir',
    });
    if (ok) await run(() => saveRolePermissions(role, null, user?.role), 'Droits d’origine rétablis.');
  }

  async function remove(profile: AccessProfile) {
    const ok = await confirmDialog({
      title: `Supprimer le profil « ${profile.name} »`,
      message: 'Aucun compte ne doit plus l’utiliser.',
      confirmLabel: 'Supprimer',
    });
    if (ok) await run(() => deleteProfile(profile.id, user?.role), 'Profil supprimé.');
  }

  const row = (
    key: string,
    title: string,
    detail: string,
    locked: boolean,
    edit: () => void,
    extra: React.ReactNode,
  ) => (
    <li key={key} className="flex items-center gap-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold text-slate-800">{title}</p>
        <p className="text-[12px] text-slate-500">{detail}</p>
      </div>
      {extra}
      <Button variant="ghost" size="sm" onClick={edit} disabled={locked} aria-label={`Droits : ${title}`}>
        <Pencil className="size-3.5" /> Droits
      </Button>
    </li>
  );

  return (
    <Card className="mt-4">
      <CardHeader
        title="Droits et profils"
        subtitle="Ce que chaque niveau peut faire. Les exceptions d’une seule personne se règlent sur sa fiche."
        action={
          <Button size="sm" variant="outline" onClick={() => setEditing({ kind: 'profile' })}>
            <Plus className="size-3.5" /> Nouveau profil
          </Button>
        }
      />
      <div className="p-4 pt-1 sm:p-5 sm:pt-1">
        <div className="mb-2 flex items-center gap-2 text-[12px] text-slate-500">
          <ShieldCheck className="size-4 shrink-0 text-brand-700" />
          L’administrateur garde toujours tous les droits.
        </div>
        <ul className="divide-y divide-slate-100">
          {ROLES.map((role) =>
            row(
              role,
              ROLE_LABELS[role],
              config.roles[role] ? 'Droits modifiés' : 'Droits d’origine',
              lockedRole(role),
              () => setEditing({ kind: 'role', role }),
              config.roles[role] ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={lockedRole(role)}
                  onClick={() => reset(role)}
                >
                  <RotateCcw className="size-3.5" /> Rétablir
                </Button>
              ) : null,
            ),
          )}
          {config.profiles.map((profile) => {
            const own = !isRole('admin') && user?.profileId === profile.id;
            return row(
              profile.id,
              profile.name,
              `Profil créé · comme un ${ROLE_LABELS[profile.base].toLowerCase()}`,
              own,
              () => setEditing({ kind: 'profile', profile }),
              <Button
                variant="ghost"
                size="sm"
                disabled={own}
                onClick={() => remove(profile)}
                aria-label={`Supprimer le profil ${profile.name}`}
              >
                <Trash2 className="size-3.5" />
              </Button>,
            );
          })}
        </ul>
      </div>
      {editing ? (
        <AccessEditor
          editing={editing}
          initial={
            editing.kind === 'role'
              ? (config.roles[editing.role] ?? ROLE_PERMISSIONS[editing.role])
              : (editing.profile?.permissions ?? config.roles.seller ?? ROLE_PERMISSIONS.seller)
          }
          roles={config.roles}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Card>
  );
}

function AccessEditor({
  editing,
  initial,
  roles,
  onClose,
}: {
  editing: NonNullable<Editing>;
  initial: Permission[];
  roles: Partial<Record<EditableRole, Permission[]>>;
  onClose: () => void;
}) {
  const { user, can, isRole } = useAuth();
  const { show } = useToast();
  const profile = editing.kind === 'profile' ? editing.profile : undefined;
  // Un nouveau profil ne part que des droits que son auteur possède.
  const [permissions, setPermissions] = useState<Permission[]>(() =>
    editing.kind === 'profile' && !profile ? initial.filter((p) => isRole('admin') || can(p)) : initial,
  );
  const [name, setName] = useState(profile?.name ?? '');
  const [base, setBase] = useState<ProfileBase>(profile?.base ?? 'seller');
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      if (editing.kind === 'role') {
        await saveRolePermissions(editing.role, permissions, user?.role);
      } else {
        await saveProfile({ id: profile?.id, name, base, permissions }, user?.role);
      }
      show('Droits enregistrés.');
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
      title={
        editing.kind === 'role'
          ? `Droits : ${ROLE_LABELS[editing.role]}`
          : profile
            ? `Profil : ${profile.name}`
            : 'Nouveau profil'
      }
      subtitle={
        editing.kind === 'role'
          ? 'S’applique à tous les comptes de ce niveau.'
          : 'Attribuez ensuite ce profil depuis la fiche de l’utilisateur.'
      }
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={save} disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        {editing.kind === 'profile' ? (
          <>
            <Field label="Nom du profil">
              <input
                className={inputCls}
                value={name}
                maxLength={40}
                placeholder="Ex. Vendeur de confiance"
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            {!profile ? (
              <Field
                label="Fonctionne comme un"
                hint="Un livreur ne voit que ses propres tournées. Ce choix ne se change plus ensuite."
              >
                <select
                  className={selectCls}
                  value={base}
                  onChange={(event) => {
                    const next = event.target.value as ProfileBase;
                    setBase(next);
                    setPermissions(
                      (roles[next] ?? ROLE_PERMISSIONS[next]).filter((p) => isRole('admin') || can(p)),
                    );
                  }}
                >
                  {BASES.map((value) => (
                    <option key={value} value={value}>
                      {ROLE_LABELS[value]}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
          </>
        ) : null}
        <PermissionChecklist value={permissions} onChange={setPermissions} />
      </div>
    </Modal>
  );
}
