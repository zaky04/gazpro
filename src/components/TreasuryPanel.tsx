import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, ArrowLeftRight, ArrowDownToLine, ArrowUpFromLine, Landmark, Lock, Unlock, Wallet } from 'lucide-react';
import { db, isCashMovement, loadMethodBalances, saveCashEntry } from '../db/db';
import type { BankEntry, CashPeriod } from '../db/types';
import {
  bankBalanceOf,
  closeCashPeriod,
  loadBankEntries,
  loadCashPeriods,
  openPeriodStart,
  previewPeriod,
  saveBankEntry,
  saveWalletTransfer,
  suggestedPeriodEnd,
  type PeriodSummary,
} from '../db/treasury';
import { reopenCashPeriod, voidBankEntry } from '../db/voids';
import { useAuth } from '../lib/auth-context';
import { useSettings } from '../lib/hooks';
import { dayKey } from '../lib/dates';
import { formatDate, formatMoney } from '../lib/format';
import { cx } from '../lib/cx';
import { useToast } from './Toast';
import { useVoidDialog } from './VoidModal';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  inputCls,
  Modal,
  Segmented,
  textareaCls,
} from './ui';

const dayLabel = (day: string) => formatDate(new Date(`${day}T12:00:00`));

function Tile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'brand' | 'clay' }) {
  return (
    <div
      className={cx(
        'rounded-md border bg-slate-50/60 px-3.5 py-3',
        tone === 'brand' ? 'border-brand-200' : tone === 'clay' ? 'border-clay-200' : 'border-slate-200',
      )}
    >
      <p className="text-[11px] font-medium text-slate-500">{label}</p>
      <p className="figure mt-1 text-[20px] leading-none text-slate-900">{value}</p>
      {hint ? <p className="mt-1.5 text-[10.5px] text-slate-400">{hint}</p> : null}
    </div>
  );
}

function BankModal({ initialKind, onClose }: { initialKind: 'deposit' | 'withdrawal'; onClose: () => void }) {
  const { show } = useToast();
  const { user } = useAuth();
  const settings = useSettings();
  const [kind, setKind] = useState<'deposit' | 'withdrawal'>(initialKind);
  const [amount, setAmount] = useState('');
  const [account, setAccount] = useState(settings.bankAccountName);
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const cash = useLiveQuery(
    async () =>
      (await db.cashMovements.toArray()).filter(isCashMovement).reduce((sum, m) => sum + m.amount, 0),
    [],
    0,
  );
  const bank = useLiveQuery(async () => bankBalanceOf(await db.bankEntries.toArray()), [], 0);
  const accounts = useLiveQuery(
    async () => [...new Set((await db.bankEntries.toArray()).map((entry) => entry.account))],
    [],
    [] as string[],
  );

  async function submit() {
    setSaving(true);
    setError('');
    try {
      await saveBankEntry({
        kind,
        amount: Number.parseInt(amount, 10) || 0,
        account,
        reference,
        note,
        createdBy: user?.name,
        role: user?.role,
      });
      show(kind === 'deposit' ? 'Versement en banque enregistré.' : 'Retrait enregistré.');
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
      title="Mouvement bancaire"
      subtitle="Les espèces quittent la caisse et arrivent sur le compte (ou l’inverse)."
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
          onChange={(value) => setKind(value as 'deposit' | 'withdrawal')}
          options={[
            { value: 'deposit', label: 'Versement en banque' },
            { value: 'withdrawal', label: 'Retrait de la banque' },
          ]}
        />
        <p className="text-[11px] text-slate-500">
          {settings.labels.cash} : <b>{formatMoney(cash)}</b> · Banque : <b>{formatMoney(bank)}</b>
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Montant (FCFA)">
            <input
              type="number"
              min={0}
              inputMode="numeric"
              className={inputCls}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              autoFocus
            />
          </Field>
          <Field label="Compte / banque">
            <input
              className={inputCls}
              list="bank-accounts"
              value={account}
              onChange={(event) => setAccount(event.target.value)}
              placeholder="Ex. Compte courant"
            />
            <datalist id="bank-accounts">
              {accounts.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </Field>
        </div>
        <Field label="Bordereau / référence (facultatif)">
          <input className={inputCls} value={reference} onChange={(event) => setReference(event.target.value)} />
        </Field>
        <Field label="Note (facultatif)">
          <textarea className={textareaCls} value={note} onChange={(event) => setNote(event.target.value)} maxLength={200} />
        </Field>
        {error ? <p className="rounded-md bg-red-50 px-3 py-2 text-[12px] text-red-700">{error}</p> : null}
      </div>
    </Modal>
  );
}

function ClosePeriodModal({ start, onClose }: { start: string; onClose: () => void }) {
  const { show } = useToast();
  const { user } = useAuth();
  const settings = useSettings();
  const today = dayKey(new Date());
  const natural = suggestedPeriodEnd(start, settings.cashPeriodMode, settings.cashPeriodDays);
  const [end, setEnd] = useState(natural > today ? today : natural);
  const [deposit, setDeposit] = useState('');
  const [account, setAccount] = useState(settings.bankAccountName);
  const [reference, setReference] = useState('');
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const summary = useLiveQuery(
    async (): Promise<PeriodSummary | null> => (end >= start ? previewPeriod(end) : null),
    [end, start],
    null as PeriodSummary | null,
  );
  const depositValue = Math.max(0, Number.parseInt(deposit, 10) || 0);
  const expectedAfter = (summary?.expectedCash ?? 0) - depositValue;
  const countedValue = Math.max(0, Number.parseInt(counted, 10) || 0);
  const difference = countedValue - expectedAfter;

  async function submit() {
    if (!counted.trim()) {
      setError('Saisissez le montant compté en caisse après le versement.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await closeCashPeriod({
        end,
        countedCash: countedValue,
        bankDeposit: depositValue > 0 ? { amount: depositValue, account, reference } : undefined,
        note,
        createdBy: user?.name,
        role: user?.role,
      });
      show('Période clôturée. Le comptage est reporté sur la période suivante.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Clôture impossible.');
    } finally {
      setSaving(false);
    }
  }

  const rows: [string, number][] = summary
    ? [
        ['Ouverture (report)', summary.openingCash],
        ['Entrées', summary.inflows],
        ['Sorties', -summary.outflows],
        ['Déjà versé en banque', -summary.bankDeposited],
      ]
    : [];

  return (
    <Modal
      open
      onClose={onClose}
      title="Clôturer la période"
      subtitle={`Période commençant le ${dayLabel(start)}. Tous ses jours seront verrouillés.`}
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={submit} disabled={saving || !summary}>
            <Lock className="size-4" /> {saving ? 'Clôture…' : 'Clôturer'}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="Dernier jour de la période" hint="Conseillé selon la durée choisie dans les paramètres.">
          <input
            type="date"
            className={inputCls}
            value={end}
            min={start}
            max={today}
            onChange={(event) => setEnd(event.target.value)}
          />
        </Field>

        <div className="rounded-md border border-slate-200 bg-slate-50/50 px-3 py-2.5 text-[11.5px]">
          {rows.map(([label, amount]) => (
            <div key={label} className="flex justify-between gap-2 py-0.5">
              <span className="text-slate-500">{label}</span>
              <span className="font-medium tabular-nums text-slate-800">
                {amount > 0 && label !== 'Ouverture (report)' ? '+' : ''}
                {formatMoney(amount)}
              </span>
            </div>
          ))}
          <div className="mt-1 flex justify-between gap-2 border-t border-slate-200 pt-1.5">
            <span className="font-semibold text-slate-700">Théorique en caisse</span>
            <span className="font-semibold tabular-nums text-slate-900">
              {formatMoney(summary?.expectedCash ?? 0)}
            </span>
          </div>
        </div>

        <div className="rounded-md border border-clay-200 bg-clay-50/40 px-3 py-2.5">
          <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-clay-700">
            Versement en banque à la clôture (facultatif)
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Montant versé (FCFA)">
              <input
                type="number"
                min={0}
                inputMode="numeric"
                className={inputCls}
                value={deposit}
                onChange={(event) => setDeposit(event.target.value)}
              />
            </Field>
            <Field label="Compte / banque">
              <input className={inputCls} value={account} onChange={(event) => setAccount(event.target.value)} />
            </Field>
          </div>
          {depositValue > 0 ? (
            <div className="mt-2">
              <Field label="Bordereau (facultatif)">
                <input className={inputCls} value={reference} onChange={(event) => setReference(event.target.value)} />
              </Field>
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label={`${settings.labels.cash} comptée (FCFA)`} hint="Ce qui reste en caisse après versement.">
            <input
              type="number"
              min={0}
              inputMode="numeric"
              className={inputCls}
              value={counted}
              onChange={(event) => setCounted(event.target.value)}
            />
          </Field>
          <div
            className={cx(
              'rounded-md border px-3 py-2.5',
              Math.abs(difference) < 1 ? 'border-brand-200 bg-brand-50/60' : 'border-red-200 bg-red-50/60',
            )}
          >
            <p className="text-[10.5px] font-medium text-slate-500">Écart</p>
            <p
              className={cx(
                'mt-1 text-[17px] font-semibold tabular-nums',
                Math.abs(difference) < 1 ? 'text-brand-700' : 'text-red-600',
              )}
            >
              {difference > 0 ? '+' : ''}
              {formatMoney(difference)}
            </p>
            <button
              type="button"
              onClick={() => setCounted(String(Math.max(0, Math.round(expectedAfter))))}
              className="mt-0.5 text-[10px] font-semibold text-brand-700 underline-offset-2 hover:underline"
            >
              Reprendre le théorique
            </button>
          </div>
        </div>

        <Field label="Note (facultatif)">
          <textarea className={textareaCls} value={note} onChange={(event) => setNote(event.target.value)} maxLength={200} />
        </Field>
        {error ? <p className="rounded-md bg-red-50 px-3 py-2 text-[12px] text-red-700">{error}</p> : null}
        <p className="text-[10.5px] leading-snug text-slate-400">
          Le montant compté devient l’ouverture de la période suivante. Aucune saisie ne sera plus possible
          dans cette période sans la rouvrir (administrateur ou propriétaire).
        </p>
      </div>
    </Modal>
  );
}

function TransferModal({ onClose }: { onClose: () => void }) {
  const { show } = useToast();
  const { user } = useAuth();
  const settings = useSettings();
  const methods = settings.paymentMethods.filter((method) => method.enabled);
  const [from, setFrom] = useState(methods[0]?.code ?? 'cash');
  const [to, setTo] = useState(methods[1]?.code ?? methods[0]?.code ?? 'cash');
  const [amount, setAmount] = useState('');
  const [fee, setFee] = useState('');
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const balances = useLiveQuery(async () => loadMethodBalances(), [], []);
  const balanceOf = (code: string) => balances.find((row) => row.code === code)?.amount ?? 0;

  async function submit() {
    setSaving(true);
    setError('');
    try {
      await saveWalletTransfer({
        from,
        to,
        amount: Number.parseInt(amount, 10) || 0,
        fee: Number.parseInt(fee, 10) || 0,
        reference,
        createdBy: user?.name,
        role: user?.role,
      });
      show('Transfert enregistré.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transfert impossible.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Transfert entre portefeuilles"
      subtitle="Déplace de l’argent d’un portefeuille à un autre. Ce n’est ni une vente ni une dépense."
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={submit} disabled={saving || methods.length < 2}>
            {saving ? 'Enregistrement…' : 'Transférer'}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        {methods.length < 2 ? (
          <p className="rounded-md bg-clay-50 px-3 py-2 text-[12px] text-clay-800">
            Activez au moins un mode mobile money dans Paramètres → Modes de paiement.
          </p>
        ) : null}
        <div className="grid grid-cols-2 gap-3">
          <Field label="De" hint={`Solde : ${formatMoney(balanceOf(from))}`}>
            <select className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)}>
              {methods.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Vers" hint={`Solde : ${formatMoney(balanceOf(to))}`}>
            <select className={inputCls} value={to} onChange={(e) => setTo(e.target.value)}>
              {methods.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Montant (FCFA)">
            <input type="number" min={0} inputMode="numeric" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
          </Field>
          <Field label="Frais (facultatif)" hint="Comptés comme une dépense.">
            <input type="number" min={0} inputMode="numeric" className={inputCls} value={fee} onChange={(e) => setFee(e.target.value)} />
          </Field>
        </div>
        <Field label="Référence (facultatif)">
          <input className={inputCls} value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
        {error ? <p className="rounded-md bg-red-50 px-3 py-2 text-[12px] text-red-700">{error}</p> : null}
      </div>
    </Modal>
  );
}

function FundsModal({ onClose }: { onClose: () => void }) {
  const { show } = useToast();
  const { user } = useAuth();
  const settings = useSettings();
  const [amount, setAmount] = useState('');
  const [label, setLabel] = useState('Fonds de départ');
  const [date, setDate] = useState(dayKey(new Date()));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    setError('');
    try {
      await saveCashEntry({
        direction: 'in',
        amount: Number.parseInt(amount, 10) || 0,
        label,
        date: new Date(`${date}T08:00:00`).toISOString(),
        createdBy: user?.name,
        labels: settings.labels,
      });
      show('Apport enregistré dans la caisse.');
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
      title="Apport en caisse"
      subtitle="Argent mis dans la caisse : fonds de départ, apport du propriétaire. Ce n’est pas une vente."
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
        <div className="grid grid-cols-2 gap-3">
          <Field label="Montant (FCFA)">
            <input type="number" min={0} inputMode="numeric" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
          </Field>
          <Field label="Date" hint="Avant le premier achat, si possible.">
            <input type="date" className={inputCls} value={date} max={dayKey(new Date())} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        <Field label="Nature">
          <select className={inputCls} value={label} onChange={(e) => setLabel(e.target.value)}>
            <option>Fonds de départ</option>
            <option>Apport du propriétaire</option>
            <option>Autre apport</option>
          </select>
        </Field>
        {error ? <p className="rounded-md bg-red-50 px-3 py-2 text-[12px] text-red-700">{error}</p> : null}
      </div>
    </Modal>
  );
}

export function TreasuryPanel() {
  const { can, user } = useAuth();
  const settings = useSettings();
  const { askVoid, dialog: voidDialog } = useVoidDialog();
  const [bankModal, setBankModal] = useState<'deposit' | 'withdrawal' | null>(null);
  const [closeOpen, setCloseOpen] = useState(false);
  const [fundsOpen, setFundsOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);

  const periods = useLiveQuery(async () => loadCashPeriods(), [], [] as CashPeriod[]);
  const entries = useLiveQuery(async () => loadBankEntries(), [], [] as BankEntry[]);
  const start = useLiveQuery(async () => openPeriodStart(), [periods], dayKey(new Date()));
  const today = dayKey(new Date());
  const natural = suggestedPeriodEnd(start, settings.cashPeriodMode, settings.cashPeriodDays);
  const current = useLiveQuery(async () => previewPeriod(today), [start, periods, entries], {
    start: today,
    end: today,
    openingCash: 0,
    inflows: 0,
    outflows: 0,
    bankDeposited: 0,
    expectedCash: 0,
  } as PeriodSummary);
  const methods = useLiveQuery(async () => loadMethodBalances(), [], []);
  const bank = useMemo(() => bankBalanceOf(entries), [entries]);
  const digital = methods.filter((row) => row.code !== 'cash').reduce((sum, row) => sum + row.amount, 0);
  const cash = current.expectedCash;
  const dueToClose = natural <= today;
  const lastId = periods[0]?.id;
  const allowed = can('cash.manage');

  return (
    <div className="space-y-4">
      {voidDialog}

      {cash < 0 ? (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-3">
          <AlertTriangle className="size-4 shrink-0 text-red-600" />
          <p className="min-w-0 flex-1 text-[12.5px] leading-snug text-red-800">
            La caisse est négative ({formatMoney(cash)}) : des achats ou dépenses ont été payés en espèces
            sans que l’argent ait été enregistré dans la caisse. Il manque probablement le fonds de départ
            ou un apport du propriétaire.
          </p>
          <Button size="sm" onClick={() => setFundsOpen(true)} disabled={!allowed}>
            Enregistrer un apport
          </Button>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label={`${settings.labels.cash} (espèces)`} value={formatMoney(cash)} hint="Argent présent dans la caisse" tone="brand" />
        <Tile label="Banque" value={formatMoney(bank)} hint="Cumul des versements nets" />
        <Tile
          label="Mobile money"
          value={formatMoney(digital)}
          hint={methods.filter((row) => row.code !== 'cash' && row.amount !== 0).map((row) => row.label).join(' · ') || 'Aucun mode actif'}
          tone="clay"
        />
        <Tile label="Total disponible" value={formatMoney(cash + bank + digital)} hint="Caisse + banque + mobile money" />
      </div>

      <Card>
        <CardHeader
          title="Période en cours"
          subtitle={`Du ${dayLabel(start)} · durée choisie : ${
            { week: 'semaine', fortnight: 'quinzaine', month: 'mois', custom: `${settings.cashPeriodDays} jours` }[settings.cashPeriodMode]
          } (fin conseillée le ${dayLabel(natural)})`}
          action={dueToClose ? <Badge tone="amber">À clôturer</Badge> : <Wallet className="size-4 text-slate-300" />}
        />
        <div className="grid gap-3 p-4 pt-3 sm:grid-cols-4 sm:p-5 sm:pt-3">
          <Tile label="Ouverture (report)" value={formatMoney(current.openingCash)} />
          <Tile label="Entrées" value={`+${formatMoney(current.inflows)}`} />
          <Tile label="Sorties" value={`−${formatMoney(current.outflows)}`} />
          <Tile label="Versé en banque" value={formatMoney(current.bankDeposited)} />
        </div>
        <div className="flex flex-wrap gap-2 px-4 pb-4 sm:px-5 sm:pb-5">
          <Button variant="outline" onClick={() => setFundsOpen(true)} disabled={!allowed}>
            <Wallet className="size-4" /> Apport en caisse
          </Button>
          <Button variant="outline" onClick={() => setTransferOpen(true)} disabled={!allowed}>
            <ArrowLeftRight className="size-4" /> Transfert entre portefeuilles
          </Button>
          <Button variant="outline" onClick={() => setBankModal('deposit')} disabled={!allowed}>
            <ArrowUpFromLine className="size-4" /> Verser en banque
          </Button>
          <Button variant="outline" onClick={() => setBankModal('withdrawal')} disabled={!allowed || bank <= 0}>
            <ArrowDownToLine className="size-4" /> Retrait de la banque
          </Button>
          <Button onClick={() => setCloseOpen(true)} disabled={!allowed}>
            <Lock className="size-4" /> Clôturer la période
          </Button>
        </div>
      </Card>

      <Card>
        <CardHeader title="Périodes clôturées" subtitle={`${periods.length} période(s)`} />
        <div className="px-4 pb-3 sm:px-5">
          {periods.length === 0 ? (
            <EmptyState
              icon={<Lock className="size-5" />}
              title="Aucune période clôturée"
              description="Clôturez la période (semaine, quinzaine, mois…) pour figer la caisse et reporter le solde compté."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {periods.map((period) => {
                const ok = Math.abs(period.difference) < 1;
                return (
                  <li key={period.id} className="py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-[12.5px] font-semibold text-slate-800">
                          {dayLabel(period.start)} → {dayLabel(period.end)}
                        </p>
                        <p className="text-[10.5px] text-slate-400">
                          Clôturée par {period.closedBy ?? 'non renseigné'} · {formatDate(period.closedAt)}
                          {period.note ? ` · ${period.note}` : ''}
                        </p>
                      </div>
                      <div className="text-right text-[11px] text-slate-500">
                        <p>
                          Théorique {formatMoney(period.expectedCash)} · Compté {formatMoney(period.countedCash)}
                        </p>
                        <p className={ok ? 'font-semibold text-brand-700' : 'font-semibold text-red-600'}>
                          Écart {period.difference > 0 ? '+' : ''}
                          {formatMoney(period.difference)}
                        </p>
                      </div>
                      {can('records.delete') && period.id === lastId ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            askVoid({
                              title: `Rouvrir la période du ${dayLabel(period.start)} au ${dayLabel(period.end)}`,
                              description:
                                'Les saisies redeviendront possibles dans cette période. La réouverture est inscrite au journal d’audit.',
                              confirmLabel: 'Rouvrir la période',
                              successMessage: 'Période rouverte.',
                              run: (o) => reopenCashPeriod(period.id!, o),
                            })
                          }
                        >
                          <Unlock className="size-3.5" /> Rouvrir
                        </Button>
                      ) : null}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-slate-400">
                      <span>Ouverture : {formatMoney(period.openingCash)}</span>
                      <span>Entrées : {formatMoney(period.inflows)}</span>
                      <span>Sorties : {formatMoney(period.outflows)}</span>
                      <span>Versé en banque : {formatMoney(period.bankDeposited)}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Mouvements bancaires"
          subtitle="Versements des espèces en banque et retraits"
          action={<Landmark className="size-4 text-slate-300" />}
        />
        <div className="px-4 pb-3 sm:px-5">
          {entries.length === 0 ? (
            <EmptyState
              icon={<Landmark className="size-5" />}
              title="Aucun versement"
              description="Après chaque période, versez les espèces en banque : la caisse repart du montant compté."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {entries.map((entry) => (
                <li key={entry.id} className={cx('flex flex-wrap items-center gap-2 py-2.5', entry.voidedAt && 'opacity-50')}>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-semibold text-slate-800">
                      {entry.kind === 'deposit' ? 'Versement' : 'Retrait'} · {entry.account}
                      {entry.voidedAt ? ' (annulé)' : ''}
                    </p>
                    <p className="text-[10.5px] text-slate-400">
                      {formatDate(entry.date)}
                      {entry.reference ? ` · bordereau ${entry.reference}` : ''}
                      {entry.createdBy ? ` · ${entry.createdBy}` : ''}
                      {entry.note ? ` · ${entry.note}` : ''}
                    </p>
                  </div>
                  <p
                    className={cx(
                      'text-[13px] font-semibold tabular-nums',
                      entry.kind === 'deposit' ? 'text-brand-700' : 'text-slate-600',
                    )}
                  >
                    {entry.kind === 'deposit' ? '+' : '−'}
                    {formatMoney(entry.amount)}
                  </p>
                  {!entry.voidedAt && user && can('cash.manage') ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        askVoid({
                          title: 'Annuler ce mouvement bancaire',
                          description: 'Une écriture inverse est ajoutée dans la caisse ; rien n’est effacé.',
                          confirmLabel: 'Annuler le mouvement',
                          successMessage: 'Mouvement annulé.',
                          run: (o) => voidBankEntry(entry.id!, o),
                        })
                      }
                    >
                      Annuler
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      {bankModal ? <BankModal initialKind={bankModal} onClose={() => setBankModal(null)} /> : null}
      {transferOpen ? <TransferModal onClose={() => setTransferOpen(false)} /> : null}
      {fundsOpen ? <FundsModal onClose={() => setFundsOpen(false)} /> : null}
      {closeOpen ? <ClosePeriodModal start={start} onClose={() => setCloseOpen(false)} /> : null}
    </div>
  );
}
