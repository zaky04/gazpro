import { confirmDialog } from './Dialog';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BellRing,
  CheckCircle2,
  MessageCircle,
  PackageOpen,
  Phone,
  Search,
  Trash2,
} from 'lucide-react';
import {
  deleteCreditReminder,
  DEPOSIT_ALERT_DAYS,
  loadCreditReminders,
  loadDepositAlerts,
  loadRecoverySchedule,
} from '../db/db';
import type { CreditReminder, DepositAlertRow, RecoveryRow } from '../db/types';
import { useAuth } from '../lib/auth-context';
import { dayKey } from '../lib/dates';
import { formatDate, formatDateTime, formatMoney } from '../lib/format';
import {
  buildDepositMessage,
  REMINDER_CHANNEL_LABELS,
  whatsappUrl,
} from '../lib/reminders';
import { useSettings } from '../lib/hooks';
import { cx } from '../lib/cx';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  inputCls,
  Segmented,
} from './ui';
import { PaymentModal, type PayableCustomer } from './PaymentModal';
import { ReminderModal } from './ReminderModal';
import { useToast } from './Toast';

type Scope = 'priority' | 'all' | 'promises';

function isPromiseValid(row: RecoveryRow, today: string): boolean {
  return Boolean(row.promisedDate && row.promisedDate >= today);
}

function needsAction(row: RecoveryRow, today: string): boolean {
  if (isPromiseValid(row, today)) return false;
  return row.overdueDays > 0 || row.dueInDays <= 3;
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
  icon: ReactNode;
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
        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">
          {label}
        </p>
        <span className={cx('shrink-0', tones[tone])}>{icon}</span>
      </div>
      <div className="mt-3">
        <p className="figure text-[27px] leading-none text-slate-900">{value}</p>
        <p className="mt-2.5 text-[11px] leading-relaxed text-slate-500">{hint}</p>
      </div>
    </Card>
  );
}

/** Onglet « Recouvrement » : échéancier, relances et consignes anciennes. */
export function CreditRecovery() {
  const settings = useSettings();
  const { user, can } = useAuth();
  const { show } = useToast();
  const [scope, setScope] = useState<Scope>('priority');
  const [search, setSearch] = useState('');
  const [reminderFor, setReminderFor] = useState<RecoveryRow | null>(null);
  const [paymentFor, setPaymentFor] = useState<PayableCustomer | null>(null);

  const today = dayKey(new Date());
  const rows = useLiveQuery(() => loadRecoverySchedule(), [], [] as RecoveryRow[]);
  const alerts = useLiveQuery(() => loadDepositAlerts(), [], [] as DepositAlertRow[]);
  const reminders = useLiveQuery(
    () => loadCreditReminders(),
    [],
    [] as CreditReminder[],
  );

  const overdueAmount = rows.reduce(
    (sum, row) => sum + (row.overdueDays > 0 ? row.balance : 0),
    0,
  );
  const toRemind = rows.filter((row) => needsAction(row, today)).length;
  const promises = rows.filter((row) => isPromiseValid(row, today)).length;
  const monthKey = today.slice(0, 7);
  const monthReminders = reminders.filter(
    (reminder) => dayKey(reminder.date).slice(0, 7) === monthKey,
  ).length;

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (scope === 'priority' && !needsAction(row, today)) return false;
      if (scope === 'promises' && !isPromiseValid(row, today)) return false;
      if (!term) return true;
      return `${row.name} ${row.phone ?? ''}`.toLowerCase().includes(term);
    });
  }, [rows, scope, search, today]);

  const recentReminders = reminders.slice(0, 12);

  async function removeReminder(reminder: CreditReminder) {
    const ok = await confirmDialog({
      title: `Supprimer la ${settings.labels.reminder.toLowerCase()} ?`,
      message: `${settings.labels.reminder} du ${formatDate(reminder.date)}.`,
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteCreditReminder(reminder.id!);
      show(`${settings.labels.reminder} supprimée.`);
    } catch (error) {
      show(error instanceof Error ? error.message : 'Suppression impossible.', 'error');
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi
          label="Encours en retard"
          value={formatMoney(overdueAmount)}
          hint="Dettes dont l’échéance est dépassée"
          icon={<BellRing className="size-4" />}
          tone="rose"
        />
        <Kpi
          label={`${settings.labels.reminders} ce mois`}
          value={String(monthReminders)}
          hint={`${toRemind} ${settings.labels.customers.toLowerCase()} à relancer`}
          icon={<CheckCircle2 className="size-4" />}
          tone="brand"
        />
        <Kpi
          className="col-span-2 lg:col-span-1"
          label="Promesses en cours"
          value={String(promises)}
          hint={
            promises > 0
              ? 'Paiements annoncés par les clients'
              : 'Aucune promesse de paiement active'
          }
          icon={<Phone className="size-4" />}
          tone="amber"
        />
      </div>

      <Card>
        <div className="flex flex-col gap-2.5 px-4 pt-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
          <div className="min-w-0">
            <h2 className="text-[14px] font-semibold leading-tight text-slate-900">
              Échéancier de recouvrement
            </h2>
            <p className="mt-1 text-[12px] text-slate-500">
              {filtered.length} {settings.labels.customers.toLowerCase()} affiché(s) · échéance = dette la plus ancienne + délai du
              {settings.labels.customer.toLowerCase()}
            </p>
          </div>
          <Segmented
            className="shrink-0 self-start"
            value={scope}
            onChange={(value) => setScope(value as Scope)}
            options={[
              { value: 'priority', label: 'À relancer' },
              { value: 'all', label: 'Débiteurs' },
              { value: 'promises', label: `Promesses (${promises})` },
            ]}
          />
        </div>
        <div className="p-4 pt-3 sm:p-5 sm:pt-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              className={cx(inputCls, 'pl-10')}
              placeholder={`Rechercher un ${settings.labels.customer.toLowerCase()} (nom, téléphone)…`}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="size-5" />}
              title={
                rows.length === 0
                  ? 'Aucune créance en cours'
                  : scope === 'promises'
                    ? 'Aucune promesse active'
                    : 'Aucun client à relancer'
              }
              description={
                rows.length === 0
                  ? 'Les ventes à crédit apparaîtront ici avec leur échéance.'
                  : 'Changez de filtre pour voir tous les clients débiteurs.'
              }
            />
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {filtered.map((row) => {
                const promised = isPromiseValid(row, today);
                return (
                  <li key={row.customerId} className="py-3.5">
                    <div className="flex items-start gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-800 text-[11.5px] font-semibold text-white">
                        {row.name
                          .trim()
                          .split(/\s+/)
                          .map((part) => part[0])
                          .slice(0, 2)
                          .join('')
                          .toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-[13px] font-semibold text-slate-800">
                            {row.name}
                          </p>
                          {row.overdueDays > 0 ? (
                            <Badge tone="rose">Retard {row.overdueDays} j</Badge>
                          ) : row.dueInDays === 0 ? (
                            <Badge tone="amber">Échéance aujourd’hui</Badge>
                          ) : (
                            <Badge tone="slate">Dû dans {row.dueInDays} j</Badge>
                          )}
                          {promised ? (
                            <Badge tone="brand">Promesse {formatDate(row.promisedDate!)}</Badge>
                          ) : row.promisedDate ? (
                            <Badge tone="amber">Promesse dépassée</Badge>
                          ) : null}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px] text-slate-400">
                          <span className="inline-flex items-center gap-1">
                            <Phone className="size-3" /> {row.phone || 'Sans téléphone'}
                          </span>
                          {row.daysSinceOldestDebt !== undefined ? (
                            <span>Dette la plus ancienne : {row.daysSinceOldestDebt} j</span>
                          ) : null}
                          <span>
                            {row.lastReminder
                              ? `Dernière ${settings.labels.reminder.toLowerCase()} : ${formatDate(
                                  row.lastReminder.date,
                                )} (${REMINDER_CHANNEL_LABELS[row.lastReminder.channel]})`
                              : 'Jamais relancé'}
                          </span>
                          {row.reminderCount > 1 ? (
                            <span>{row.reminderCount} relances</span>
                          ) : null}
                        </div>
                        {row.holdingBottles > 0 ? (
                          <p className="mt-1 inline-flex items-center gap-1 text-[10.5px] text-clay-600">
                            <PackageOpen className="size-3" />
                            {row.holdingBottles} {settings.labels.bottles.toLowerCase()} consignée(s)
                            {row.holdingDays !== undefined ? ` · depuis ${row.holdingDays} j` : ''}
                          </p>
                        ) : null}
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-[14px] font-semibold tabular-nums text-slate-900">
                          {formatMoney(row.balance)}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          0–30 j : {formatMoney(row.aging.current)}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          31 j et + : {formatMoney(row.aging.d31 + row.aging.d61 + row.aging.d90)}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2 pl-[52px]">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setReminderFor(row)}
                        disabled={!can('credit.use')}
                        title={
                          can('credit.use')
                            ? `Enregistrer une ${settings.labels.reminder.toLowerCase()}`
                            : 'Consultation seule'
                        }
                      >
                        <MessageCircle className="size-3.5" />
                        {can('credit.use') ? settings.labels.reminder : 'Relance'}
                      </Button>
                      {can('credit.use') ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setPaymentFor({
                              id: row.customerId,
                              name: row.name,
                              balance: row.balance,
                            })
                          }
                        >
                          Encaisser
                        </Button>
                      ) : null}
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
          title={`Consignes détenues depuis plus de ${DEPOSIT_ALERT_DAYS} jours`}
          subtitle={`${settings.labels.deposit} : ${settings.labels.emptyBottles.toLowerCase()} non rapportées — relancez le client.`}
          action={<Badge tone={alerts.length > 0 ? 'amber' : 'slate'}>{alerts.length}</Badge>}
        />
        <div className="px-4 pb-3 sm:px-5">
          {alerts.length === 0 ? (
            <EmptyState
              icon={<PackageOpen className="size-5" />}
              title={`Aucune ${settings.labels.deposit.toLowerCase()} ancienne`}
              description={`Les ${settings.labels.bottles.toLowerCase()} consignées des clients sont suivies depuis leur ${
                settings.labels.sale.toLowerCase()
              }.`}
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {alerts.map((alert) => {
                const message = buildDepositMessage(alert, settings);
                const url = whatsappUrl(alert.phone, message, settings.phonePrefix);
                return (
                  <li key={alert.customerId} className="flex items-start gap-3 py-3">
                    <span className="mt-0.5 shrink-0 text-clay-600">
                      <PackageOpen className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-[12.5px] font-semibold text-slate-800">
                          {alert.name}
                        </p>
                        <Badge tone="amber">{alert.days} j</Badge>
                      </div>
                      <p className="mt-0.5 text-[10.5px] text-slate-400">
                        {alert.bottles} {settings.labels.bottles.toLowerCase()} · {formatMoney(alert.depositValue)} de{' '}
                        {settings.labels.deposit.toLowerCase()} · depuis le{' '}
                        {formatDate(alert.oldestDate)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!url}
                      title={url ? 'Prévenir par WhatsApp' : 'Client sans téléphone'}
                      onClick={() => url && window.open(url, '_blank', 'noopener')}
                    >
                      <MessageCircle className="size-3.5" /> Prévenir
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader
          title={`Historique des ${settings.labels.reminders.toLowerCase()}`}
          subtitle={`Les dernières ${settings.labels.reminders.toLowerCase()} enregistrées, tous ${settings.labels.customers.toLowerCase()} confondus.`}
          action={<Badge tone="slate">{reminders.length}</Badge>}
        />
        <div className="px-4 pb-3 sm:px-5">
          {recentReminders.length === 0 ? (
            <EmptyState
              icon={<BellRing className="size-5" />}
              title={`Aucune ${settings.labels.reminder.toLowerCase()} enregistrée`}
              description={`Ouvrez la fiche d’un ${settings.labels.customer.toLowerCase()} débiteur puis « Relancer » pour garder une trace.`}
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentReminders.map((reminder) => (
                <li key={reminder.id} className="flex items-start gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-semibold text-slate-800">
                      {reminder.customerName}
                      <span className="ml-1.5 font-normal text-slate-400">
                        · {REMINDER_CHANNEL_LABELS[reminder.channel]}
                      </span>
                    </p>
                    <p className="text-[10.5px] text-slate-400">
                      {formatDateTime(reminder.date)} · {formatMoney(reminder.amount)} · par{' '}
                      {reminder.createdBy ?? 'non renseigné'}
                      {reminder.promisedDate
                        ? ` · promesse ${formatDate(reminder.promisedDate)}`
                        : ''}
                    </p>
                    {reminder.note ? (
                      <p className="mt-0.5 text-[10.5px] text-slate-500">{reminder.note}</p>
                    ) : null}
                  </div>
                  {can('records.delete') ? (
                    <button
                      type="button"
                      onClick={() => removeReminder(reminder)}
                      className="grid size-7 shrink-0 place-items-center rounded-md text-slate-300 transition hover:bg-red-50 hover:text-red-600"
                      aria-label={`Supprimer la ${settings.labels.reminder.toLowerCase()}`}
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

      {reminderFor && can('credit.use') ? (
        <ReminderModal row={reminderFor} onClose={() => setReminderFor(null)} />
      ) : null}
      {paymentFor ? (
        <PaymentModal customer={paymentFor} onClose={() => setPaymentFor(null)} />
      ) : null}
    </div>
  );
}
