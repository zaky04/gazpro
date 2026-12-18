import { useState } from 'react';
import { recordCreditPayment } from '../db/db';
import { useAuth } from '../lib/auth-context';
import { dayKey } from '../lib/dates';
import { formatMoney } from '../lib/format';
import { useSettings } from '../lib/hooks';
import { CASH_VALUE, PaymentMethodField, type PaymentMethodValue } from './PaymentMethodField';
import { Button, Field, inputCls, Modal, textareaCls } from './ui';
import { useToast } from './Toast';

export interface PayableCustomer {
  id?: number;
  name: string;
  balance: number;
}

/** Encaissement d'un règlement de crédit client. */
export function PaymentModal({
  customer,
  onClose,
}: {
  customer: PayableCustomer;
  onClose: () => void;
}) {
  const { show } = useToast();
  const { user } = useAuth();
  const settings = useSettings();
  const due = Math.max(0, customer.balance);
  const [amount, setAmount] = useState(String(due));
  const [note, setNote] = useState('');
  const [dateStr, setDateStr] = useState(dayKey(new Date()));
  const [saving, setSaving] = useState(false);
  const [pay, setPay] = useState<PaymentMethodValue>(CASH_VALUE);

  const value = Number.parseInt(amount, 10) || 0;
  const remaining = Math.max(0, due - value);

  async function submit() {
    if (value <= 0) {
      show('Indiquez un montant supérieur à zéro.', 'error');
      return;
    }
    if (value > due) {
      show('Le montant dépasse la dette du client.', 'error');
      return;
    }
    setSaving(true);
    try {
      await recordCreditPayment({
        customerId: customer.id!,
        amount: value,
        note,
        method: pay.method,
        reference: pay.reference,
        date: dateStr ? new Date(`${dateStr}T12:00:00`).toISOString() : undefined,
        createdBy: user?.name,
        label: settings.labels.creditPayment,
      });
      show(`Enregistré : ${settings.labels.creditPayment}.`);
      onClose();
    } catch (error) {
      show(error instanceof Error ? error.message : 'Encaissement impossible.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      title={`Encaisser — ${settings.labels.creditPayment}`}
      subtitle={customer.name}
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={submit} disabled={saving || value <= 0}>
            {saving ? 'Encaissement…' : `Encaisser ${formatMoney(value)}`}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="rounded-md border-l-2 border-clay-500 bg-clay-50 px-3.5 py-3 text-clay-900">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-clay-700/80">
            Dette actuelle
          </p>
          <p className="mt-1 text-[22px] font-semibold leading-none tabular-nums">
            {formatMoney(due)}
          </p>
        </div>

        <Field label="Montant reçu (FCFA)" hint="Un versement partiel est possible.">
          <input
            type="number"
            min={0}
            max={due}
            inputMode="numeric"
            className={inputCls}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            autoFocus
          />
        </Field>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAmount(String(due))}
            disabled={due === 0}
          >
            Tout régler
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAmount(String(Math.round(due / 2)))}
            disabled={due === 0}
          >
            Moitié
          </Button>
        </div>
        <PaymentMethodField value={pay} onChange={setPay} />
        <Field label="Date">
          <input
            type="date"
            max={dayKey(new Date())}
            className={inputCls}
            value={dateStr}
            onChange={(event) => setDateStr(event.target.value)}
          />
        </Field>
        <Field label="Note (facultatif)">
          <textarea
            className={textareaCls}
            placeholder="Montant remis au comptoir…"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={200}
          />
        </Field>
        <div className="flex items-center justify-between border-t border-slate-200/80 pt-3 text-[12px] text-slate-600">
          <span className="font-medium">Reste dû après versement</span>
          <span className="text-[15px] font-medium tabular-nums text-slate-900">
            {formatMoney(remaining)}
          </span>
        </div>
      </div>
    </Modal>
  );
}
