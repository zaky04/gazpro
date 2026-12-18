import { useLiveQuery } from 'dexie-react-hooks';
import { ShieldCheck } from 'lucide-react';
import { db } from '../db/db';
import type { AuditEntry } from '../db/types';
import { getPeriodRange, isInRange, type PeriodKey } from '../lib/dates';
import { formatDateTime, formatMoney } from '../lib/format';
import { Card, CardHeader } from './ui';

export interface SummaryLine {
  label: string;
  count: number;
  amount: number;
}

/** « Le point » sur la période choisie : une ligne par type d'opération. */
export function PointCard({ title, lines, range }: { title: string; lines: SummaryLine[]; range: string }) {
  const active = lines.filter((line) => line.count > 0);
  return (
    <Card>
      <CardHeader title={title} subtitle={range} />
      <div className="px-4 pb-4 sm:px-5">
        {active.length === 0 ? (
          <p className="text-[12px] text-slate-400">Aucune opération sur cette période.</p>
        ) : (
          <div className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
            {active.map((line) => (
              <div key={line.label} className="flex items-baseline justify-between gap-3 text-[12.5px]">
                <span className="text-slate-600">
                  {line.label} <span className="text-slate-400">× {line.count}</span>
                </span>
                <span className="font-semibold tabular-nums text-slate-800">{formatMoney(line.amount)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}

/** Actions tracées (annulations, réouvertures, clôtures de période, imports) de la période. */
export function AuditActions({ period }: { period: PeriodKey }) {
  const entries = useLiveQuery(
    async () => {
      const range = getPeriodRange(period);
      return (await db.auditLog.toArray())
        .filter((entry) => isInRange(entry.at, range))
        .sort((a, b) => b.at.localeCompare(a.at));
    },
    [period],
    [] as AuditEntry[],
  );
  return (
    <Card>
      <CardHeader
        title="Actions tracées"
        subtitle="Annulations, réouvertures, clôtures de période : qui, quand, pourquoi"
        action={<ShieldCheck className="size-4 text-slate-300" />}
      />
      <div className="px-4 pb-3 sm:px-5">
        {entries.length === 0 ? (
          <p className="pb-1 text-[12px] text-slate-400">Aucune action tracée sur cette période.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {entries.map((entry) => (
              <li key={entry.id} className="py-2">
                <p className="text-[12.5px] text-slate-700">{entry.summary}</p>
                <p className="text-[10.5px] text-slate-400">
                  {formatDateTime(entry.at)} · {entry.userName ?? 'système'}
                  {entry.reason ? ` · motif : ${entry.reason}` : ''}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
