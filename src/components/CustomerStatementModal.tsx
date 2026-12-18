import { LegalIds } from './LegalIds';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Printer, Share2, X } from 'lucide-react';
import type {
  CreditMovement,
  CustomerAging,
  CustomerHoldings,
  CustomerRow,
  StoreSettings,
} from '../db/types';
import { formatDate, formatDateTime, formatMoney } from '../lib/format';
import { Button } from './ui';
import { LogoMark } from './Logo';

/**
 * Relevé client imprimable : encours par ancienneté, bouteilles et consignes
 * détenues, puis historique des mouvements de crédit.
 */
export function CustomerStatementModal({
  customer,
  aging,
  holdings,
  movements,
  store,
  onClose,
}: {
  customer: CustomerRow;
  aging: CustomerAging;
  holdings: CustomerHoldings;
  movements: CreditMovement[];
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

  const message = [
    `${store.storeName} — Relevé ${customer.name}`,
    `Encours : ${formatMoney(Math.max(0, customer.balance))}`,
    `Bouteilles détenues : ${holdings.bottles} — ${store.labels.deposit} : ${formatMoney(
      holdings.depositValue,
    )}`,
    `Édité le ${formatDate(new Date())}`,
  ].join('\n');

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center">
      <div className="no-print absolute inset-0 bg-ink/55 backdrop-blur-[2px]" onClick={onClose} />
      <div id="receipt-print" className="relative z-10 w-full overflow-y-auto sm:max-w-3xl">
        <div className="receipt-card mx-auto w-full max-h-[92dvh] overflow-y-auto rounded-t-[6px] border border-slate-200 bg-white p-5 shadow-[0_24px_60px_-20px_rgba(30,37,45,0.4)] sm:rounded-[6px] sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <LogoMark className="size-12" />
              <div className="leading-tight">
                <p className="text-[19px] font-semibold text-slate-900">{store.storeName}</p>
                {store.address ? <p className="text-[11px] text-slate-500">{store.address}</p> : null}
                {store.phone ? <p className="text-[11px] text-slate-500">Tél. {store.phone}</p> : null}
                <LegalIds store={store} />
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

          <div className="mt-4 flex flex-wrap items-end justify-between gap-2 border-y border-slate-200 py-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-400">
                Relevé client
              </p>
              <p className="text-[17px] font-semibold text-slate-900">{customer.name}</p>
              {customer.phone ? <p className="text-[11px] text-slate-500">Tél. {customer.phone}</p> : null}
            </div>
            <div className="text-right text-[11px] text-slate-500">
              <p>Édité le {formatDateTime(new Date().toISOString())}</p>
              {customer.creditDays ? (
                <p>Délai de paiement : {customer.creditDays} jour(s)</p>
              ) : null}
            </div>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                Encours par ancienneté
              </p>
              <table className="w-full border border-slate-200 text-[11.5px]">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-2 py-1.5 text-left font-semibold">Tranche</th>
                    <th className="px-2 py-1.5 text-right font-semibold">Montant</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[
                    ['0 – 30 jours', aging.current],
                    ['31 – 60 jours', aging.d31],
                    ['61 – 90 jours', aging.d61],
                    ['Plus de 90 jours', aging.d90],
                  ].map(([label, amount]) => (
                    <tr key={label as string}>
                      <td className="px-2 py-1.5 text-slate-600">{label}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-slate-800">
                        {formatMoney(amount as number)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 font-semibold text-slate-900">
                    <td className="px-2 py-1.5">Total dû</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">
                      {formatMoney(Math.max(0, customer.balance))}
                    </td>
                  </tr>
                </tbody>
              </table>
              {customer.creditLimit ? (
                <p className="mt-1.5 text-[10.5px] text-slate-500">
                  Plafond autorisé : {formatMoney(customer.creditLimit)} · disponible :{' '}
                  {formatMoney(Math.max(0, customer.creditLimit - Math.max(0, customer.balance)))}
                </p>
              ) : null}
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                {store.labels.bottles} & {store.labels.deposit.toLowerCase()}
              </p>
              {holdings.rows.length === 0 ? (
                <p className="rounded border border-dashed border-slate-200 px-2 py-6 text-center text-[11.5px] text-slate-400">
                  Aucune {store.labels.bottle.toLowerCase()} détenue.
                </p>
              ) : (
                <table className="w-full border border-slate-200 text-[11.5px]">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-2 py-1.5 text-left font-semibold">{store.labels.product}</th>
                      <th className="px-2 py-1.5 text-center font-semibold">Qté</th>
                      <th className="px-2 py-1.5 text-right font-semibold">
                        {store.labels.deposit}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {holdings.rows.map((row) => (
                      <tr key={row.productId}>
                        <td className="px-2 py-1.5 text-slate-600">{row.productName}</td>
                        <td className="px-2 py-1.5 text-center tabular-nums text-slate-800">
                          {row.qty}
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-slate-800">
                          {formatMoney(row.depositValue)}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-50 font-semibold text-slate-900">
                      <td className="px-2 py-1.5">Total</td>
                      <td className="px-2 py-1.5 text-center tabular-nums">{holdings.bottles}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {formatMoney(holdings.depositValue)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              )}
              <p className="mt-1.5 text-[10.5px] text-slate-500">
                Ce montant est remboursable au retour des {store.labels.emptyBottles.toLowerCase()}.
              </p>
            </div>
          </div>

          <div className="mt-4">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
              Historique — {store.labels.credit}
            </p>
            {movements.length === 0 ? (
              <p className="rounded border border-dashed border-slate-200 px-2 py-6 text-center text-[11.5px] text-slate-400">
                Aucun mouvement enregistré.
              </p>
            ) : (
              <table className="w-full border border-slate-200 text-[11px]">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-2 py-1.5 text-left font-semibold">Date</th>
                    <th className="px-2 py-1.5 text-left font-semibold">Libellé</th>
                    <th className="px-2 py-1.5 text-left font-semibold">Par</th>
                    <th className="px-2 py-1.5 text-right font-semibold">Montant</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {movements
                    .slice()
                    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
                    .map((movement) => (
                      <tr key={movement.id}>
                        <td className="px-2 py-1.5 whitespace-nowrap text-slate-500">
                          {formatDate(movement.date)}
                        </td>
                        <td className="px-2 py-1.5 text-slate-700">{movement.label}</td>
                        <td className="px-2 py-1.5 text-slate-500">
                          {movement.createdBy ?? '—'}
                        </td>
                        <td
                          className={
                            movement.amount > 0
                              ? 'px-2 py-1.5 text-right tabular-nums text-clay-700'
                              : 'px-2 py-1.5 text-right tabular-nums text-brand-700'
                          }
                        >
                          {movement.amount > 0 ? '+' : ''}
                          {formatMoney(movement.amount)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>

          <p className="mt-5 border-t border-slate-200 pt-3 text-[10.5px] leading-relaxed text-slate-500">
            Relevé arrêté à la date d’édition. Les montants sont exprimés en FCFA. Merci de
            signaler toute anomalie au {store.phone || store.labels.warehouse.toLowerCase()}.
          </p>

          <div className="no-print mt-4 flex flex-wrap gap-2">
            <Button variant="outline" className="flex-1" onClick={onClose}>
              Fermer
            </Button>
            <Button
              variant="outline"
              className="flex-1"
              onClick={() =>
                window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank')
              }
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
