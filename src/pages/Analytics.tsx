import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BarChart3 } from 'lucide-react';
import { db } from '../db/db';
import { useStock } from '../lib/hooks';
import { formatMoney, formatNumber } from '../lib/format';
import { addDays, startOfDay } from '../lib/dates';
import {
  analyzeProducts,
  daysOfCover,
  monthlySeries,
  weekdayProfile,
} from '../lib/analytics';
import { Card, CardHeader, EmptyState, PageHeader, Segmented } from '../components/ui';

type Span = '30' | '90' | '365';

const SPANS: { value: Span; label: string }[] = [
  { value: '30', label: '30 jours' },
  { value: '90', label: '90 jours' },
  { value: '365', label: '12 mois' },
];

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

function monthLabel(key: string): string {
  const [y, m] = key.split('-');
  return `${MONTHS[Number(m) - 1]} ${y.slice(2)}`;
}

function Bars({ values, labels }: { values: number[]; labels: string[] }) {
  const max = Math.max(1, ...values);
  return (
    <div className="flex h-36 items-end gap-1.5 px-4 pb-3 pt-4">
      {values.map((v, i) => (
        <div key={labels[i]} className="flex min-w-0 flex-1 flex-col items-center gap-1">
          <span className="text-[10px] text-slate-500">{v > 0 ? formatNumber(v) : ''}</span>
          <div
            className="w-full rounded-[2px] bg-brand-700"
            style={{ height: `${Math.max(2, (v / max) * 80)}px`, opacity: v > 0 ? 1 : 0.2 }}
          />
          <span className="truncate text-[10px] text-slate-500">{labels[i]}</span>
        </div>
      ))}
    </div>
  );
}

export function AnalyticsPage() {
  const [span, setSpan] = useState<Span>('90');
  const stock = useStock();
  const days = Number(span);

  const data = useLiveQuery(async () => {
    const since = addDays(startOfDay(), -(days - 1)).toISOString();
    const [sales, yearSales] = await Promise.all([
      db.sales.where('date').aboveOrEqual(since).toArray(),
      db.sales
        .where('date')
        .aboveOrEqual(addDays(startOfDay(), -365).toISOString())
        .toArray(),
    ]);
    const ids = new Set<number>();
    for (const s of yearSales) if (s.id !== undefined) ids.add(s.id);
    const items = (await db.saleItems.toArray()).filter((i) => ids.has(i.saleId));
    return {
      sales: sales.filter((s) => !s.voidedAt),
      yearSales: yearSales.filter((s) => !s.voidedAt),
      items,
    };
  }, [days]);

  if (!data) return null;

  const products = analyzeProducts(data.sales, data.items, days);
  const nameOf = (id: number) => stock.find((p) => p.id === id)?.name ?? `Produit ${id}`;
  const fullOf = (id: number) => stock.find((p) => p.id === id)?.full ?? 0;
  const monthly = monthlySeries(data.yearSales, data.items, 12);
  const weekday = weekdayProfile(data.sales, data.items);
  const totalMargin = products.reduce((s, p) => s + p.margin, 0);
  const totalRevenue = products.reduce((s, p) => s + p.revenue, 0);

  return (
    <div>
      <PageHeader
        title="Analyses"
        subtitle="Marge par produit, rotation du stock et saisonnalité des ventes."
        actions={<Segmented value={span} options={SPANS} onChange={setSpan} />}
      />

      {products.length === 0 ? (
        <EmptyState
          icon={<BarChart3 size={22} />}
          title="Pas encore de ventes sur cette période"
          description="Les analyses apparaissent dès que des ventes sont enregistrées."
        />
      ) : (
        <div className="space-y-5">
          <Card>
            <CardHeader
              title="Marge et rotation par produit"
              subtitle={`Marge totale ${formatMoney(totalMargin)} sur ${formatMoney(totalRevenue)} de gaz vendu`}
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-[10px] uppercase tracking-[0.12em] text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Produit</th>
                    <th className="px-4 py-2 text-right">Vendues</th>
                    <th className="px-4 py-2 text-right">Marge</th>
                    <th className="px-4 py-2 text-right">Taux</th>
                    <th className="px-4 py-2 text-right">Par jour</th>
                    <th className="px-4 py-2 text-right">Stock plein</th>
                    <th className="px-4 py-2 text-right">Couverture</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => {
                    const cover = daysOfCover(fullOf(p.productId), p.perDay);
                    return (
                      <tr key={p.productId} className="border-t border-slate-100">
                        <td className="px-4 py-2.5 font-medium text-slate-900">
                          {nameOf(p.productId)}
                        </td>
                        <td className="px-4 py-2.5 text-right">{formatNumber(p.qty)}</td>
                        <td className="px-4 py-2.5 text-right">{formatMoney(p.margin)}</td>
                        <td className="px-4 py-2.5 text-right">
                          {p.marginRate === null ? '—' : `${Math.round(p.marginRate * 100)} %`}
                        </td>
                        <td className="px-4 py-2.5 text-right">{p.perDay.toFixed(1)}</td>
                        <td className="px-4 py-2.5 text-right">{formatNumber(fullOf(p.productId))}</td>
                        <td
                          className={
                            'px-4 py-2.5 text-right ' +
                            (cover !== null && cover < 7 ? 'font-medium text-clay-700' : '')
                          }
                        >
                          {cover === null ? '—' : `${cover} j`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader title="Saisonnalité" subtitle="Bouteilles vendues par mois, 12 derniers mois" />
              <Bars values={monthly.map((m) => m.qty)} labels={monthly.map((m) => monthLabel(m.month))} />
            </Card>
            <Card>
              <CardHeader title="Jours forts" subtitle="Bouteilles vendues par jour de semaine" />
              <Bars values={weekday} labels={WEEKDAYS} />
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
