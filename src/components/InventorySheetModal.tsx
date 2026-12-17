import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import type { Inventory, StoreSettings } from '../db/types';
import { Button } from './ui';
import { LogoMark } from './Logo';
import { formatDate } from '../lib/format';

/**
 * Feuille de comptage imprimable : une ligne par produit, le théorique connu
 * et des cases vierges à remplir au stylo pendant le comptage physique.
 */
export function InventorySheetModal({
  inventory,
  store,
  onClose,
}: {
  inventory: Inventory;
  store: StoreSettings;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const totalFull = inventory.lines.reduce((sum, line) => sum + line.expectedFull, 0);
  const totalEmpty = inventory.lines.reduce((sum, line) => sum + line.expectedEmpty, 0);
  const isClosed = inventory.status === 'closed';

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center">
      <div className="no-print absolute inset-0 bg-ink/55 backdrop-blur-[2px]" onClick={onClose} />
      <div id="receipt-print" className="a4 relative z-10 w-full overflow-y-auto sm:max-w-3xl">
        <div className="receipt-card mx-auto w-full max-h-[92dvh] overflow-y-auto rounded-t-[6px] border border-slate-200 bg-white p-5 shadow-[0_24px_60px_-20px_rgba(30,37,45,0.4)] sm:rounded-[6px]">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <LogoMark className="size-11" />
              <div className="leading-tight">
                <p className="text-[17px] font-semibold text-slate-900">{store.storeName}</p>
                <p className="text-[11px] text-slate-500">
                  {store.labels.inventory} {inventory.number ?? ''} · {formatDate(inventory.date)}
                </p>
                <p className="text-[11px] text-slate-500">
                  Compté par : ______________________
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="no-print -mr-1 -mt-1 grid size-8 place-items-center rounded-md text-slate-400 hover:bg-slate-100"
              aria-label="Fermer"
            >
              <X className="size-4.5" />
            </button>
          </div>

          <div className="mt-4 rounded-md border border-dashed border-slate-300 px-3.5 py-3">
            <p className="text-[15px] font-semibold text-slate-800">
              Feuille de comptage — {inventory.lines.length} produit(s)
            </p>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
              <span>Théorique : {totalFull} {store.labels.fullBottles.toLowerCase()}</span>
              <span>{totalEmpty} {store.labels.emptyBottles.toLowerCase()}</span>
              <span>
                {isClosed
                  ? 'Feuille clôturée : quantités comptées et écarts enregistrés.'
                  : 'Écrivez les quantités réellement comptées, puis validez dans l’application.'}
              </span>
            </div>
          </div>

          <table className="mt-4 w-full border-collapse text-[11px]">
            <thead>
              <tr className="border-b border-slate-300 text-left text-[10px] uppercase tracking-[0.06em] text-slate-500">
                <th className="py-1.5 pr-2 font-semibold">{store.labels.product}</th>
                <th className="px-2 py-1.5 text-center font-semibold">Théorique</th>
                <th className="px-2 py-1.5 text-center font-semibold">Compté</th>
                <th className="px-2 py-1.5 text-center font-semibold">Écart</th>
              </tr>
            </thead>
            <tbody>
              {inventory.lines.map((line) => (
                <tr key={line.productId} className="border-b border-slate-100 align-top">
                  <td className="py-2 pr-2">
                    <p className="text-[12px] font-semibold text-slate-800">{line.productName}</p>
                    <p className="text-[10px] text-slate-400">{line.supplierName}</p>
                  </td>
                  <td className="px-2 py-2 text-center tabular-nums text-slate-600">
                    <p>{line.expectedFull} {store.labels.fullBottles.toLowerCase()}</p>
                    <p>{line.expectedEmpty} {store.labels.emptyBottles.toLowerCase()}</p>
                  </td>
                  <td className="px-2 py-2 text-center">
                    {isClosed ? (
                      <div className="tabular-nums text-slate-700">
                        <p>{line.countedFull ?? '—'} {store.labels.fullBottles.toLowerCase()}</p>
                        <p>{line.countedEmpty ?? '—'} {store.labels.emptyBottles.toLowerCase()}</p>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center gap-3">
                        <span className="inline-flex items-center gap-1 text-[10.5px] text-slate-400">
                          {store.labels.fullBottles}
                          <span className="inline-block h-6 w-12 rounded border border-slate-300" />
                        </span>
                        <span className="inline-flex items-center gap-1 text-[10.5px] text-slate-400">
                          {store.labels.emptyBottles}
                          <span className="inline-block h-6 w-12 rounded border border-slate-300" />
                        </span>
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-2 text-center">
                    {isClosed ? (
                      <div className="tabular-nums text-slate-700">
                        <p>
                          {(line.countedFull ?? line.expectedFull) - line.expectedFull > 0 ? '+' : ''}
                          {(line.countedFull ?? line.expectedFull) - line.expectedFull} {store.labels.fullBottles.toLowerCase()}
                        </p>
                        <p>
                          {(line.countedEmpty ?? line.expectedEmpty) - line.expectedEmpty > 0 ? '+' : ''}
                          {(line.countedEmpty ?? line.expectedEmpty) - line.expectedEmpty} {store.labels.emptyBottles.toLowerCase()}
                        </p>
                      </div>
                    ) : (
                      <span className="inline-block h-6 w-16 rounded border border-slate-300" />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-6 flex items-end justify-between gap-6 text-[10.5px] text-slate-500">
            <div>
              <p className="font-semibold text-slate-600">Observations</p>
              <div className="mt-1 h-12 w-64 rounded border border-dashed border-slate-300" />
            </div>
            <div className="text-right">
              <p className="font-semibold text-slate-600">Signature du compteur</p>
              <div className="mt-1 ml-auto h-12 w-44 rounded border border-dashed border-slate-300" />
            </div>
          </div>

          {inventory.note ? (
            <p className="mt-3 text-[10.5px] italic text-slate-500">{inventory.note}</p>
          ) : null}

          <div className="no-print mt-5 flex gap-2">
            <Button variant="outline" className="flex-1" onClick={onClose}>
              Fermer
            </Button>
            <Button className="flex-1" onClick={() => window.print()}>
              <Printer className="size-4" /> Imprimer la feuille
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
