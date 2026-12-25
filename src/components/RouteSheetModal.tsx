import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Printer, Share2, X } from 'lucide-react';
import type { Delivery, Product, StoreSettings } from '../db/types';
import { formatMoney } from '../lib/format';
import { Button } from './ui';
import { LogoMark } from './Logo';

/**
 * Feuille de route imprimable d'une tournée : ordre de passage par quartier,
 * coordonnées, bouteilles à remettre, vides à reprendre et argent à encaisser.
 */
export function RouteSheetModal({
  deliveries,
  dateLabel,
  driverName,
  products,
  store,
  onClose,
}: {
  deliveries: Delivery[];
  dateLabel: string;
  driverName?: string;
  products: Product[];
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

  const productNames = new Map(products.map((product) => [product.id!, product.name]));
  const groups = new Map<string, Delivery[]>();
  for (const delivery of deliveries) {
    const area = delivery.area?.trim() || 'Sans quartier';
    groups.set(area, [...(groups.get(area) ?? []), delivery]);
  }
  const orderedAreas = [...groups.keys()].sort((a, b) => {
    if (a === 'Sans quartier') return 1;
    if (b === 'Sans quartier') return -1;
    return a.localeCompare(b);
  });

  const totalToCollect = deliveries.reduce(
    (sum, delivery) =>
      sum +
      (delivery.paymentMode === 'cash' && delivery.paymentTiming === 'delivery'
        ? delivery.total
        : 0),
    0,
  );
  const totalBottles = deliveries.reduce(
    (sum, delivery) => sum + delivery.items.reduce((qty, item) => qty + item.qty, 0),
    0,
  );
  const emptiesToTake = deliveries
    .filter((delivery) => delivery.mode === 'exchange')
    .reduce((sum, delivery) => sum + delivery.items.reduce((qty, item) => qty + item.qty, 0), 0);

  const shareText = [
    `FEUILLE DE ROUTE — ${store.storeName}`,
    `${dateLabel}${driverName ? ` · ${driverName}` : ''}`,
    '',
    ...orderedAreas.flatMap((area) => [
      `— ${area} —`,
      ...(groups.get(area) ?? []).map((delivery) => {
        const items = delivery.items
          .map((item) => `${item.qty} × ${productNames.get(item.productId) ?? store.labels.bottle}`)
          .join(', ');
        const collect =
          delivery.paymentMode === 'cash' && delivery.paymentTiming === 'delivery'
            ? ` — à encaisser ${formatMoney(delivery.total)}`
            : delivery.paymentMode === 'credit'
              ? ' — à crédit'
              : ' — payé';
        return `${delivery.customerName}${delivery.phone ? ` (${delivery.phone})` : ''} : ${items}${collect}`;
      }),
      '',
    ]),
    `Total à encaisser : ${formatMoney(totalToCollect)}`,
    emptiesToTake > 0 ? `${store.labels.emptyBottles} à reprendre : ${emptiesToTake}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center">
      <div className="no-print absolute inset-0 bg-ink/55 backdrop-blur-[2px]" onClick={onClose} />
      <div id="receipt-print" className="a4 relative z-10 w-full overflow-y-auto sm:max-w-3xl">
        <div className="receipt-card paper-doc mx-auto w-full max-h-[92dvh] overflow-y-auto rounded-t-[6px] border border-slate-200 bg-white p-5 shadow-[0_24px_60px_-20px_rgba(30,37,45,0.4)] sm:rounded-[6px]">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <LogoMark className="size-11" />
              <div className="leading-tight">
                <p className="text-[17px] font-semibold text-slate-900">{store.storeName}</p>
                <p className="text-[12px] text-slate-500">{dateLabel}</p>
                <p className="text-[12px] text-slate-500">
                  Livreur : {driverName ?? 'tous les livreurs'}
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
              Feuille de route — {deliveries.length} {store.labels.deliveries.toLowerCase()}
            </p>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-slate-500">
              <span>{totalBottles} {store.labels.bottles.toLowerCase()} à remettre</span>
              {emptiesToTake > 0 ? <span>{emptiesToTake} {store.labels.emptyBottles.toLowerCase()} à reprendre</span> : null}
              <span className="font-semibold text-slate-700">
                À encaisser : {formatMoney(totalToCollect)}
              </span>
            </div>
          </div>

          <div className="mt-4 space-y-4">
            {orderedAreas.map((area, groupIndex) => (
              <div key={area}>
                <p className="mb-1.5 border-b border-slate-200 pb-1 text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                  {groupIndex + 1}. {area} · {(groups.get(area) ?? []).length} arrêt(s)
                </p>
                <ul className="space-y-2.5">
                  {(groups.get(area) ?? []).map((delivery, index) => (
                    <li key={delivery.id} className="flex items-start gap-2.5">
                      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded border border-slate-300 text-[12px] font-semibold text-slate-500">
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[12.5px] font-semibold text-slate-800">
                          {delivery.customerName}
                          {delivery.phone ? (
                            <span className="ml-1.5 font-normal text-slate-500">{delivery.phone}</span>
                          ) : null}
                        </p>
                        <p className="text-[12px] text-slate-500">
                          {[delivery.address, delivery.landmark].filter(Boolean).join(' · ') ||
                            'Adresse à confirmer par téléphone'}
                        </p>
                        <p className="text-[12px] text-slate-600">
                          {delivery.items
                            .map(
                              (item) =>
                                `${item.qty} × ${productNames.get(item.productId) ?? store.labels.bottle}`,
                            )
                            .join(', ')}
                          {delivery.mode === 'exchange' ? ` · reprise des ${store.labels.emptyBottles.toLowerCase()}` : ''}
                        </p>
                        {delivery.note ? (
                          <p className="text-[12px] italic text-slate-400">{delivery.note}</p>
                        ) : null}
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-[12px] font-semibold tabular-nums text-slate-800">
                          {delivery.paymentMode === 'cash' &&
                          delivery.paymentTiming === 'delivery'
                            ? formatMoney(delivery.total)
                            : delivery.paymentMode === 'credit'
                              ? 'Crédit'
                              : 'Payé'}
                        </p>
                        <p className="text-[12px] uppercase tracking-[0.04em] text-slate-400">
                          {delivery.number}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="no-print mt-5 flex flex-wrap gap-2">
            <Button variant="outline" className="flex-1" onClick={onClose}>
              Fermer
            </Button>
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank')}
            >
              <Share2 className="size-4" /> WhatsApp
            </Button>
            <Button className="flex-1" onClick={() => window.print()}>
              <Printer className="size-4" /> Imprimer
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
