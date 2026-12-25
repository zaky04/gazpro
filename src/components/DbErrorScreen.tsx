import { Database, RefreshCw } from 'lucide-react';
import { describeDbError } from '../lib/dbstatus';

/**
 * M6 : écran affiché quand la base locale ne peut pas être ouverte au démarrage.
 * Avant, l'application s'affichait vide sans aucune explication. Ce composant ne dépend
 * pas de la base : il doit fonctionner même si elle est inutilisable.
 */
export function DbErrorScreen({ error }: { error: unknown }) {
  const info = describeDbError(error);
  return (
    <div role="alert" className="grid min-h-dvh place-items-center bg-paper px-5">
      <div className="w-full max-w-md rounded-[6px] border border-slate-200 border-t-2 border-t-clay-500 bg-surface p-6">
        <span className="grid size-9 place-items-center rounded-[4px] border border-clay-200 bg-clay-50 text-clay-700">
          <Database className="size-4.5" />
        </span>
        <h1 className="mt-3 font-serif text-[21px] font-medium leading-tight text-slate-900">
          {info.title}
        </h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-slate-700">{info.hint}</p>
        <p className="mt-3 break-words rounded-[4px] bg-slate-100 px-3 py-2 font-mono text-[12px] text-slate-600">
          {info.detail}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-[4px] tone-solid bg-brand-800 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-brand-900"
        >
          <RefreshCw className="size-4" /> Réessayer
        </button>
      </div>
    </div>
  );
}
