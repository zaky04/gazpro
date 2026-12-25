import { BackupReminder, DailySummaryButton, StorageNotice } from '../components/DashboardNotices';
import { SetupPrompt } from '../components/SetupPrompt';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Package,
  PackageCheck,
  Plus,
  Receipt,
  ShoppingCart,
  Target,
  Truck,
  Wallet,
} from 'lucide-react';
import { db, loadSellerPerformance, monthKeyOf } from '../db/db';
import { useCashBalance, useReport, useSettings, useStock } from '../lib/hooks';
import { useAuth } from '../lib/auth-context';
import {
  formatDayShort,
  formatLongDate,
  formatMoney,
  formatMoneyShort,
  formatTime,
  percent,
  plural,
} from '../lib/format';
import { dayKey } from '../lib/dates';
import { Button, Card, CardHeader, EmptyState, PageHeader, statBandCls } from '../components/ui';
import { cx } from '../lib/cx';

function KpiCard({
  label,
  value,
  hint,
  tone = 'slate',
}: {
  label: string;
  value: string;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: 'brand' | 'emerald' | 'amber' | 'slate';
}) {
  const valueTone = tone === 'amber' ? 'text-clay-700' : 'text-slate-900';
  return (
    <div className="bg-surface p-4">
      <p className="text-[12px] font-medium text-slate-500">{label}</p>
      <p className={cx('figure mt-2 text-[27px] leading-none', valueTone)}>{value}</p>
      {hint ? <p className="mt-2 text-[12px] leading-relaxed text-slate-500">{hint}</p> : null}
    </div>
  );
}

export function DashboardPage() {
  const today = useReport('today');
  const week = useReport('7d');
  const stock = useStock();
  const cash = useCashBalance();
  const settings = useSettings();
  const { can, user } = useAuth();

  const recentSales = useLiveQuery(
    async () =>
      (await db.sales.orderBy('date').reverse().filter((sale) => !sale.voidedAt).limit(6).toArray()),
    [],
    [],
  );

  const myStats = useLiveQuery(
    async () => {
      if (!user) return undefined;
      const rows = await loadSellerPerformance(monthKeyOf());
      return rows.find((row) => row.userId === user.id);
    },
    [user?.id],
    undefined,
  );

  const activeStock = stock.filter((row) => row.active);
  const totalFull = activeStock.reduce((sum, row) => sum + row.full, 0);
  const totalEmpty = activeStock.reduce((sum, row) => sum + row.empty, 0);
  const alerts = activeStock
    .filter((row) => row.full <= row.lowStock)
    .sort((a, b) => a.full - b.full)
    .slice(0, 5);

  const hasGoal = Boolean(myStats && (myStats.salesTarget || myStats.commissionRate));
  const kpiCount =
    2 + (hasGoal ? 1 : 0) + (can('finance.view') ? 1 : 0) + (can('customer.view') ? 1 : 0);

  const daily = week?.daily ?? [];
  const maxRevenue = Math.max(...daily.map((day) => day.revenue), 1);
  const todayKey = daily[daily.length - 1]?.key;

  return (
    <div>
      <PageHeader
        title="Tableau de bord"
        subtitle={`${formatLongDate()} · ${settings.storeName}${
          user ? ` · ${user.name}` : ''
        }`}
        actions={
          <>
            <DailySummaryButton />
            {can('purchase.manage') ? (
              <Link to="/achats">
                <Button variant="outline" size="sm">
                  <Truck className="size-4" /> {settings.labels.purchase}
                </Button>
              </Link>
            ) : null}
            {can('sale.create') ? (
              <Link to="/vente">
                <Button size="sm">
                  <Plus className="size-4" /> Nouvelle {settings.labels.sale.toLowerCase()}
                </Button>
              </Link>
            ) : null}
          </>
        }
      />

      <SetupPrompt />
      <BackupReminder />
      <StorageNotice />

      <div
        className={`${statBandCls} grid-cols-2 [&>*:last-child:nth-child(odd)]:col-span-2 lg:grid-cols-[repeat(var(--n),minmax(0,1fr))] lg:[&>*:last-child:nth-child(odd)]:col-span-1`}
        style={{ '--n': kpiCount } as React.CSSProperties}
      >
        <KpiCard
          label={`${settings.labels.sales} du jour`}
          value={formatMoney(today?.revenue ?? 0)}
          hint={
            <>
              {today?.salesCount ?? 0} {plural(today?.salesCount ?? 0, settings.labels.sale, settings.labels.sales)} ·{' '}
              {today?.bottlesSold ?? 0} {plural(today?.bottlesSold ?? 0, settings.labels.bottle, settings.labels.bottles)}
              {can('finance.view') ? (
                <>
                  {' '}
                  · {settings.simpleMode ? settings.labels.salesGain.toLowerCase() : 'marge'} {formatMoney(today?.margin ?? 0)} (
                  {percent(today?.margin ?? 0, today?.revenue ?? 1)})
                </>
              ) : null}
            </>
          }
          icon={<ShoppingCart className="size-4" />}
          tone="brand"
        />
        {myStats && (myStats.salesTarget || myStats.commissionRate) ? (
          <div className="bg-surface p-4">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[12px] font-medium text-slate-500">
                {myStats.salesTarget
                  ? `Mon ${settings.labels.salesTarget.toLowerCase()}`
                  : `Ma ${settings.labels.commission.toLowerCase()}`}
              </p>
            </div>
            <div className="mt-3">
              <p className="figure text-[27px] leading-none text-slate-900">
                {formatMoney(myStats.revenue)}
              </p>
              {myStats.salesTarget ? (
                <>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-brand-600"
                      style={{ width: `${myStats.progress}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-[12px] font-medium text-slate-400">
                    {Math.round(myStats.progress)} % de {formatMoney(myStats.salesTarget)}
                  </p>
                </>
              ) : null}
              {myStats.commissionRate ? (
                <p className="mt-1.5 text-[12px] font-medium text-slate-400">
                  {settings.labels.commission} {formatMoney(myStats.commissionDue)} · reste{' '}
                  {formatMoney(myStats.remaining)}
                </p>
              ) : null}
            </div>
          </div>
        ) : null}
        {can('finance.view') ? (
          <KpiCard
            label={settings.simpleMode ? settings.labels.moneyAvailable : 'Trésorerie'}
            value={formatMoney(cash)}
            hint={`Solde de ${settings.labels.cash.toLowerCase()} disponible`}
            icon={<Wallet className="size-4" />}
            tone="emerald"
          />
        ) : null}
        {can('customer.view') ? (
          <KpiCard
            label={settings.simpleMode ? settings.labels.owedToMe : `Créances ${settings.labels.customers.toLowerCase()}`}
            value={formatMoney(today?.receivables ?? 0)}
            hint={
              today?.debtorCount
                ? `${today.debtorCount} ${settings.labels.customers.toLowerCase()} débiteur(s)`
                : 'Aucune créance en cours'
            }
            icon={<CreditCard className="size-4" />}
            tone="amber"
          />
        ) : null}
        <KpiCard
          label={`${settings.labels.bottles} en stock`}
          value={String(totalFull)}
          hint={`${totalEmpty} ${settings.labels.emptyBottles.toLowerCase()} en ${settings.labels.warehouse.toLowerCase()}`}
          icon={<Package className="size-4" />}
          tone="slate"
        />
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title={`${settings.labels.sales} des 7 derniers jours`}
            subtitle={
              week && can('finance.view')
                ? `Chiffre d’affaires ${formatMoney(week.revenue)} · marge ${formatMoney(
                    week.margin,
                  )}`
                : undefined
            }
          />
          <div className="px-4 pb-4 pt-4">
            <div className="relative">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-40">
                {[0, 1, 2, 3].map((line) => (
                  <div
                    key={line}
                    className="absolute inset-x-0 border-t border-dashed border-slate-100"
                    style={{ top: `${line * 33.33}%` }}
                  />
                ))}
              </div>
              <div className="relative flex h-40 items-end gap-2 sm:gap-3">
                {daily.map((day) => {
                  const height =
                    day.revenue > 0 ? Math.max(6, Math.round((day.revenue / maxRevenue) * 96)) : 2;
                  const isToday = day.key === todayKey;
                  return (
                    <div
                      key={day.key}
                      className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
                    >
                      <span
                        className={cx(
                          'hidden text-[12px] font-medium tabular-nums sm:block',
                          isToday ? 'text-clay-700' : 'text-slate-500',
                        )}
                      >
                        {day.revenue > 0 ? formatMoneyShort(day.revenue) : ''}
                      </span>
                      <div
                        className={cx(
                          'w-full max-w-[30px] rounded-t-[3px] transition-all',
                          day.revenue === 0
                            ? 'bg-slate-200'
                            : isToday
                              ? 'bg-clay-500'
                              : 'bg-brand-300',
                        )}
                        style={{ height: `${height}px` }}
                        title={`${formatDayShort(day.date)} : ${formatMoney(day.revenue)}`}
                      />
                      <span
                        className={cx(
                          'truncate text-[12px] capitalize',
                          isToday ? 'font-semibold text-clay-800' : 'text-slate-500',
                        )}
                      >
                        {formatDayShort(day.date)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Alertes de stock"
            action={
              <Link
                to="/stock"
                className="shrink-0 whitespace-nowrap text-[12px] font-medium text-brand-700 hover:text-brand-800 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"
              >
                Voir le stock
              </Link>
            }
          />
          <div className="px-4 py-3">
            {alerts.length === 0 ? (
              <div className="flex flex-col items-center py-6 text-center">
                <span className="text-emerald-600">
                  <CheckCircle2 className="size-5" />
                </span>
                <p className="mt-2 text-[12.5px] font-medium text-slate-700">Stock suffisant</p>
                <p className="mt-0.5 text-[12px] text-slate-500">
                  Aucun produit sous le seuil d’alerte.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {alerts.map((row) => (
                  <li key={row.id} className="flex items-center gap-2.5 py-2.5">
                    <span
                      className={cx(
                        'shrink-0',
                        row.full === 0 ? 'text-red-600' : 'text-amber-600',
                      )}
                    >
                      <AlertTriangle className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-medium text-slate-700">
                        {row.brandName} · {row.name}
                      </p>
                      <p className="text-[12px] text-slate-500">
                        Seuil {row.lowStock} · {row.empty} {settings.labels.emptyBottles.toLowerCase()}
                      </p>
                    </div>
                    <span
                      className={cx(
                        'text-[13px] font-semibold tabular-nums',
                        row.full === 0 ? 'text-red-600' : 'text-amber-700',
                      )}
                    >
                      {row.full}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title={`Dernières ${settings.labels.sales.toLowerCase()}`}
            action={
              can('accounting.view') ? (
                <Link
                  to="/comptabilite?tab=journal&kind=sale"
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-brand-700 hover:text-brand-800 pointer-coarse:min-h-11"
                >
                  Journal <ArrowRight className="size-3.5" />
                </Link>
              ) : undefined
            }
          />
          {recentSales.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<Receipt className="size-5" />}
                title={`Aucun enregistrement de ${settings.labels.sale.toLowerCase()}`}
                description="Créez votre premier enregistrement pour voir votre activité ici."
                action={
                  <Link to="/vente">
                    <Button size="sm">
                      <Plus className="size-4" /> Nouvelle {settings.labels.sale.toLowerCase()}
                    </Button>
                  </Link>
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12.5px]">
                <thead>
                  <tr className="border-b border-slate-100 text-[12px] text-slate-500">
                    <th className="px-4 py-2 font-medium">{settings.labels.customer}</th>
                    <th className="hidden px-4 py-2 font-medium sm:table-cell">Type</th>
                    <th className="hidden px-4 py-2 font-medium md:table-cell">Enregistrée par</th>
                    <th className="px-4 py-2 font-medium">Heure</th>
                    <th className="px-4 py-2 text-right font-medium">Montant</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentSales.map((sale) => (
                    <tr key={sale.id} className="hover:bg-slate-50">
                      <td className="max-w-[160px] truncate px-4 py-2.5 font-medium text-slate-800">
                        {sale.customer || settings.labels.walkInCustomer}
                      </td>
                      <td className="hidden px-4 py-2.5 text-slate-500 sm:table-cell">
                        {sale.mode === 'exchange'
                          ? settings.labels.exchange
                          : settings.labels.withBottle}
                        {sale.paymentMode === 'credit' ? ` · ${settings.labels.credit}` : ''}
                      </td>
                      <td className="hidden px-4 py-2.5 text-slate-500 md:table-cell">
                        {sale.createdBy ?? '—'}
                      </td>
                      <td className="px-4 py-2.5 text-slate-500">
                        {dayKey(sale.date) === dayKey(new Date())
                          ? formatTime(sale.date)
                          : formatDayShort(sale.date)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-slate-800">
                        {formatMoney(sale.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Actions rapides" />
          <div>
            {[
              {
                to: '/vente',
                label: `Nouvelle ${settings.labels.sale.toLowerCase()}`,
                icon: ShoppingCart,
                permission: 'sale.create' as const,
              },
              {
                to: '/achats',
                label: settings.labels.purchase,
                icon: Truck,
                permission: 'purchase.manage' as const,
              },
              {
                to: '/stock',
                label: settings.labels.emptyReturn,
                icon: PackageCheck,
                permission: 'emptyReturn.create' as const,
              },
              {
                to: '/clients',
                label: settings.labels.creditPayment,
                icon: CreditCard,
                permission: 'credit.use' as const,
              },
              {
                to: '/comptabilite?tab=depenses',
                label: settings.labels.expense,
                icon: Receipt,
                permission: 'expense.manage' as const,
              },
            ]
              .filter((action) => can(action.permission))
              .map((action) => {
                const Icon = action.icon;
                return (
                  <Link
                    key={action.label}
                    to={action.to}
                    className="flex items-center gap-2.5 border-b border-slate-100 px-4 py-2.5 last:border-0 hover:bg-slate-50"
                  >
                    <Icon className="size-4 shrink-0 text-slate-400" />
                    <span className="flex-1 text-[12.5px] font-medium text-slate-700">
                      {action.label}
                    </span>
                    <ChevronRight className="size-3.5 text-slate-300" />
                  </Link>
                );
              })}
          </div>
        </Card>
      </div>
    </div>
  );
}
