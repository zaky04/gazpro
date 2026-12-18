import type { StoreSettings } from '../db/types';

/** NIF / RCCM de l'entreprise, affichés sur les documents si l'option est activée. */
export function legalIdsLine(store: Pick<StoreSettings, 'showLegalIds' | 'nif' | 'rccm'>): string {
  if (!store.showLegalIds) return '';
  return [store.nif.trim() && `NIF ${store.nif.trim()}`, store.rccm.trim() && `RCCM ${store.rccm.trim()}`]
    .filter(Boolean)
    .join(' · ');
}

export function LegalIds({ store }: { store: Pick<StoreSettings, 'showLegalIds' | 'nif' | 'rccm'> }) {
  const line = legalIdsLine(store);
  return line ? <p className="text-[12px] text-slate-500">{line}</p> : null;
}
