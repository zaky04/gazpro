import { LegalIds, legalIdsLine } from './LegalIds';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, Share2, X } from 'lucide-react';
import type { PaymentMode, SaleMode, StoreSettings } from '../db/types';
import { formatDateTime, formatMoney } from '../lib/format';
import { toWhatsAppNumber } from '../lib/reminders';
import { Button } from './ui';
import { LogoMark } from './Logo';

export interface ReceiptLine {
  name: string;
  supplier: string;
  qty: number;
  unitPrice: number;
  unitDeposit: number;
}

export interface ReceiptData {
  saleId: number;
  /** Numéro de document, ex. « VTE-2026-0001 » */
  number?: string;
  date: string;
  mode: SaleMode;
  paymentMode?: PaymentMode;
  /** Mode d'encaissement non espèces (Wave, Orange Money…) et sa référence */
  paymentMethodLabel?: string;
  paymentRef?: string;
  customer?: string;
  customerPhone?: string;
  /** Dette cumulée du client après cette vente (crédit uniquement) */
  remainingDue?: number;
  lines: ReceiptLine[];
  gasTotal: number;
  depositTotal: number;
  /** Frais de livraison (inclus dans le total) */
  deliveryFee?: number;
  total: number;
  store: StoreSettings;
  userName?: string;
}

export function ReceiptModal({ data, onClose }: { data: ReceiptData | null; onClose: () => void }) {
  const [a4, setA4] = useState(false);
  useEffect(() => {
    if (!data) return;
    setA4(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [data, onClose]);

  if (!data) return null;

  const documentLabel = data.number
    ? `${data.store.labels.sale} ${data.number}`
    : `${data.store.labels.sale} #${data.saleId}`;
  const legal = legalIdsLine(data.store);
  const shareText = [
    `${data.store.storeName}`,
    ...(legal ? [legal] : []),
    `${documentLabel} — ${formatDateTime(data.date)}`,
    data.customer ? `Client : ${data.customer}` : data.store.labels.walkInCustomer,
    ...data.lines.map(
      (line) =>
        `${line.qty} × ${line.supplier} ${line.name} : ${formatMoney(
          (line.unitPrice + line.unitDeposit) * line.qty,
        )}`,
    ),
    `Total : ${formatMoney(data.total)}`,
    data.paymentMode === 'credit'
      ? `À ${data.store.labels.credit.toLowerCase()} — dette après opération : ${formatMoney(
          data.remainingDue ?? data.total,
        )}`
      : data.paymentMethodLabel
        ? `Payé par ${data.paymentMethodLabel}${data.paymentRef ? ` (réf. ${data.paymentRef})` : ''}`
        : `Payé en ${data.store.labels.cash.toLowerCase()}`,
  ].join('\n');
  const phone = toWhatsAppNumber(data.customerPhone, data.store.phonePrefix);
  const waUrl = `https://wa.me/${phone}?text=${encodeURIComponent(shareText)}`;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center">
      <div className="no-print absolute inset-0 bg-ink/55 backdrop-blur-[2px]" onClick={onClose} />
      <div
        id="receipt-print"
        className={`relative z-10 w-full overflow-y-auto ${a4 ? 'a4 sm:max-w-3xl' : 'sm:max-w-sm'}`}
      >
        <div className="receipt-card paper-doc mx-auto w-full max-h-[92dvh] overflow-y-auto rounded-t-[6px] border border-slate-200 bg-white p-5 shadow-[0_24px_60px_-20px_rgba(30,37,45,0.4)] sm:rounded-[6px]">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <LogoMark className="size-11" />
              <div className="leading-tight">
                <p className="font-serif text-[20px] font-medium leading-tight text-slate-900">
                  {data.store.storeName}
                </p>
                {data.store.address ? (
                  <p className="text-[12px] text-slate-500">{data.store.address}</p>
                ) : null}
                {data.store.phone ? (
                  <p className="text-[12px] text-slate-500">Tél. {data.store.phone}</p>
                ) : null}
                <LegalIds store={data.store} />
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
            <div className="flex items-center justify-between gap-2">
              <p className="text-[14px] font-semibold text-slate-800">
                Reçu — {documentLabel}
              </p>
              <span className="flex shrink-0 flex-wrap justify-end gap-1">
                <span className="rounded bg-slate-100 px-1.5 py-[3px] text-[12px] font-semibold uppercase tracking-[0.06em] text-slate-600">
                  {data.mode === 'exchange'
                    ? data.store.labels.exchange
                    : data.store.labels.withBottle}
                </span>
                <span
                  className={
                    data.paymentMode === 'credit'
                      ? 'rounded bg-clay-100 px-1.5 py-[3px] text-[12px] font-semibold uppercase tracking-[0.06em] text-clay-800'
                      : 'rounded bg-brand-50 px-1.5 py-[3px] text-[12px] font-semibold uppercase tracking-[0.06em] text-brand-700'
                  }
                >
                  {data.paymentMode === 'credit'
                    ? `À ${data.store.labels.credit.toLowerCase()}`
                    : (data.paymentMethodLabel ?? data.store.labels.cash)}
                </span>
              </span>
            </div>
            <p className="mt-1 text-[12px] text-slate-500">{formatDateTime(data.date)}</p>
            <p className="text-[12px] text-slate-500">
              Client : {data.customer || data.store.labels.walkInCustomer}
            </p>
            {data.userName ? (
              <p className="text-[12px] text-slate-500">Servi par : {data.userName}</p>
            ) : null}
          </div>

          <div className="mt-4 space-y-2">
            {data.lines.map((line, index) => (
              <div key={`${line.name}-${index}`} className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-slate-800">
                    {line.qty} × {line.supplier} {line.name}
                  </p>
                  <p className="text-[12px] text-slate-500">
                    {formatMoney(line.unitPrice)} / unité
                    {line.unitDeposit > 0
                      ? ` + ${formatMoney(line.unitDeposit)} ${data.store.labels.deposit.toLowerCase()}`
                      : ''}
                  </p>
                </div>
                <p className="shrink-0 text-[13px] font-bold tabular-nums text-slate-900">
                  {formatMoney(line.unitPrice * line.qty + line.unitDeposit * line.qty)}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-4 space-y-1.5 border-t border-slate-200 pt-3 text-[13px]">
            <div className="flex justify-between text-slate-600">
              <span>{data.store.labels.products}</span>
              <span className="font-semibold tabular-nums text-slate-800">
                {formatMoney(data.gasTotal)}
              </span>
            </div>
            {data.depositTotal > 0 ? (
              <div className="flex justify-between text-slate-600">
                <span>{data.store.labels.deposit} (remboursable)</span>
                <span className="font-semibold tabular-nums text-slate-800">
                  {formatMoney(data.depositTotal)}
                </span>
              </div>
            ) : null}
            {data.deliveryFee && data.deliveryFee > 0 ? (
              <div className="flex justify-between text-slate-600">
                <span>{data.store.labels.deliveryFee}</span>
                <span className="font-semibold tabular-nums text-slate-800">
                  {formatMoney(data.deliveryFee)}
                </span>
              </div>
            ) : null}
            <div className="flex items-center justify-between border-t border-slate-200 pt-2">
              <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                {data.paymentMode === 'credit'
                  ? `Total à ${data.store.labels.credit.toLowerCase()}`
                  : 'Total payé'}
              </span>
              <span className="text-[20px] font-medium leading-none tabular-nums text-brand-800">
                {formatMoney(data.total)}
              </span>
            </div>
          </div>

          {data.paymentMode === 'credit' ? (
            <div className="mt-3 rounded-md border-l-2 border-clay-500 bg-clay-50 px-3 py-2 text-[12px] leading-snug text-clay-800">
              <p className="font-semibold">
                Montant ajouté à la fiche {data.store.labels.customer.toLowerCase()} (
                {data.store.labels.credit.toLowerCase()}).
              </p>
              {data.remainingDue !== undefined ? (
                <p className="mt-0.5">
                  Dette totale après cette opération : {formatMoney(data.remainingDue)}.
                </p>
              ) : null}
            </div>
          ) : null}

          {data.depositTotal > 0 ? (
            <p className="mt-3 rounded-md border-l-2 border-clay-500 bg-clay-50 px-3 py-2 text-[12px] leading-snug text-clay-800">
              Montant remboursable : {formatMoney(data.depositTotal)} — la {data.store.labels.emptyBottle.toLowerCase()} doit être
              rapportée.
            </p>
          ) : null}

          <p className="mt-4 text-center text-[12px] text-slate-400">
            Merci de votre confiance — {data.store.storeName}
          </p>

          <div className="no-print mt-4 flex flex-wrap gap-2">
            <Button variant="outline" className="flex-1" onClick={onClose}>
              Fermer
            </Button>
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => window.open(waUrl, '_blank')}
            >
              <Share2 className="size-4" /> WhatsApp
            </Button>
            <Button className="flex-1" onClick={() => window.print()}>
              <Printer className="size-4" /> Imprimer
            </Button>
          </div>
          <div className="no-print mt-2 flex items-center justify-center gap-2 text-[12px] text-slate-400">
            <button
              type="button"
              onClick={() => setA4((value) => !value)}
              className={`rounded border px-2 py-1 font-medium transition ${
                a4
                  ? 'border-brand-600 bg-brand-50 text-brand-700'
                  : 'border-slate-200 text-slate-500 hover:bg-slate-50'
              }`}
            >
              Format facture A4
            </button>
            <span>{a4 ? 'Impression pleine page' : 'Impression ticket'}</span>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
