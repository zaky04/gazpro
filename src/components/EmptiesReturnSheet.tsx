/** Vides à rendre au distributeur : quantités par marque, puis un bon à imprimer ou à envoyer. */
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Printer, Share2, X } from 'lucide-react';
import { db } from '../db/db';
import type { StockRow, StoreSettings } from '../db/types';
import { formatLongDate, plural } from '../lib/format';
import { Button, Field, selectCls } from './ui';
import { BrandMark } from './BrandLook';
import { Stepper } from './simple';

export function EmptiesReturnSheet({
  rows,
  store,
  onClose,
}: {
  rows: StockRow[];
  store: StoreSettings;
  onClose: () => void;
}) {
  const { labels } = store;
  const suppliers = useLiveQuery(() => db.suppliers.toArray(), [], []);
  const [supplierId, setSupplierId] = useState<number | null>(null);
  const [chosen, setChosen] = useState<Record<number, number>>({});
  const held = rows.filter((row) => row.kind !== 'accessory' && row.empty > 0);
  // Par défaut : toutes les vides présentes ; le gérant retire ce qu'il garde.
  const qtyOf = (row: StockRow) => Math.min(row.empty, chosen[row.id!] ?? row.empty);
  const lines = held.filter((row) => qtyOf(row) > 0);
  const total = lines.reduce((sum, row) => sum + qtyOf(row), 0);
  const supplier =
    suppliers.find((item) => item.id === supplierId) ?? (suppliers.length === 1 ? suppliers[0] : undefined);
  const date = formatLongDate();

  const shareText = [
    `BON DE RETOUR DES VIDES — ${store.storeName}`,
    date,
    supplier ? `${labels.supplier} : ${supplier.name}` : '',
    '',
    ...lines.map((row) => `${row.brandName} ${row.name} : ${qtyOf(row)}`),
    '',
    `Total : ${total}`,
  ]
    .filter((line, index) => line !== '' || index > 2)
    .join('\n');

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center">
      <div className="no-print absolute inset-0 bg-ink/55 backdrop-blur-[2px]" onClick={onClose} />
      <div
        id="receipt-print"
        role="dialog"
        aria-label={`${labels.emptyBottles} à rendre`}
        className="a4 relative z-10 w-full sm:max-w-xl"
      >
        <div className="receipt-card paper-doc max-h-[92dvh] w-full overflow-y-auto rounded-t-[6px] border border-slate-200 bg-white p-5 sm:rounded-[6px]">
          <div className="flex items-start justify-between gap-2">
            <div className="leading-tight">
              <p className="text-[19px] font-semibold text-slate-900">{store.storeName}</p>
              {store.phone ? <p className="text-[13px] text-slate-600">{store.phone}</p> : null}
              <p className="text-[13px] text-slate-600">{date}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="no-print grid size-10 place-items-center rounded-md text-slate-500"
            >
              <X className="size-5" />
            </button>
          </div>
          <h2 className="mt-4 text-[18px] font-bold text-slate-900">
            Bon de retour — {labels.emptyBottles.toLowerCase()}
          </h2>

          {held.length === 0 ? (
            <p className="py-6 text-center text-[16px] font-semibold">
              Aucune {labels.emptyBottle.toLowerCase()} à rendre.
            </p>
          ) : (
            <>
              {suppliers.length > 0 ? (
                <div className="no-print mt-3">
                  <Field label={labels.supplier}>
                    <select
                      className={selectCls}
                      value={supplier?.id ?? ''}
                      onChange={(event) => setSupplierId(Number(event.target.value) || null)}
                    >
                      <option value="">—</option>
                      {suppliers.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              ) : null}
              {supplier ? (
                <p className="mt-2 text-[14px]">
                  {labels.supplier} : <strong>{supplier.name}</strong>
                </p>
              ) : null}
              <ul className="mt-2 divide-y divide-slate-200 border-y border-slate-300">
                {held.map((row) => (
                  <li
                    key={row.id}
                    className={`flex items-center gap-3 py-2.5 ${qtyOf(row) === 0 ? 'no-print' : ''}`}
                  >
                    <BrandMark color={row.brandColor} photo={row.brandPhoto} className="no-print" />
                    <span className="min-w-0 flex-1 text-[16px] font-bold">
                      {row.brandName} · {row.name}
                    </span>
                    <span className="hidden text-[18px] font-bold tabular-nums print:block">{qtyOf(row)}</span>
                    <span className="no-print">
                      <Stepper
                        label={`${row.brandName} ${row.name}`}
                        value={qtyOf(row)}
                        max={row.empty}
                        onChange={(value) => setChosen((all) => ({ ...all, [row.id!]: value }))}
                      />
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[20px] font-bold">
                Total : {total} {plural(total, labels.bottle, labels.bottles)}
              </p>
              <div className="mt-10 hidden grid-cols-2 gap-8 text-[13px] print:grid">
                <p className="border-t border-slate-500 pt-1">Signature du magasin</p>
                <p className="border-t border-slate-500 pt-1">Signature du {labels.supplier.toLowerCase()}</p>
              </div>
              <p className="no-print mt-2 text-[13px] text-slate-600">
                Ce bon ne change pas le stock : les vides sortent quand vous enregistrez le gaz reçu.
              </p>
              <div className="no-print mt-3 flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1"
                  size="lg"
                  disabled={total === 0}
                  onClick={() =>
                    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank', 'noopener')
                  }
                >
                  <Share2 className="size-5" /> WhatsApp
                </Button>
                <Button className="flex-1" size="lg" disabled={total === 0} onClick={() => window.print()}>
                  <Printer className="size-5" /> Imprimer
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
