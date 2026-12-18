import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, KeyRound, LockKeyhole, ShieldCheck, UserRound } from 'lucide-react';
import { loadUsers } from '../db/db';
import type { User, UserRole } from '../db/types';
import { useAuth } from '../lib/auth-context';
import { useSettings } from '../lib/hooks';
import { ROLE_LABELS } from '../lib/permissions';
import { cx } from '../lib/cx';
import { Button, Card, Field, inputCls } from './ui';
import { LogoFull, LogoMark } from './Logo';

const ROLE_TONES: Record<UserRole, string> = {
  admin: 'border-violet-200 bg-violet-50 text-violet-800',
  owner: 'border-clay-200 bg-clay-50 text-clay-800',
  manager: 'border-sky-200 bg-sky-50 text-sky-800',
  seller: 'border-slate-200 bg-slate-100 text-slate-600',
  driver: 'border-emerald-200 bg-emerald-50 text-emerald-800',
};

export function RoleBadge({ role, className }: { role: UserRole; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-[3px] border px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.05em]',
        ROLE_TONES[role],
        className,
      )}
    >
      {ROLE_LABELS[role]}
    </span>
  );
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function AuthShell({ children }: { children: ReactNode }) {
  const settings = useSettings();
  return (
    <div className="min-h-dvh bg-paper lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
      <aside className="relative hidden overflow-hidden bg-brand-950 px-12 py-10 text-paper lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -top-28 size-[420px] rounded-full border border-white/10"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-36 -left-28 size-[380px] rounded-full border border-white/[0.06]"
        />

        <LogoFull
          name={settings.storeName}
          subtitle={settings.labels.warehouse}
          tone="light"
        />

        <div className="relative max-w-md">
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-clay-300">
            Le comptoir, en clair
          </p>
          <h1 className="mt-4 text-[44px] font-normal leading-[1.03] text-paper">
            Chaque bouteille.
            <br />
            Chaque crédit.
            <br />
            Chaque tournée.
          </h1>
          <p className="mt-5 max-w-sm text-[13.5px] leading-relaxed text-white/55">
            Un carnet de dépôt pour tenir le stock, les consignes, les comptes et les livraisons —
            même quand le réseau s’arrête.
          </p>
        </div>

        <div className="relative flex items-center justify-between border-t border-white/10 pt-5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/35">
          <span>Hors ligne · données locales</span>
          <span>{new Date().getFullYear()}</span>
        </div>
      </aside>

      <main className="flex min-h-dvh items-center justify-center px-5 py-10">
        <div className="w-full max-w-[400px]">
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <LogoMark className="size-9" />
            <div className="leading-tight">
              <p className="font-serif text-[19px] font-medium tracking-[-0.01em] text-slate-900">
                {settings.storeName}
              </p>
              <p className="mt-1 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                {settings.labels.warehouse} · hors ligne
              </p>
            </div>
          </div>
          {children}
          <p className="mt-5 text-center text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500">
            Données locales · fonctionne hors ligne
          </p>
        </div>
      </main>
    </div>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const { user, loading, setupRequired, recoveryAdmins, locked } = useAuth();

  if (loading) {
    return (
      <div className="grid min-h-dvh place-items-center bg-paper">
        <div className="flex flex-col items-center gap-3">
          <LogoMark className="size-9 animate-pulse" />
          <p className="text-[12px] text-slate-500">Ouverture du magasin…</p>
        </div>
      </div>
    );
  }

  if (setupRequired) return <SetupScreen />;
  if (recoveryAdmins.length > 0) return <RecoveryScreen admins={recoveryAdmins} />;
  if (!user) return <LoginScreen />;
  return (
    <>
      {/* Le contenu reste monté pendant le verrouillage : aucune saisie en cours n'est perdue. */}
      <div inert={locked} aria-hidden={locked}>
        {children}
      </div>
      {locked ? <LockScreen /> : null}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*                  Verrouillage après inactivité (S7)                        */
/* -------------------------------------------------------------------------- */

function LockScreen() {
  const { user, unlock, logout } = useAuth();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setChecking(true);
    try {
      await unlock(pin);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Déverrouillage impossible.');
      setPin('');
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[200] overflow-y-auto bg-paper" role="dialog" aria-modal="true" aria-label="Écran verrouillé">
      <AuthShell>
        <Card className="border-t-2 border-t-clay-500 p-6">
          <form onSubmit={submit}>
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-[4px] bg-slate-100 text-slate-600">
                <LockKeyhole className="size-4.5" />
              </span>
              <div className="min-w-0">
                <h1 className="font-serif text-[20px] font-medium leading-tight text-slate-900">
                  Session verrouillée
                </h1>
                <p className="mt-0.5 truncate text-[12px] text-slate-500">
                  {user?.name} · saisissez votre code PIN pour reprendre.
                </p>
              </div>
            </div>
            <div className="mt-4">
              <Field label="Code PIN">
                <input
                  className={cx(inputCls, 'text-center text-lg font-semibold tracking-[0.5em]')}
                  type="password"
                  inputMode="numeric"
                  autoComplete="current-password"
                  maxLength={8}
                  value={pin}
                  onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
                  autoFocus
                />
              </Field>
            </div>
            {error ? (
              <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[12px] font-medium text-red-700">
                {error}
              </p>
            ) : null}
            <Button type="submit" className="mt-4 w-full" size="lg" disabled={checking || pin.length < 4}>
              <LockKeyhole className="size-4" />
              {checking ? 'Vérification…' : 'Déverrouiller'}
            </Button>
            <button
              type="button"
              onClick={logout}
              className="mt-3 w-full text-center text-[12px] font-medium text-slate-500 hover:text-slate-700"
            >
              Changer d’utilisateur
            </button>
            <p className="mt-3 text-center text-[11px] leading-snug text-slate-500">
              Votre saisie en cours est conservée tant que vous ne changez pas d’utilisateur.
            </p>
          </form>
        </Card>
      </AuthShell>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*          Récupération : sauvegarde importée sans empreintes de PIN         */
/* -------------------------------------------------------------------------- */

function RecoveryScreen({ admins }: { admins: User[] }) {
  const { recover } = useAuth();
  const [selectedId, setSelectedId] = useState<number>(admins[0].id!);
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (pin !== confirm) {
      setError('Les deux codes PIN ne correspondent pas.');
      return;
    }
    setSaving(true);
    try {
      await recover(selectedId, pin);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Récupération impossible.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AuthShell>
      <Card className="border-t-2 border-t-clay-500 p-6">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-[4px] border border-brand-100 bg-brand-50 text-brand-700">
            <ShieldCheck className="size-4.5" />
          </span>
          <div>
            <h1 className="font-serif text-[22px] font-medium leading-tight text-slate-900">
              Définir un code PIN
            </h1>
            <p className="mt-0.5 text-[12px] text-slate-500">
              La sauvegarde importée ne contient pas les codes PIN. Choisissez un administrateur et
              son nouveau code.
            </p>
          </div>
        </div>
        <form className="mt-5 space-y-3.5" onSubmit={submit}>
          <Field label="Administrateur">
            <select
              className={inputCls}
              value={selectedId}
              onChange={(event) => setSelectedId(Number(event.target.value))}
            >
              {admins.map((admin) => (
                <option key={admin.id} value={admin.id}>
                  {admin.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code PIN" hint="4 à 8 chiffres">
              <input
                className={cx(inputCls, 'text-center tracking-[0.3em]')}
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
                className={cx(inputCls, 'text-center tracking-[0.3em]')}
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={8}
                value={confirm}
                onChange={(event) => setConfirm(event.target.value.replace(/\D/g, ''))}
              />
            </Field>
          </div>
          {error ? (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[12px] font-medium text-red-700">
              {error}
            </p>
          ) : null}
          <Button type="submit" className="w-full" size="lg" disabled={saving}>
            <LockKeyhole className="size-4" />
            {saving ? 'Enregistrement…' : 'Enregistrer et entrer'}
          </Button>
          <p className="text-center text-[11px] leading-snug text-slate-500">
            Ensuite, définissez les PIN des autres comptes dans Équipe.
          </p>
        </form>
      </Card>
    </AuthShell>
  );
}

/* -------------------------------------------------------------------------- */
/*                          Première mise en service                          */
/* -------------------------------------------------------------------------- */

function SetupScreen() {
  const { setup } = useAuth();
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Indiquez votre nom.');
      return;
    }
    if (!/^\d{4,8}$/.test(pin)) {
      setError('Le code PIN doit contenir de 4 à 8 chiffres.');
      return;
    }
    if (pin !== confirm) {
      setError('Les deux codes PIN ne correspondent pas.');
      return;
    }
    setSaving(true);
    try {
      await setup(name, pin);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Création du compte impossible.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AuthShell>
      <Card className="border-t-2 border-t-clay-500 p-6">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-[4px] border border-brand-100 bg-brand-50 text-brand-700">
            <ShieldCheck className="size-4.5" />
          </span>
          <div>
            <h1 className="font-serif text-[22px] font-medium leading-tight text-slate-900">
              Première mise en service
            </h1>
            <p className="mt-0.5 text-[12px] text-slate-500">
              Créez le compte administrateur du magasin.
            </p>
          </div>
        </div>

        <form className="mt-5 space-y-3.5" onSubmit={submit}>
          <Field label="Nom de l’administrateur">
            <input
              className={inputCls}
              placeholder="Ex. Jean Koffi"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoFocus
              autoComplete="name"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code PIN" hint="4 à 8 chiffres">
              <input
                className={cx(inputCls, 'text-center tracking-[0.3em]')}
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
                className={cx(inputCls, 'text-center tracking-[0.3em]')}
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={8}
                value={confirm}
                onChange={(event) => setConfirm(event.target.value.replace(/\D/g, ''))}
              />
            </Field>
          </div>

          {error ? (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[12px] font-medium text-red-700">
              {error}
            </p>
          ) : null}

          <Button type="submit" className="w-full" size="lg" disabled={saving}>
            <LockKeyhole className="size-4" />
            {saving ? 'Création…' : 'Créer mon compte'}
          </Button>
          <p className="text-center text-[11px] leading-snug text-slate-500">
            Ce compte pourra ensuite créer les comptes propriétaire, gérant et vendeur dans
            Paramètres → Utilisateurs.
          </p>
        </form>
      </Card>
    </AuthShell>
  );
}

/* -------------------------------------------------------------------------- */
/*                                 Connexion                                  */
/* -------------------------------------------------------------------------- */

function LoginScreen() {
  const { login } = useAuth();
  const users = useLiveQuery(async () => loadUsers(), [], [] as User[]);
  const activeUsers = useMemo(() => users.filter((user) => user.active), [users]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const selected = activeUsers.find((user) => user.id === selectedId) ?? null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!selected) return;
    setError(null);
    setChecking(true);
    try {
      await login(selected.id!, pin);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Connexion impossible.');
      setPin('');
    } finally {
      setChecking(false);
    }
  }

  return (
    <AuthShell>
      <Card className="border-t-2 border-t-clay-500 p-6">
        {!selected ? (
          <>
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-[4px] border border-brand-100 bg-brand-50 text-brand-700">
                <UserRound className="size-4.5" />
              </span>
              <div>
                <h1 className="font-serif text-[22px] font-medium leading-tight text-slate-900">
                  Connexion
                </h1>
                <p className="mt-0.5 text-[12px] text-slate-500">
                  Choisissez votre compte, puis saisissez votre code PIN.
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              {activeUsers.length === 0 ? (
                <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-3 text-[12px] text-amber-800">
                  Aucun compte actif. Demandez à l’administrateur de réactiver un utilisateur.
                </p>
              ) : (
                activeUsers.map((user) => (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(user.id!);
                      setPin('');
                      setError(null);
                    }}
                    className="flex w-full items-center gap-3 rounded-[4px] border border-slate-200 bg-surface px-3 py-2.5 text-left transition hover:border-brand-300 hover:bg-brand-50/40"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-[4px] bg-slate-100 text-[11px] font-semibold text-slate-600">
                      {initials(user.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-slate-800">
                        {user.name}
                      </span>
                      <RoleBadge role={user.role} className="mt-1" />
                    </span>
                    <KeyRound className="size-4 text-slate-300" />
                  </button>
                ))
              )}
            </div>
          </>
        ) : (
          <form onSubmit={submit}>
            <button
              type="button"
              onClick={() => {
                setSelectedId(null);
                setPin('');
                setError(null);
              }}
              className="mb-4 inline-flex items-center gap-1 text-[12px] font-medium text-slate-500 hover:text-slate-700"
            >
              <ArrowLeft className="size-3.5" /> Changer d’utilisateur
            </button>

            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-[4px] bg-slate-100 text-[12px] font-semibold text-slate-600">
                {initials(selected.name)}
              </span>
              <div className="min-w-0">
                <p className="truncate font-serif text-[18px] font-medium text-slate-900">
                  {selected.name}
                </p>
                <RoleBadge role={selected.role} className="mt-1" />
              </div>
            </div>

            <div className="mt-4">
              <Field label="Code PIN">
                <input
                  className={cx(inputCls, 'text-center text-lg font-semibold tracking-[0.5em]')}
                  type="password"
                  inputMode="numeric"
                  autoComplete="current-password"
                  maxLength={8}
                  value={pin}
                  onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
                  autoFocus
                />
              </Field>
            </div>

            {error ? (
              <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[12px] font-medium text-red-700">
                {error}
              </p>
            ) : null}

            <Button
              type="submit"
              className="mt-4 w-full"
              size="lg"
              disabled={checking || pin.length < 4}
            >
              <LockKeyhole className="size-4" />
              {checking ? 'Vérification…' : 'Se connecter'}
            </Button>
          </form>
        )}
      </Card>
    </AuthShell>
  );
}
