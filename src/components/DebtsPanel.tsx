import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronDown, HandCoins, Landmark, Plus, Scale } from 'lucide-react';
import {
  db,
  loadCustomersWithBalance,
  loadSupplierBalances,
  recordCreditPayment,
  recordSupplierPayment,
} from '../db/db';
import { createObligation, loadObligations, payObligation, type ObligationRow } from '../db/obligations';
import { voidObligation, voidObligationPayment } from '../db/voids';
import type { CreditMovement, CustomerRow, Purchase, SupplierBalance } from '../db/types';
import { useAuth } from '../lib/auth-context';
import { useSettings } from '../lib/hooks';
import { dayKey } from '../lib/dates';
import { formatDate, formatMoney } from '../lib/format';
import { cx } from '../lib/cx';
import { CASH_VALUE, PaymentMethodField, type PaymentMethodValue } from './PaymentMethodField';
import { useToast } from './Toast';
import { useVoidDialog } from './VoidModal';
import { Badge, Button, Card, CardHeader, EmptyState, Field, inputCls, Modal, Segmented } from './ui';

interface SettleTarget {
  title: string;
  subtitle: string;
  max: number;
  direction: 'in' | 'out';
  run: (amount: number, pay: PaymentMethodValue) => Promise<unknown>;
}

function SettleModal({ target, onClose }: { target: SettleTarget; onClose: () => void }) {
  const { show } = useToast();
  const [amount, setAmount] = useState(String(Math.round(target.max)));
  const [pay, setPay] = useState<PaymentMethodValue>(CASH_VALUE);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const settings = useSettings();
  const walletCount = settings.paymentMethods.filter((method) => method.enabled).length;

  async function submit() {
    setSaving(true);
    setError('');
    try {
      await target.run(Number.parseInt(amount, 10) || 0, pay);
      show(target.direction === 'in' ? 'Encaissement enregistré.' : 'Remboursement enregistré.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Opération impossible.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={target.title}
      subtitle={target.subtitle}
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={submit} disabled={saving}>
            {saving ? 'Enregistrement…' : target.direction === 'in' ? 'Encaisser' : 'Rembourser'}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="Montant (FCFA)" hint={`Reste : ${formatMoney(target.max)}`}>
          <input type="number" min={0} inputMode="numeric" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        </Field>
        <PaymentMethodField
          value={pay}
          onChange={setPay}
          label={target.direction === 'in' ? 'Reçu dans le portefeuille' : 'Payé avec le portefeuille'}
        />
        {walletCount < 2 ? (
          <p className="text-[11px] text-slate-400">
            Portefeuille : {settings.labels.cash}. Activez un mobile money dans Paramètres pour en proposer d’autres.
          </p>
        ) : null}
        {error ? <p className="rounded-md bg-red-50 px-3 py-2 text-[12px] text-red-700">{error}</p> : null}
      </div>
    </Modal>
  );
}

function ObligationModal({ initialKind, onClose }: { initialKind: 'debt' | 'receivable'; onClose: () => void }) {
  const { show } = useToast();
  const { user } = useAuth();
  const settings = useSettings();
  const [kind, setKind] = useState<'debt' | 'receivable'>(initialKind);
  const [nature, setNature] = useState<'charge' | 'loan' | 'advance' | 'other'>(
    initialKind === 'debt' ? 'charge' : 'advance',
  );
  const [party, setParty] = useState('');
  const [motive, setMotive] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [category, setCategory] = useState(settings.expenseCategories[0] ?? '');
  const [pay, setPay] = useState<PaymentMethodValue>(CASH_VALUE);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function changeKind(next: 'debt' | 'receivable') {
    setKind(next);
    setNature(next === 'debt' ? 'charge' : 'advance');
  }

  async function submit() {
    setSaving(true);
    setError('');
    try {
      await createObligation({
        kind,
        nature,
        partyName: party,
        motive,
        amount: Number.parseInt(amount, 10) || 0,
        dueDate: dueDate || undefined,
        category: nature === 'charge' ? category : undefined,
        method: pay.method,
        reference: pay.reference,
        createdBy: user?.name,
        role: user?.role,
      });
      show(kind === 'debt' ? 'Dette enregistrée.' : 'Créance enregistrée.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  }

  const moves = nature === 'loan' || nature === 'advance';
  return (
    <Modal
      open
      onClose={onClose}
      title="Nouvelle dette ou créance"
      subtitle="Salaire dû, loyer ou facture à payer, avance au personnel, prêt… Aucun portefeuille n’est touché tant que ce n’est pas réglé."
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={submit} disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Segmented
          value={kind}
          onChange={(value) => changeKind(value as 'debt' | 'receivable')}
          options={[
            { value: 'debt', label: 'Je dois (dette)' },
            { value: 'receivable', label: 'On me doit (créance)' },
          ]}
        />
        <Field label="Nature">
          <select className={inputCls} value={nature} onChange={(e) => setNature(e.target.value as typeof nature)}>
            {kind === 'debt' ? (
              <>
                <option value="charge">Frais à payer plus tard (salaire, loyer, facture…)</option>
                <option value="loan">Argent emprunté (reçu maintenant)</option>
                <option value="other">Autre dette (rien n’entre ni ne sort)</option>
              </>
            ) : (
              <>
                <option value="advance">Avance ou prêt consenti (argent sorti maintenant)</option>
                <option value="other">Autre créance (rien n’entre ni ne sort)</option>
              </>
            )}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={kind === 'debt' ? 'À qui je dois' : 'Qui me doit'}>
            <input className={inputCls} value={party} onChange={(e) => setParty(e.target.value)} placeholder="Nom ou organisme" />
          </Field>
          <Field label="Montant (FCFA)">
            <input type="number" min={0} inputMode="numeric" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
        </div>
        <Field label="Motif" hint="L’action qui a engendré cette ligne.">
          <input className={inputCls} value={motive} onChange={(e) => setMotive(e.target.value)} placeholder="Ex. Salaire de novembre, loyer de décembre" />
        </Field>
        {nature === 'charge' ? (
          <Field label="Catégorie de dépense" hint="Cette charge réduit le résultat dès maintenant.">
            <input className={inputCls} list="debt-categories" value={category} onChange={(e) => setCategory(e.target.value)} />
            <datalist id="debt-categories">
              {settings.expenseCategories.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </Field>
        ) : null}
        {moves ? (
          <PaymentMethodField
            value={pay}
            onChange={setPay}
            label={nature === 'loan' ? 'Argent reçu dans' : 'Argent sorti de'}
          />
        ) : null}
        <Field label="Échéance (facultatif)">
          <input type="date" className={inputCls} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </Field>
        {error ? <p className="rounded-md bg-red-50 px-3 py-2 text-[12px] text-red-700">{error}</p> : null}
      </div>
    </Modal>
  );
}

function Origin({ lines }: { lines: { key: string; date: string; text: string; amount: number }[] }) {
  if (lines.length === 0) return null;
  return (
    <ul className="mt-2 space-y-0.5 border-l-2 border-slate-200 pl-3 text-[11px] text-slate-500">
      {lines.map((line) => (
        <li key={line.key} className="flex justify-between gap-3">
          <span className="min-w-0 truncate">
            {formatDate(line.date)} · {line.text}
          </span>
          <span className="shrink-0 tabular-nums">{formatMoney(line.amount)}</span>
        </li>
      ))}
    </ul>
  );
}

export function DebtsPanel() {
  const { can, user } = useAuth();
  const settings = useSettings();
  const { askVoid, dialog: voidDialog } = useVoidDialog();
  const [settle, setSettle] = useState<SettleTarget | null>(null);
  const [formKind, setFormKind] = useState<'debt' | 'receivable' | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const allowed = can('cash.manage');

  const data = useLiveQuery(
    async () => {
      const [customers, suppliers, obligations, movements, purchases] = await Promise.all([
        loadCustomersWithBalance(),
        loadSupplierBalances(),
        loadObligations(),
        db.creditMovements.toArray(),
        db.purchases.toArray(),
      ]);
      return {
        customers: customers.filter((row) => row.balance > 0.5).sort((a, b) => b.balance - a.balance),
        suppliers: suppliers.filter((row) => row.balance > 0.5),
        obligations,
        movements: movements.filter((m) => !m.voidedAt && m.type === 'credit_sale'),
        purchases: purchases.filter((p) => !p.voidedAt && p.paymentMode === 'credit'),
      };
    },
    [],
    null as null | {
      customers: CustomerRow[];
      suppliers: SupplierBalance[];
      obligations: ObligationRow[];
      movements: CreditMovement[];
      purchases: Purchase[];
    },
  );
  if (!data) return null;

  const receivables = data.obligations.filter((row) => row.kind === 'receivable' && row.remaining > 0.5);
  const debts = data.obligations.filter((row) => row.kind === 'debt' && row.remaining > 0.5);
  const settled = data.obligations.filter((row) => row.remaining <= 0.5);
  const totalReceivable = data.customers.reduce((s, r) => s + r.balance, 0) + receivables.reduce((s, r) => s + r.remaining, 0);
  const totalDebt = data.suppliers.reduce((s, r) => s + r.balance, 0) + debts.reduce((s, r) => s + r.remaining, 0);
  const today = dayKey(new Date());

  const manualRow = (row: ObligationRow) => (
    <li key={row.id} className="py-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-semibold text-slate-800">{row.partyName}</p>
          <p className="text-[10.5px] text-slate-400">
            {row.motive} · {formatDate(row.date)}
            {row.dueDate ? ` · échéance ${formatDate(row.dueDate)}` : ''}
            {row.dueDate && row.dueDate < today && row.remaining > 0.5 ? ' (en retard)' : ''}
          </p>
        </div>
        <p className="text-[13px] font-semibold tabular-nums">{formatMoney(row.remaining)}</p>
        {row.remaining > 0.5 ? (
          <Button
            size="sm"
            variant="outline"
            disabled={!allowed}
            onClick={() =>
              setSettle({
                title: row.kind === 'debt' ? `Rembourser — ${row.partyName}` : `Encaisser — ${row.partyName}`,
                subtitle: row.motive,
                max: row.remaining,
                direction: row.kind === 'debt' ? 'out' : 'in',
                run: (amount, pay) =>
                  payObligation({ obligationId: row.id!, amount, method: pay.method, reference: pay.reference, createdBy: user?.name, role: user?.role }),
              })
            }
          >
            {row.kind === 'debt' ? 'Rembourser' : 'Encaisser'}
          </Button>
        ) : (
          <Badge tone="brand">Soldée</Badge>
        )}
        {allowed && row.payments.filter((p) => !p.voidedAt).length === 0 ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              askVoid({
                title: 'Annuler cette ligne',
                description: 'Les écritures liées sont contre-passées ; rien n’est effacé.',
                confirmLabel: 'Annuler la ligne',
                successMessage: 'Ligne annulée.',
                run: (o) => voidObligation(row.id!, o),
              })
            }
          >
            Annuler
          </Button>
        ) : null}
      </div>
      {row.payments.filter((p) => !p.voidedAt).length > 0 ? (
        <ul className="mt-1.5 space-y-0.5 border-l-2 border-slate-200 pl-3 text-[11px] text-slate-500">
          {row.payments
            .filter((p) => !p.voidedAt)
            .map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3">
                <span>
                  {formatDate(p.date)} · {row.kind === 'debt' ? 'remboursé' : 'encaissé'}
                  {p.method ? ` (${settings.paymentMethods.find((m) => m.code === p.method)?.label ?? p.method})` : ''}
                </span>
                <span className="flex items-center gap-2">
                  <span className="tabular-nums">{formatMoney(p.amount)}</span>
                  {allowed ? (
                    <button
                      type="button"
                      className="text-[10px] font-semibold text-red-600 hover:underline"
                      onClick={() =>
                        askVoid({
                          title: 'Annuler ce règlement',
                          description: 'Une écriture inverse est ajoutée dans le portefeuille.',
                          confirmLabel: 'Annuler le règlement',
                          successMessage: 'Règlement annulé.',
                          run: (o) => voidObligationPayment(p.id!, o),
                        })
                      }
                    >
                      annuler
                    </button>
                  ) : null}
                </span>
              </li>
            ))}
        </ul>
      ) : null}
    </li>
  );

  return (
    <div className="space-y-4">
      {voidDialog}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border border-brand-200 bg-slate-50/60 px-3.5 py-3">
          <p className="text-[11px] font-medium text-slate-500">On me doit (créances)</p>
          <p className="figure mt-1 text-[22px] leading-none">{formatMoney(totalReceivable)}</p>
        </div>
        <div className="rounded-md border border-clay-200 bg-slate-50/60 px-3.5 py-3">
          <p className="text-[11px] font-medium text-slate-500">Je dois (dettes)</p>
          <p className="figure mt-1 text-[22px] leading-none">{formatMoney(totalDebt)}</p>
        </div>
        <div className="rounded-md border border-slate-200 bg-slate-50/60 px-3.5 py-3">
          <p className="text-[11px] font-medium text-slate-500">Solde net</p>
          <p className={cx('figure mt-1 text-[22px] leading-none', totalReceivable - totalDebt < 0 && 'text-red-600')}>
            {formatMoney(totalReceivable - totalDebt)}
          </p>
        </div>
      </div>
      <p className="text-[11px] text-slate-500">
        Ces montants ne sont pas dans la trésorerie : ils n’y entrent ou n’en sortent qu’au moment d’un règlement,
        par le portefeuille que vous choisissez.
      </p>

      <Card>
        <CardHeader
          title="Créances — on me doit"
          subtitle="Clients à crédit et sommes dues par des tiers"
          action={
            <Button size="sm" variant="outline" onClick={() => setFormKind('receivable')} disabled={!allowed}>
              <Plus className="size-3.5" /> Créance
            </Button>
          }
        />
        <div className="px-4 pb-3 sm:px-5">
          {data.customers.length === 0 && receivables.length === 0 ? (
            <EmptyState icon={<HandCoins className="size-5" />} title="Aucune créance" description="Personne ne vous doit d’argent." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.customers.map((row) => {
                const key = `c${row.id}`;
                const lines = data.movements
                  .filter((m) => m.customerId === row.id)
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .slice(0, 6)
                  .map((m) => ({ key: String(m.id), date: m.date, text: m.label, amount: m.amount }));
                return (
                  <li key={key} className="py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpen(open === key ? null : key)}>
                        <p className="flex items-center gap-1 text-[12.5px] font-semibold text-slate-800">
                          {row.name}
                          <ChevronDown className={cx('size-3.5 text-slate-400 transition', open === key && 'rotate-180')} />
                        </p>
                        <p className="text-[10.5px] text-slate-400">Client · ventes à crédit</p>
                      </button>
                      <p className="text-[13px] font-semibold tabular-nums">{formatMoney(row.balance)}</p>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!allowed}
                        onClick={() =>
                          setSettle({
                            title: `Encaisser — ${row.name}`,
                            subtitle: 'Règlement de crédit client',
                            max: row.balance,
                            direction: 'in',
                            run: (amount, pay) =>
                              recordCreditPayment({ customerId: row.id!, amount, method: pay.method, reference: pay.reference, createdBy: user?.name, label: settings.labels.creditPayment }),
                          })
                        }
                      >
                        Encaisser
                      </Button>
                    </div>
                    {open === key ? <Origin lines={lines} /> : null}
                  </li>
                );
              })}
              {receivables.map(manualRow)}
            </ul>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Dettes — je dois"
          subtitle="Fournisseurs à crédit, personnel, factures, emprunts"
          action={
            <Button size="sm" variant="outline" onClick={() => setFormKind('debt')} disabled={!allowed}>
              <Plus className="size-3.5" /> Dette
            </Button>
          }
        />
        <div className="px-4 pb-3 sm:px-5">
          {data.suppliers.length === 0 && debts.length === 0 ? (
            <EmptyState icon={<Landmark className="size-5" />} title="Aucune dette" description="Vous ne devez rien pour le moment." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.suppliers.map((row) => {
                const key = `s${row.supplierId}`;
                const lines = data.purchases
                  .filter((p) => p.supplierId === row.supplierId)
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .slice(0, 6)
                  .map((p) => ({ key: String(p.id), date: p.date, text: `${settings.labels.purchase} ${p.number ?? ''} à crédit`, amount: p.total }));
                return (
                  <li key={key} className="py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpen(open === key ? null : key)}>
                        <p className="flex items-center gap-1 text-[12.5px] font-semibold text-slate-800">
                          {row.supplierName}
                          <ChevronDown className={cx('size-3.5 text-slate-400 transition', open === key && 'rotate-180')} />
                        </p>
                        <p className="text-[10.5px] text-slate-400">Fournisseur · {settings.labels.purchases.toLowerCase()} à crédit</p>
                      </button>
                      <p className="text-[13px] font-semibold tabular-nums">{formatMoney(row.balance)}</p>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!allowed}
                        onClick={() =>
                          setSettle({
                            title: `Rembourser — ${row.supplierName}`,
                            subtitle: 'Règlement fournisseur',
                            max: row.balance,
                            direction: 'out',
                            run: (amount, pay) =>
                              recordSupplierPayment({ supplierId: row.supplierId, amount, method: pay.method, reference: pay.reference, createdBy: user?.name }),
                          })
                        }
                      >
                        Rembourser
                      </Button>
                    </div>
                    {open === key ? <Origin lines={lines} /> : null}
                  </li>
                );
              })}
              {debts.map(manualRow)}
            </ul>
          )}
        </div>
      </Card>

      {settled.length > 0 ? (
        <Card>
          <CardHeader title="Lignes soldées" subtitle={`${settled.length} dette(s) ou créance(s) réglée(s)`} action={<Scale className="size-4 text-slate-300" />} />
          <ul className="divide-y divide-slate-100 px-4 pb-3 sm:px-5">
            {settled.map(manualRow)}
          </ul>
        </Card>
      ) : null}

      {settle ? <SettleModal target={settle} onClose={() => setSettle(null)} /> : null}
      {formKind ? <ObligationModal initialKind={formKind} onClose={() => setFormKind(null)} /> : null}
    </div>
  );
}
