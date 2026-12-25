import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BarChart3 } from 'lucide-react';
import { loadAnalytics } from '../db/analytics';
import { useActiveWarehouseId, useSettings, useWarehouses } from '../lib/hooks';
import { formatMoney, formatNumber } from '../lib/format';
import { cx } from '../lib/cx';
import { dayKey, getPeriodRange, type PeriodKey } from '../lib/dates';
import { PeriodPicker } from '../components/PeriodPicker';
import { Card, CardHeader, EmptyState, PageHeader, Segmented } from '../components/ui';

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

// Abréviations courtes : douze colonnes doivent tenir côte à côte sans se chevaucher.
const MONTHS = ['jan', 'fév', 'mar', 'avr', 'mai', 'juin', 'juil', 'aoû', 'sep', 'oct', 'nov', 'déc'];

function monthLabel(key: string): string {
  return MONTHS[Number(key.split('-')[1]) - 1];
}

const oneDecimal = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 });

function Bars({
  values,
  labels,
  format = formatNumber,
  thinLabels = false,
}: {
  values: number[];
  labels: string[];
  format?: (v: number) => string;
  /** Sur téléphone, un libellé sur deux (en gardant le dernier) */
  thinLabels?: boolean;
}) {
  const max = Math.max(1, ...values);
  return (
    <div className="flex h-36 items-end gap-1 px-4 pb-3 pt-4">
      {values.map((v, i) => (
        <div key={labels[i]} className="flex min-w-0 flex-1 flex-col items-center gap-1">
          <span className="text-[12px] text-slate-500">{v > 0 ? format(v) : ''}</span>
          <div
            className="w-full rounded-[2px] bg-brand-700"
            style={{ height: `${Math.max(2, (v / max) * 80)}px`, opacity: v > 0 ? 1 : 0.2 }}
          />
          <span
            className={cx(
              'whitespace-nowrap text-[12px] text-slate-500',
              thinLabels && (values.length - 1 - i) % 2 === 1 && 'max-sm:invisible',
            )}
          >
            {labels[i]}
          </span>
        </div>
      ))}
    </div>
  );
}

export function AnalyticsPage() {
  const [period, setPeriod] = useState<PeriodKey>('30d');
  const [chosen, setChosen] = useState<string>();
  const settings = useSettings();
  const warehouses = useWarehouses();
  const activeId = useActiveWarehouseId();
  // Par défaut le dépôt actif, comme la page Stock ; les ventes et le stock suivent le même choix.
  const selected = chosen ?? (activeId === undefined ? undefined : String(activeId));
  const scope = selected === undefined ? undefined : selected === 'all' ? 'all' : Number(selected);

  // Le jour fait partie des dépendances : « Aujourd'hui » change de date à minuit.
  const day = dayKey(new Date());
  const data = useLiveQuery(
    () => loadAnalytics(getPeriodRange(period), scope),
    [period, scope, day],
  );

  if (!data) return null;

  const { rows, monthly, weekday, saleCount, observedDays, coverBasis } = data;
  const periodLabel = getPeriodRange(period).label;
  const totalMargin = rows.reduce((s, p) => s + p.margin, 0);
  const totalRevenue = rows.reduce((s, p) => s + p.revenue, 0);
  const accessoryRevenue = rows.reduce((s, p) => s + (p.accessory ? p.revenue : 0), 0);
  const unit = settings.labels.bottles;

  return (
    <div>
      <PageHeader
        title="Analyses"
        subtitle="Marge par produit, rotation du stock et saisonnalité des ventes."
      />

      <div className="mb-4">
        <PeriodPicker value={period} onChange={setPeriod} />
      </div>

      {warehouses.length > 1 && selected !== undefined && (
        <Segmented
          className="mb-4"
          value={selected}
          options={[
            ...warehouses.map((w) => ({ value: String(w.id), label: w.name })),
            { value: 'all', label: `Tous les ${settings.labels.warehouses.toLowerCase()}` },
          ]}
          onChange={setChosen}
        />
      )}

      {!data.hasSales ? (
        <EmptyState
          icon={<BarChart3 size={22} />}
          title="Pas encore de ventes"
          description="Les analyses apparaissent dès que des ventes sont enregistrées."
        />
      ) : (
        <div className="space-y-5">
          <Card>
            <CardHeader
              title={`Marge et rotation par produit · ${periodLabel}`}
              subtitle={`${formatNumber(saleCount)} vente(s). Marge totale ${formatMoney(totalMargin)} sur ${formatMoney(totalRevenue)} de ventes${
                accessoryRevenue > 0 ? `, dont ${formatMoney(accessoryRevenue)} d’accessoires` : ''
              }. Couverture : stock actuel moins les réservations, au rythme ${
                coverBasis === 'period' ? 'de la période' : 'des 30 derniers jours'
              }.`}
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-[12px] uppercase tracking-[0.12em] text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Produit</th>
                    <th className="px-4 py-2 text-right">Vendues</th>
                    <th className="px-4 py-2 text-right">Marge</th>
                    <th className="px-4 py-2 text-right">Taux</th>
                    <th className="px-4 py-2 text-right">Par jour</th>
                    <th className="px-4 py-2 text-right">Stock actuel</th>
                    <th className="px-4 py-2 text-right">Couverture</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.productId} className="border-t border-slate-100">
                      <td className="px-4 py-2.5 font-medium whitespace-nowrap text-slate-900">
                        {p.name}
                        {p.accessory && (
                          <span className="block text-[12px] font-normal text-slate-500">accessoire</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        {p.qty > 0 ? formatNumber(p.qty) : <span className="text-slate-500">Aucune vente</span>}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">{formatMoney(p.margin)}</td>
                      <td className="px-4 py-2.5 text-right">
                        {p.marginRate === null ? '—' : `${Math.round(p.marginRate * 100)} %`}
                      </td>
                      <td className="px-4 py-2.5 text-right">{oneDecimal(p.perDay)}</td>
                      <td className="px-4 py-2.5 text-right">
                        {formatNumber(p.full)}
                        {p.reserved > 0 && (
                          <span className="block text-[12px] whitespace-nowrap text-slate-500">
                            {formatNumber(p.reserved)} réservées
                          </span>
                        )}
                      </td>
                      <td
                        className={cx(
                          'px-4 py-2.5 text-right whitespace-nowrap',
                          p.cover !== null && p.cover < 7 && 'font-medium text-clay-700',
                        )}
                      >
                        {p.cover === null ? '—' : `${p.cover} j`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader title="Saisonnalité" subtitle={`${unit} vendues par mois, 12 derniers mois`} />
              <Bars
                values={monthly.map((m) => m.qty)}
                labels={monthly.map((m) => monthLabel(m.month))}
                thinLabels
              />
            </Card>
            <Card>
              <CardHeader title="Jours forts" subtitle={`${unit} vendues en moyenne par jour de semaine`} />
              {observedDays >= 7 ? (
                <Bars values={weekday} labels={WEEKDAYS} format={oneDecimal} />
              ) : (
                <p className="px-4 py-6 text-sm text-slate-500">
                  Choisissez une période d’au moins 7 jours pour comparer les jours de la semaine.
                </p>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
