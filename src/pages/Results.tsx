import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Scale } from 'lucide-react';
import { useSettings } from '../lib/hooks';
import { endOfDay, startOfDay, type DateRange } from '../lib/dates';
import { formatMoney, formatNumber, percent, plural } from '../lib/format';
import {
  incomeStatement,
  loadFinanceData,
  monthlyResults,
  position,
  previousRange,
} from '../lib/results';
import { cx } from '../lib/cx';
import { Badge, Card, CardHeader, EmptyState, PageHeader, Segmented } from '../components/ui';

type Preset = 'month' | 'prev_month' | '30d' | 'quarter' | 'year' | 'custom';

const PRESETS: { value: Preset; label: string }[] = [
  { value: 'month', label: 'Ce mois' },
  { value: 'prev_month', label: 'Mois dernier' },
  { value: '30d', label: '30 jours' },
  { value: 'quarter', label: 'Trimestre' },
  { value: 'year', label: 'Année' },
  { value: 'custom', label: 'Dates' },
];

function rangeFor(preset: Preset, from: string, to: string): DateRange {
  const now = new Date();
  switch (preset) {
    case 'prev_month':
      return {
        start: new Date(now.getFullYear(), now.getMonth() - 1, 1),
        end: endOfDay(new Date(now.getFullYear(), now.getMonth(), 0)),
        label: 'Mois dernier',
      };
    case '30d':
      return {
        start: startOfDay(new Date(now.getTime() - 29 * 86_400_000)),
        end: endOfDay(now),
        label: '30 derniers jours',
      };
    case 'quarter':
      return {
        start: new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1),
        end: endOfDay(now),
        label: 'Ce trimestre',
      };
    case 'year':
      return { start: new Date(now.getFullYear(), 0, 1), end: endOfDay(now), label: 'Cette année' };
    case 'custom': {
      const start = from ? startOfDay(new Date(`${from}T12:00:00`)) : startOfDay(now);
      const end = to ? endOfDay(new Date(`${to}T12:00:00`)) : endOfDay(now);
      return { start, end: end < start ? endOfDay(start) : end, label: 'Période choisie' };
    }
    case 'month':
    default:
      return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: endOfDay(now), label: 'Ce mois-ci' };
  }
}

function Variation({ now, before, inverse }: { now: number; before: number; inverse?: boolean }) {
  if (before === 0 && now === 0) return <span className="text-slate-300">—</span>;
  const delta = now - before;
  const good = inverse ? delta <= 0 : delta >= 0;
  const text = before !== 0 ? `${delta >= 0 ? '+' : ''}${percent(delta, Math.abs(before))}` : 'nouveau';
  return <span className={cx('text-[12px] font-semibold', good ? 'text-brand-700' : 'text-red-600')}>{text}</span>;
}

function Line({
  label,
  value,
  before,
  bold,
  indent,
  inverse,
  sign = 1,
}: {
  label: string;
  value: number;
  before?: number;
  bold?: boolean;
  indent?: boolean;
  inverse?: boolean;
  sign?: 1 | -1;
}) {
  return (
    <div
      className={cx(
        'grid grid-cols-[1fr_auto_auto_64px] items-baseline gap-3 py-1.5 text-[12.5px]',
        bold && 'border-t border-slate-200 font-semibold text-slate-900',
        indent && 'pl-4 text-slate-600',
      )}
    >
      <span className="min-w-0 truncate">{label}</span>
      <span className="tabular-nums">{formatMoney(value * sign)}</span>
      <span className="hidden w-28 text-right tabular-nums text-slate-400 sm:block">
        {before !== undefined ? formatMoney(before * sign) : ''}
      </span>
      <span className="text-right">
        {before !== undefined ? <Variation now={value} before={before} inverse={inverse} /> : null}
      </span>
    </div>
  );
}

export function ResultsPage() {
  const settings = useSettings();
  const [preset, setPreset] = useState<Preset>('month');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const finance = useLiveQuery(async () => loadFinanceData(), []);

  const range = useMemo(() => rangeFor(preset, from, to), [preset, from, to]);
  const computed = useMemo(() => {
    if (!finance) return null;
    return {
      now: incomeStatement(finance, range),
      before: incomeStatement(finance, previousRange(range)),
      months: monthlyResults(finance, 6),
      position: position(finance),
    };
  }, [finance, range]);

  if (!computed) {
    return (
      <div>
        <PageHeader title="Résultats" subtitle="Chargement…" />
      </div>
    );
  }
  const { now, before, months, position: pos } = computed;
  const hasActivity = now.salesCount > 0 || now.chargesTotal > 0;
  const profitable = now.netResult >= 0;
  const maxAbs = Math.max(1, ...months.map((m) => Math.abs(m.netResult)));

  // Les charges de la période précédente, alignées par libellé.
  const beforeCharges = new Map(before.charges.map((row) => [row.label, row.amount]));
  const labels = [...new Set([...now.charges.map((r) => r.label), ...before.charges.map((r) => r.label)])];

  return (
    <div>
      <PageHeader
        title="Résultats"
        subtitle="Le dépôt gagne-t-il de l’argent ? Rentabilité, charges et patrimoine — séparés de la trésorerie."
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented value={preset} onChange={(v) => setPreset(v as Preset)} options={PRESETS} />
        {preset === 'custom' ? (
          <div className="flex items-center gap-2 text-[12px] text-slate-500">
            <input type="date" className="rounded-md border border-slate-300 bg-surface px-2 py-1.5" value={from} onChange={(e) => setFrom(e.target.value)} />
            <span>au</span>
            <input type="date" className="rounded-md border border-slate-300 bg-surface px-2 py-1.5" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className={cx('border-t-2 p-4', profitable ? 'border-t-brand-600' : 'border-t-red-500')}>
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500">{settings.simpleMode ? settings.labels.realGain : 'Résultat net'}</p>
          <p className={cx('figure mt-3 text-[27px] leading-none', profitable ? 'text-slate-900' : 'text-red-600')}>
            {formatMoney(now.netResult)}
          </p>
          <p className="mt-2.5 flex items-center gap-2 text-[12px] text-slate-500">
            {hasActivity ? (
              <Badge tone={profitable ? 'brand' : 'rose'}>{profitable ? 'Bénéficiaire' : 'Déficitaire'}</Badge>
            ) : null}
            <Variation now={now.netResult} before={before.netResult} />
            <span>vs période précédente</span>
          </p>
        </Card>
        <Card className="border-t-2 border-t-slate-300 p-4">
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500">Chiffre d’affaires</p>
          <p className="figure mt-3 text-[27px] leading-none text-slate-900">{formatMoney(now.revenue)}</p>
          <p className="mt-2.5 text-[12px] text-slate-500">
            {formatNumber(now.salesCount)} {plural(now.salesCount, settings.labels.sale, settings.labels.sales)} · {formatNumber(now.bottlesSold)} {plural(now.bottlesSold, settings.labels.bottle, settings.labels.bottles)} · <Variation now={now.revenue} before={before.revenue} />
          </p>
        </Card>
        <Card className="border-t-2 border-t-clay-500 p-4">
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500">{settings.simpleMode ? settings.labels.salesGain : 'Marge brute'}</p>
          <p className="figure mt-3 text-[27px] leading-none text-slate-900">{formatMoney(now.grossMargin)}</p>
          <p className="mt-2.5 text-[12px] text-slate-500">
            Taux {percent(now.grossMargin, now.revenue)} · <Variation now={now.grossMargin} before={before.grossMargin} />
          </p>
        </Card>
        <Card className="border-t-2 border-t-slate-300 p-4">
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500">Seuil de rentabilité</p>
          <p className="figure mt-3 text-[27px] leading-none text-slate-900">
            {now.breakEven === null ? '—' : formatMoney(now.breakEven)}
          </p>
          <p className="mt-2.5 text-[12px] text-slate-500">
            {now.breakEven === null
              ? 'Aucune vente sur la période'
              : now.revenue >= now.breakEven
                ? `Atteint : ${formatMoney(now.revenue - now.breakEven)} au-dessus`
                : `Il manque ${formatMoney(now.breakEven - now.revenue)} de ventes`}
          </p>
        </Card>
      </div>

      <Card className={cx('mt-3 border-l-2 p-4', now.realizedResult >= 0 ? 'border-l-brand-600' : 'border-l-red-500')}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500">Bénéfice réalisé</p>
            <p className={cx('figure mt-2 text-[27px] leading-none', now.realizedResult < 0 ? 'text-red-600' : 'text-slate-900')}>
              {formatMoney(now.realizedResult)}
            </p>
          </div>
          <p className="max-w-xl text-[12px] leading-snug text-slate-500">
            Résultat net {formatMoney(now.netResult)} moins {formatMoney(now.unrealizedMargin)} de marge pas encore
            effective : {percent(now.unpaidShare, 1)} du coût des bouteilles vendues est encore dû aux fournisseurs
            ({formatMoney(finance?.supplierDebt ?? 0)} de dettes fournisseurs en cours). Le bénéfice devient réel quand vous les remboursez.{' '}
            <span className="text-slate-600">Calcul « premier entré, premier sorti » : les règlements soldent les achats les plus anciens, les ventes consomment les arrivages dans l’ordre.</span>
          </p>
        </div>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-[3fr_2fr]">
        <Card>
          <CardHeader
            title="Compte de résultat"
            subtitle={`${range.label} · comparé à la période précédente`}
          />
          <div className="px-4 pb-4 sm:px-5">
            {!hasActivity ? (
              <EmptyState
                icon={<Scale className="size-5" />}
                title="Aucune activité"
                description="Aucune vente ni charge sur cette période."
              />
            ) : (
              <div className="divide-y divide-slate-100">
                <div className="grid grid-cols-[1fr_auto_auto_64px] gap-3 pb-1 text-[12px] font-semibold uppercase tracking-[0.1em] text-slate-400">
                  <span />
                  <span>Période</span>
                  <span className="hidden w-28 text-right sm:block">Précédente</span>
                  <span className="text-right">Évol.</span>
                </div>
                <Line label="Chiffre d’affaires (gaz)" value={now.revenue} before={before.revenue} />
                <Line label="Coût d’achat des bouteilles vendues" value={now.cost} before={before.cost} indent inverse sign={-1} />
                <Line label="Marge brute" value={now.grossMargin} before={before.grossMargin} bold />
                <Line label="Frais de livraison facturés" value={now.deliveryFees} before={before.deliveryFees} />
                {labels.map((label) => (
                  <Line
                    key={label}
                    label={label}
                    value={now.charges.find((r) => r.label === label)?.amount ?? 0}
                    before={beforeCharges.get(label) ?? 0}
                    indent
                    inverse
                    sign={-1}
                  />
                ))}
                <Line label="Total des charges" value={now.chargesTotal} before={before.chargesTotal} inverse sign={-1} bold />
                {now.cashDifferences !== 0 || before.cashDifferences !== 0 ? (
                  <Line label="Écarts de caisse (périodes clôturées)" value={now.cashDifferences} before={before.cashDifferences} />
                ) : null}
                <Line label="Résultat net (calculé à la vente)" value={now.netResult} before={before.netResult} bold />
                {now.unrealizedMargin > 0 || before.unrealizedMargin > 0 ? (
                  <Line label="Marge non réalisée (fournisseurs à rembourser)" value={now.unrealizedMargin} before={before.unrealizedMargin} indent inverse sign={-1} />
                ) : null}
                <Line label="Bénéfice réalisé" value={now.realizedResult} before={before.realizedResult} bold />
              </div>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Six derniers mois" subtitle="Résultat net par mois" />
          <div className="px-4 pb-4 pt-2 sm:px-5">
            <div className="flex h-44 items-center gap-2">
              {months.map((m) => {
                const h = Math.max(2, (Math.abs(m.netResult) / maxAbs) * 70);
                return (
                  <div key={m.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-center">
                    <div className="flex h-[80px] w-full items-end justify-center">
                      {m.netResult >= 0 ? <div className="w-full rounded-[2px] bg-brand-700" style={{ height: h }} /> : null}
                    </div>
                    <div className="h-px w-full bg-slate-300" />
                    <div className="flex h-[80px] w-full items-start justify-center">
                      {m.netResult < 0 ? <div className="w-full rounded-[2px] bg-red-500" style={{ height: h }} /> : null}
                    </div>
                    <span className="mt-1 text-[12px] text-slate-500">{m.label}</span>
                  </div>
                );
              })}
            </div>
            <p className="mt-1 text-[12px] text-slate-400">
              Dernier mois : {formatMoney(months[months.length - 1]?.netResult ?? 0)}
            </p>
          </div>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader title="Situation à ce jour" subtitle="Ce que le dépôt possède et ce qu’il doit" />
        <div className="grid gap-6 px-4 pb-4 sm:grid-cols-2 sm:px-5">
          <div>
            <p className="mb-1 text-[12px] font-semibold uppercase tracking-[0.1em] text-slate-500">Ce que le dépôt possède</p>
            {[
              [settings.labels.cash + ' (espèces)', pos.cash],
              ['Banque', pos.bank],
              ['Mobile money', pos.digital],
              ['Stock de bouteilles pleines (au prix d’achat)', pos.stockValue],
              ['Créances (clients et autres)', pos.receivables],
            ].map(([label, amount]) => (
              <div key={label as string} className="flex justify-between gap-3 py-1.5 text-[12.5px]">
                <span className="text-slate-600">{label}</span>
                <span className="tabular-nums">{formatMoney(amount as number)}</span>
              </div>
            ))}
            <div className="flex justify-between border-t border-slate-200 py-1.5 text-[12.5px] font-semibold">
              <span>Total</span>
              <span className="tabular-nums">{formatMoney(pos.assets)}</span>
            </div>
          </div>
          <div>
            <p className="mb-1 text-[12px] font-semibold uppercase tracking-[0.1em] text-slate-500">Ce que le dépôt doit</p>
            {[
              ['Dettes (fournisseurs, personnel, factures)', pos.supplierDebt],
              [`${settings.labels.deposit} à rembourser aux clients`, pos.depositLiability],
            ].map(([label, amount]) => (
              <div key={label as string} className="flex justify-between gap-3 py-1.5 text-[12.5px]">
                <span className="text-slate-600">{label}</span>
                <span className="tabular-nums">{formatMoney(amount as number)}</span>
              </div>
            ))}
            <div className="flex justify-between border-t border-slate-200 py-1.5 text-[12.5px] font-semibold">
              <span>Total</span>
              <span className="tabular-nums">{formatMoney(pos.liabilities)}</span>
            </div>
            <div className="mt-3 rounded-md border border-brand-200 bg-brand-50/60 px-3 py-2.5">
              <p className="text-[12px] font-medium text-slate-500">Valeur nette du dépôt</p>
              <p className={cx('figure mt-1 text-[22px] leading-none', pos.netWorth < 0 && 'text-red-600')}>
                {formatMoney(pos.netWorth)}
              </p>
            </div>
          </div>
        </div>
        <p className="px-4 pb-4 text-[12px] leading-snug text-slate-400 sm:px-5">
          Le stock ne compte que les bouteilles pleines, valorisées au dernier prix d’achat. Les consignes
          encaissées ne sont pas un revenu : elles figurent comme une dette envers les clients.
        </p>
      </Card>
    </div>
  );
}
