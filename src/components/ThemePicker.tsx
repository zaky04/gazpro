import { useAuth } from '../lib/auth-context';
import { cx } from '../lib/cx';
import { normalizeTheme, saveUserTheme, THEMES } from '../lib/theme';
import { Modal } from './ui';

/** Choix du thème du compte connecté, appliqué immédiatement. */
export function ThemePicker() {
  const { user } = useAuth();
  if (!user) return null;
  const current = normalizeTheme(user.theme);
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {THEMES.map((theme) => (
        <button
          key={theme.id}
          type="button"
          aria-pressed={current === theme.id}
          onClick={() => void saveUserTheme(user.id!, theme.id)}
          className={cx(
            'rounded-[5px] border p-2 text-left transition',
            current === theme.id ? 'border-brand-600 ring-2 ring-brand-500/40' : 'border-slate-200 hover:border-slate-400',
          )}
        >
          <span className="block overflow-hidden rounded-[4px] border border-slate-200" aria-hidden>
            <span className="block h-3" style={{ background: theme.bar }} />
            <span className="block p-1.5" style={{ background: theme.page }}>
              <span className="flex items-center gap-1.5 rounded-[3px] p-1.5" style={{ background: theme.surface }}>
                <span className="h-2 flex-1 rounded-full" style={{ background: theme.bar }} />
                <span className="h-2 w-4 rounded-full" style={{ background: theme.accent }} />
              </span>
            </span>
          </span>
          <span className="mt-2 block text-[12.5px] font-semibold text-slate-800">{theme.name}</span>
          <span className="block text-[12px] leading-snug text-slate-500">{theme.hint}</span>
        </button>
      ))}
    </div>
  );
}

export function ThemeModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Apparence" subtitle="Votre choix vous suit à chaque connexion.">
      <ThemePicker />
    </Modal>
  );
}
