import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { recordCreditPayment } from '../../db/db';
import { useAuth } from '../../lib/auth-context';
import { useCustomers, useSettings } from '../../lib/hooks';
import { formatMoney } from '../../lib/format';
import { spokenAmount } from '../../lib/speech';
import { Button } from '../../components/ui';
import { CashTender, SpeakButton, useSpoken } from '../../components/simple';
import { CASH_VALUE, PaymentMethodField } from '../../components/PaymentMethodField';
import { useToast } from '../../components/Toast';

/** « On m'a payé » : choisir la personne, toucher les billets reçus, enregistrer. */
export function SimpleCollectPage() {
  const { labels } = useSettings();
  const { user } = useAuth();
  const customers = useCustomers();
  const { show } = useToast();
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [received, setReceived] = useState(0);
  const [pay, setPay] = useState(CASH_VALUE);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ paid: number; change: number; left: number; name: string } | null>(null);

  const debtors = customers.filter((c) => c.balance > 0.5).sort((a, b) => b.balance - a.balance);
  const customer = debtors.find((c) => c.id === customerId);
  const due = customer ? Math.round(customer.balance) : 0;
  const paid = Math.min(received, due);

  useSpoken(
    done
      ? done.change > 0
        ? { phrase: 'giveChange', text: `Enregistré. Rendez ${spokenAmount(done.change)}.`, amount: done.change }
        : done.left > 0
          ? { phrase: 'paymentLeft', text: `Enregistré. Il reste ${spokenAmount(done.left)} à payer.`, amount: done.left }
          : { phrase: 'paymentDone', text: 'Enregistré. Tout est payé.' }
      : null,
  );

  async function save() {
    if (!customer || paid <= 0) return;
    setSaving(true);
    try {
      await recordCreditPayment({
        customerId: customer.id!,
        amount: paid,
        method: pay.method,
        reference: pay.reference,
        label: labels.creditPayment,
        createdBy: user?.name,
      });
      setDone({ paid, change: received - paid, left: due - paid, name: customer.name });
      setCustomerId(null);
      setReceived(0);
      setPay(CASH_VALUE);
    } catch (error) {
      show(error instanceof Error ? error.message : 'Enregistrement impossible.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-3">
      <Link to="/" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-brand-800">
        <ArrowLeft className="size-5" /> Retour
      </Link>
      <h1 className="font-serif text-[26px] font-medium text-slate-900">{labels.simpleCollect}</h1>

      {done ? (
        <div className="space-y-2 rounded-lg border-2 border-brand-700 bg-brand-50 p-4 text-center">
          <CheckCircle2 className="mx-auto size-14 text-brand-700" />
          <p className="text-[16px] font-semibold">
            {done.name} a payé {formatMoney(done.paid)}
          </p>
          {done.change > 0 ? (
            <p className="figure text-[30px] font-bold">Rendre {formatMoney(done.change)}</p>
          ) : null}
          <p className="text-[18px] font-semibold">
            {done.left > 0 ? `Reste à payer : ${formatMoney(done.left)}` : 'Tout est payé'}
          </p>
          <Button className="w-full" size="lg" onClick={() => setDone(null)}>
            Continuer
          </Button>
        </div>
      ) : customer ? (
        <>
          <div className="flex items-center justify-between gap-3 rounded-md border-2 border-slate-200 bg-surface p-3">
            <div className="min-w-0">
              <p className="truncate text-[18px] font-bold">{customer.name}</p>
              <p className="text-[13px] text-slate-600">{labels.owedToMe}</p>
              <p className="figure text-[30px] font-bold text-clay-800">{formatMoney(due)}</p>
            </div>
            <SpeakButton text={`${customer.name} doit ${spokenAmount(due)}`} />
          </div>
          <CashTender due={due} received={received} onChange={setReceived} partial />
          <PaymentMethodField value={pay} onChange={setPay} />
          <Button className="w-full" size="lg" disabled={saving || paid <= 0} onClick={save}>
            {paid > 0 ? `Enregistrer ${formatMoney(paid)}` : 'Touchez les billets reçus'}
          </Button>
          <Button
            className="w-full"
            variant="outline"
            onClick={() => {
              setCustomerId(null);
              setReceived(0);
            }}
          >
            Choisir une autre personne
          </Button>
        </>
      ) : debtors.length === 0 ? (
        <p className="rounded-md border-2 border-slate-200 bg-surface p-4 text-center text-[17px] font-semibold">
          Personne ne vous doit d’argent.
        </p>
      ) : (
        <ul className="space-y-2">
          {debtors.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => setCustomerId(row.id!)}
                className="flex min-h-16 w-full items-center justify-between gap-3 rounded-md border-2 border-slate-200 bg-surface px-4 py-3 text-left active:bg-brand-50"
              >
                <span className="min-w-0 truncate text-[18px] font-bold">{row.name}</span>
                <span className="figure shrink-0 text-[20px] font-bold text-clay-800">
                  {formatMoney(row.balance)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
