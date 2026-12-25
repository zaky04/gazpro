import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BadgePercent,
  Banknote,
  CalendarRange,
  Target,
  Trash2,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  loadCommissionPayments,
  freezeCommissionMonth,
  isCommissionMonthFrozen,
  loadSellerPerformance,
  unfreezeCommissionMonth,
  monthKeyOf,
  saveCommissionPayment,
} from '../db/db';
import type { CommissionPayment, SellerPerformance } from '../db/types';
import { useAuth } from '../lib/auth-context';
import { dayKey } from '../lib/dates';
import { formatDateTime, formatMoney, plural } from '../lib/format';
import { useSettings } from '../lib/hooks';
import { cx } from '../lib/cx';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  inputCls,
  Modal,
  PageHeader,
  textareaCls,
} from '../components/ui';
import { RoleBadge } from '../components/AuthGate';
import { useToast } from '../components/Toast';
import { useVoidDialog } from '../components/VoidModal';
import { askDialog, confirmDialog } from '../components/Dialog';
import { HistoryButton } from '../components/HistoryButton';
import { voidCommissionPayment } from '../db/voids';

/** « 2026-12 » → « décembre 2026 ». */
function monthLabel(month: string): string {
  const date = new Date(`${month}-01T12:00:00`);
  if (Number.isNaN(date.getTime())) return month;
  return date.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
}

function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function Kpi({
  label,
  value,
  hint,
  icon,
  tone,
  className,
}: {
  label: string;
  value: string;
  hint: string;
  icon: React.ReactNode;
  tone: 'brand' | 'amber' | 'rose' | 'slate';
  className?: string;
}) {
  const accents = {
    brand: 'border-t-brand-600',
    amber: 'border-t-clay-500',
    rose: 'border-t-red-500',
    slate: 'border-t-slate-300',
  };
  const tones = {
    brand: 'text-brand-600',
    amber: 'text-clay-600',
    rose: 'text-red-600',
    slate: 'text-slate-400',
  };
  return (
    <Card className={cx('flex flex-col justify-between border-t-2 p-4', accents[tone], className)}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500">
          {label}
        </p>
        <span className={cx('shrink-0', tones[tone])}>{icon}</span>
      </div>
      <div className="mt-3">
        <p className="figure text-[27px] leading-none text-slate-900">{value}</p>
        <p className="mt-2.5 text-[12px] leading-relaxed text-slate-500">{hint}</p>
      </div>
    </Card>
  );
}

function CommissionModal({
  row,
  period,
  onClose,
}: {
  row: SellerPerformance;
  period: string;
  onClose: () => void;
}) {
  const { show } = useToast();
  const { user } = useAuth();
  const settings = useSettings();
  const [amount, setAmount] = useState(String(row.remaining));
  const [dateStr, setDateStr] = useState(dayKey(new Date()));
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const value = Math.max(0, Number.parseInt(amount, 10) || 0);

  async function submit() {
    if (value <= 0) {
      show('Indiquez un montant supérieur à zéro.', 'error');
      return;
    }
    if (value > row.remaining) {
      show(`Le montant dépasse le reste à verser (${formatMoney(row.remaining)}).`, 'error');
      return;
    }
    setSaving(true);
    try {
      await saveCommissionPayment({
        userId: row.userId,
        period,
        amount: value,
        date: dateStr ? new Date(`${dateStr}T12:00:00`).toISOString() : undefined,
        note,
        createdBy: user?.name,
        labels: settings.labels,
      });
      show(`${settings.labels.commission} versée.`);
      onClose();
    } catch (error) {
      show(error instanceof Error ? error.message : 'Versement impossible.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      title={`Verser la ${settings.labels.commission.toLowerCase()}`}
      subtitle={`${row.name} · ${monthLabel(period)}`}
      onClose={onClose}
      width="md"
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={submit} disabled={saving || value <= 0}>
            {saving ? 'Versement…' : `Verser ${formatMoney(value)}`}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: 'CA du mois', value: row.revenue },
            { label: 'Déjà versé', value: row.paid },
            { label: 'Reste à verser', value: row.remaining },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-md border border-slate-200 bg-slate-50/60 px-3 py-2.5"
            >
              <p className="text-[12px] font-medium text-slate-500">{item.label}</p>
              <p className="mt-1 text-[13px] font-semibold tabular-nums text-slate-900">
                {formatMoney(item.value)}
              </p>
            </div>
          ))}
        </div>

        <p className="rounded-md border-l-2 border-brand-300 bg-brand-50/60 px-3 py-2 text-[12px] leading-snug text-brand-800">
          {settings.labels.commission} = {row.commissionRate ?? 0} % × chiffre d’affaires, soit{' '}
          {formatMoney(row.commissionDue)}. Le versement sort de la caisse du {settings.labels.warehouse.toLowerCase()} et apparaît au
          journal.
        </p>

        <Field
          label="Montant à verser (FCFA)"
          hint="Un acompte est possible : versez une partie et soldez plus tard."
        >
          <input
            type="number"
            min={0}
            max={row.remaining}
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
            onClick={() => setAmount(String(row.remaining))}
            disabled={row.remaining <= 0}
          >
            Tout verser
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAmount(String(Math.round(row.remaining / 2)))}
            disabled={row.remaining <= 0}
          >
            Moitié
          </Button>
        </div>
        <Field label="Date du versement">
          <input
            type="date"
            className={inputCls}
            value={dateStr}
            max={dayKey(new Date())}
            onChange={(event) => setDateStr(event.target.value)}
          />
        </Field>
        <Field label="Note (facultatif)">
          <textarea
            className={textareaCls}
            placeholder="Ex. solde de novembre, remis en main propre…"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={160}
          />
        </Field>
      </div>
    </Modal>
  );
}

/** Page « Équipe & commissions » : objectifs, performance et versements. */
export function TeamPage() {
  const settings = useSettings();
  const { can, user } = useAuth();
  const { show } = useToast();
  const { askVoid, canVoid, dialog } = useVoidDialog();
  const [month, setMonth] = useState(monthKeyOf());
  const [payFor, setPayFor] = useState<SellerPerformance | null>(null);

  const rows = useLiveQuery(() => loadSellerPerformance(month), [month], [] as SellerPerformance[]);
  const payments = useLiveQuery(
    () => loadCommissionPayments(month),
    [month],
    [] as CommissionPayment[],
  );

  const frozen = useLiveQuery(() => isCommissionMonthFrozen(month), [month], false);
  const monthEnded = month < monthKeyOf();

  async function freeze() {
    const ok = await confirmDialog({
      title: `Figer ${monthLabel(month)} ?`,
      message: `Le chiffre d’affaires et les taux de ce mois ne changeront plus, même si une ${settings.labels.sale.toLowerCase()} est annulée ensuite.`,
      confirmLabel: 'Figer le mois',
    });
    if (!ok) return;
    try {
      await freezeCommissionMonth(month, { createdBy: user?.name, actorRole: user?.role });
      show('Mois figé.');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Opération impossible.', 'error');
    }
  }

  async function unfreeze() {
    const reason = await askDialog({
      title: `Débloquer ${monthLabel(month)}`,
      label: 'Motif',
      minLength: 3,
      confirmLabel: 'Débloquer',
    });
    if (reason === null) return;
    try {
      await unfreezeCommissionMonth(month, { reason, createdBy: user?.name, actorRole: user?.role });
      show('Mois débloqué : les montants sont recalculés.');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Opération impossible.', 'error');
    }
  }

  const revenue = rows.reduce((sum, row) => sum + row.revenue, 0);
  const targetTotal = rows.reduce((sum, row) => sum + (row.salesTarget ?? 0), 0);
  const due = rows.reduce((sum, row) => sum + row.commissionDue, 0);
  const paid = rows.reduce((sum, row) => sum + row.paid, 0);
  const remaining = rows.reduce((sum, row) => sum + row.remaining, 0);
  const progress = targetTotal > 0 ? Math.min(100, (revenue / targetTotal) * 100) : 0;

  function removePayment(payment: CommissionPayment) {
    askVoid({
      title: `Annuler le versement de ${formatMoney(payment.amount)}`,
      confirmLabel: 'Annuler l’opération',
      successMessage: 'Versement annulé.',
      run: (o) => voidCommissionPayment(payment.id!, { ...o, labels: settings.labels }),
    });
  }

  return (
    <div>
      {dialog}
      <PageHeader
        title={`Équipe & ${settings.labels.commissions.toLowerCase()}`}
        subtitle={`Objectifs de ventes, performance et ${settings.labels.commissions.toLowerCase()} versées — ${monthLabel(month)}.`}
        actions={
          <div className="flex items-center gap-2">
            <CalendarRange className="size-4 text-slate-400" />
            <input
              type="month"
              className={cx(inputCls, 'h-9 w-[168px] py-1.5')}
              value={month}
              onChange={(event) => setMonth(event.target.value || monthKeyOf())}
            />
            {monthEnded && frozen ? (
              <span className="whitespace-nowrap">
                <Badge tone="brand">Mois figé</Badge>
              </span>
            ) : null}
            {monthEnded && !frozen && can('cash.manage') ? (
              <Button size="sm" variant="outline" onClick={() => void freeze()}>
                Figer le mois
              </Button>
            ) : null}
            {monthEnded && frozen && can('users.manage') ? (
              <Button size="sm" variant="outline" onClick={() => void unfreeze()}>
                Débloquer
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label={`${settings.labels.sales} de l'équipe`}
          value={formatMoney(revenue)}
          hint={`${rows.length} membre(s) suivi(s)`}
          icon={<TrendingUp className="size-4" />}
          tone="brand"
        />
        <Kpi
          label="Objectif global"
          value={targetTotal > 0 ? `${Math.round(progress)} %` : '—'}
          hint={
            targetTotal > 0
              ? `${formatMoney(revenue)} sur ${formatMoney(targetTotal)}`
              : 'Aucun objectif défini'
          }
          icon={<Target className="size-4" />}
          tone="amber"
        />
        <Kpi
          label={`${settings.labels.commissions} dues`}
          value={formatMoney(due)}
          hint={`${formatMoney(paid)} déjà versé(s)`}
          icon={<BadgePercent className="size-4" />}
          tone="brand"
        />
        <Kpi
          label="Reste à verser"
          value={formatMoney(remaining)}
          hint={remaining > 0 ? 'À régler avec l’équipe' : 'Tout est réglé'}
          icon={<Banknote className="size-4" />}
          tone={remaining > 0 ? 'rose' : 'slate'}
        />
      </div>

      <Card className="mt-4">
        <CardHeader
          title="Performance par membre"
          subtitle={`${settings.labels.sales} attribuées au nom de la personne · ${monthLabel(month)}`}
          action={<Badge tone="slate">{rows.length}</Badge>}
        />
        <div className="p-4 pt-3 sm:p-5 sm:pt-3">
          {rows.length === 0 ? (
            <EmptyState
              icon={<Users className="size-5" />}
              title="Aucun membre à suivre"
              description={`Créez les comptes de votre équipe dans Paramètres, puis fixez un ${settings.labels.salesTarget.toLowerCase()} et un taux de ${settings.labels.commission.toLowerCase()}.`}
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {rows.map((row) => {
                const reached = row.salesTarget
                  ? row.revenue >= row.salesTarget
                  : false;
                return (
                  <li key={row.userId} className="py-3.5">
                    <div className="flex items-start gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-full tone-solid bg-brand-800 text-[12px] font-semibold text-white">
                        {initials(row.name)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-[13px] font-semibold text-slate-800">
                            {row.name}
                          </p>
                          <RoleBadge role={row.role} />
                          {reached ? <Badge tone="brand">Objectif atteint</Badge> : null}
                          {!row.active ? <Badge tone="slate">Désactivé</Badge> : null}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-slate-400">
                          <span>
                            {row.salesCount} {plural(row.salesCount, settings.labels.sale, settings.labels.sales)} ·{' '}
                            {formatMoney(row.revenue)}
                          </span>
                          {row.salesTarget ? (
                            <span>
                              {settings.labels.salesTarget} : {formatMoney(row.salesTarget)}
                            </span>
                          ) : (
                            <span>Aucun objectif</span>
                          )}
                          {row.commissionRate ? (
                            <span>
                              Taux : {row.commissionRate} % · dû {formatMoney(row.commissionDue)}
                            </span>
                          ) : (
                            <span>Aucune {settings.labels.commission.toLowerCase()}</span>
                          )}
                        </div>
                        {row.salesTarget ? (
                          <div className="mt-2 flex items-center gap-2">
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={cx(
                                  'h-full rounded-full',
                                  reached ? 'bg-brand-700' : 'bg-clay-500',
                                )}
                                style={{ width: `${row.progress}%` }}
                              />
                            </div>
                            <span className="shrink-0 text-[12px] font-medium tabular-nums text-slate-500">
                              {Math.round(row.progress)} %
                            </span>
                          </div>
                        ) : null}
                        {row.commissionRate ? (
                          <p className="mt-1.5 text-[12px] text-slate-400">
                            Versé : {formatMoney(row.paid)} ·{" "}
                            <span className={row.remaining > 0 ? 'font-semibold text-clay-700' : ''}>
                              reste {formatMoney(row.remaining)}
                            </span>
                            {row.overpaid > 0 ? (
                              <span className="ml-1 font-semibold text-red-600">
                                · trop versé {formatMoney(row.overpaid)}
                              </span>
                            ) : null}
                          </p>
                        ) : null}
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-[14px] font-semibold tabular-nums text-slate-900">
                          {formatMoney(row.revenue)}
                        </p>
                        <p className="mt-0.5 text-[12px] text-slate-400">chiffre d’affaires</p>
                        {row.commissionRate ? (
                          <p
                            className={cx(
                              'mt-1 text-[12px] font-semibold tabular-nums',
                              row.remaining > 0 ? 'text-clay-700' : 'text-brand-700',
                            )}
                          >
                            {row.remaining > 0 ? `Reste ${formatMoney(row.remaining)}` : 'Soldé'}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    {row.commissionRate ? (
                      <div className="mt-2 flex flex-wrap gap-2 pl-[52px]">
                        <Button
                          size="sm"
                          variant={row.remaining > 0 ? 'primary' : 'outline'}
                          disabled={row.remaining <= 0}
                          onClick={() => setPayFor(row)}
                        >
                          <Banknote className="size-3.5" />
                          {row.remaining > 0
                            ? `Verser ${formatMoney(row.remaining)}`
                            : `${settings.labels.commission} soldée`}
                        </Button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>

      <Card className="mt-4">
        <CardHeader
          title={`Versements du mois`}
          subtitle={`${settings.labels.commissions} payées à l’équipe — ${monthLabel(month)}`}
          action={<Badge tone="slate">{payments.length}</Badge>}
        />
        <div className="px-4 pb-3 sm:px-5">
          {payments.length === 0 ? (
            <EmptyState
              icon={<BadgePercent className="size-5" />}
              title="Aucun versement"
              description={`Les ${settings.labels.commissions.toLowerCase()} versées apparaîtront ici, avec leur auteur et leur date.`}
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {payments.map((payment) => (
                <li key={payment.id} className="flex items-start gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-semibold text-slate-800">
                      {payment.userName}
                      <span className="ml-1.5 font-normal text-slate-400">
                        · {formatMoney(payment.amount)}
                      </span>
                    </p>
                    <p className="text-[12px] text-slate-400">
                      {formatDateTime(payment.date)} · {monthLabel(payment.period)} · par{' '}
                      {payment.createdBy ?? 'non renseigné'}
                    </p>
                    {payment.note ? (
                      <p className="mt-0.5 text-[12px] text-slate-500">{payment.note}</p>
                    ) : null}
                  </div>
                  <HistoryButton entity="commissionPayment" id={payment.id!} title={`Versement ${payment.userName}`} />
                  {can('records.delete') && canVoid(payment.date) ? (
                    <button
                      type="button"
                      onClick={() => removePayment(payment)}
                      className="grid size-7 shrink-0 place-items-center rounded-md text-slate-300 transition hover:bg-red-50 hover:text-red-600"
                      aria-label="Annuler le versement"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      <p className="mt-3 flex items-start gap-2 px-1 text-[12px] leading-snug text-slate-400">
        <Users className="mt-0.5 size-3.5 shrink-0" />
        Les ventes sont rattachées au nom du compte qui les a enregistrées. Renommer un compte ne
        réattribue pas l’historique : faites-le en début de mois, puis ajustez les objectifs dans
        Paramètres.
      </p>

      {payFor ? (
        <CommissionModal row={payFor} period={month} onClose={() => setPayFor(null)} />
      ) : null}
    </div>
  );
}
