import { RefreshCw } from 'lucide-react';
import { usePwaUpdate } from '../lib/pwa';
import { Button } from './ui';

/**
 * Bandeau discret quand une nouvelle version a été téléchargée en arrière-plan.
 * Jamais de rechargement automatique : une vente en cours ne doit pas être perdue.
 */
export function UpdateBanner() {
  const { needRefresh, bannerDismissed, applyUpdate, dismissUpdateBanner } = usePwaUpdate();
  if (!needRefresh || bannerDismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="mb-4 flex flex-col gap-2.5 rounded-[5px] border border-clay-200 border-l-[3px] border-l-clay-500 bg-clay-50/80 px-3.5 py-3 text-slate-800 shadow-[0_1px_0_rgba(30,37,45,0.03)] sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-2.5">
        <RefreshCw className="mt-0.5 size-4 shrink-0 text-clay-600" />
        <div>
          <p className="font-serif text-[15px] font-medium leading-tight text-slate-900">
            Nouvelle version prête
          </p>
          <p className="mt-0.5 text-[11.5px] leading-snug text-slate-500">
            Rechargez l’application pour l’installer. Vos données locales ne sont pas modifiées.
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5 pl-6 sm:pl-0">
        <Button size="sm" variant="ghost" onClick={dismissUpdateBanner}>
          Plus tard
        </Button>
        <Button size="sm" onClick={() => void applyUpdate()}>
          <RefreshCw className="size-3.5" /> Recharger
        </Button>
      </div>
    </div>
  );
}
