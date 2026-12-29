import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useDbOutdated } from '../lib/dbstatus';
import { usePwaUpdate } from '../lib/pwa';
import { canBackup } from '../lib/backup';
import { Button } from './ui';

/**
 * Bandeau discret quand une nouvelle version a été téléchargée en arrière-plan.
 * Jamais de rechargement automatique : une vente en cours ne doit pas être perdue.
 * H4 : avant d'installer, une copie de sécurité des données est téléchargée.
 */
export function UpdateBanner() {
  const { needRefresh, bannerDismissed, applying, updateError, applyUpdate, dismissUpdateBanner } =
    usePwaUpdate();
  const outdated = useDbOutdated();

  if (outdated) {
    return (
      <div
        role="alert"
        className="mb-4 flex flex-col gap-2.5 rounded-[5px] border border-red-200 border-l-[3px] border-l-red-600 bg-red-50 px-3.5 py-3 text-slate-800 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-700" />
          <div>
            <p className="font-serif text-[15px] font-medium leading-tight text-slate-900">
              Cette fenêtre doit être rechargée
            </p>
            <p className="mt-0.5 text-[12.5px] leading-snug text-slate-700">
              GazPro a été mis à jour dans un autre onglet ou une autre fenêtre. N’enregistrez plus rien ici :
              rechargez d’abord. Vos données sont intactes.
            </p>
          </div>
        </div>
        <div className="shrink-0 pl-6 sm:pl-0">
          <Button size="sm" onClick={() => window.location.reload()}>
            <RefreshCw className="size-3.5" /> Recharger
          </Button>
        </div>
      </div>
    );
  }

  if (!needRefresh || bannerDismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[5px] border border-clay-200 border-l-[3px] border-l-clay-500 bg-clay-50/80 px-3.5 py-2 sm:mb-4 sm:py-3 text-slate-800 shadow-[0_1px_0_rgba(30,37,45,0.03)]"
    >
      <div className="flex min-w-[10rem] flex-1 items-start gap-2.5">
        <RefreshCw className="mt-0.5 size-4 shrink-0 text-clay-600" />
        <div>
          <p className="font-serif text-[15px] font-medium leading-tight text-slate-900">
            Nouvelle version prête
          </p>
          <p className="mt-0.5 text-[12px] leading-snug text-slate-600">
            {!canBackup() ? (
              applying ? 'Installation…' : 'Vos données restent sur cet appareil.'
            ) : applying ? (
              'Copie de sécurité de vos données, puis installation…'
            ) : (
              <>
                <span className="sm:hidden">Une copie sera téléchargée : gardez-la.</span>
                <span className="hidden sm:inline">
                  Une copie de sécurité de vos données sera téléchargée avant l’installation. Gardez ce fichier.
                </span>
              </>
            )}
          </p>
          {updateError ? (
            <p role="alert" className="mt-1.5 text-[12px] leading-snug font-medium text-red-700">
              {updateError}
            </p>
          ) : null}
        </div>
      </div>
      <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-1.5">
        <Button size="sm" variant="ghost" onClick={dismissUpdateBanner} disabled={applying}>
          Plus tard
        </Button>
        {updateError ? (
          <Button size="sm" variant="outline" onClick={() => void applyUpdate({ skipBackup: true })}>
            Installer sans copie
          </Button>
        ) : null}
        <Button size="sm" onClick={() => void applyUpdate()} disabled={applying}>
          <RefreshCw className="size-3.5" /> {updateError ? 'Réessayer' : 'Recharger'}
        </Button>
      </div>
    </div>
  );
}
