export type PresetPeriod = 'today' | '7d' | '30d' | 'month' | 'all';
/** Période libre : `range:AAAA-MM-JJ:AAAA-MM-JJ` (un seul jour si les deux dates sont égales). */
export type PeriodKey = PresetPeriod | `range:${string}`;

export function rangeKey(from: string, to: string): PeriodKey {
  return to < from ? `range:${to}:${from}` : `range:${from}:${to}`;
}

export function parseRangeKey(key: PeriodKey): { from: string; to: string } | null {
  if (!key.startsWith('range:')) return null;
  const [, from, to] = key.split(':');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(to ?? '')) return null;
  return { from, to };
}

export const PERIODS: { key: PresetPeriod; label: string }[] = [
  { key: 'today', label: "Aujourd'hui" },
  { key: '7d', label: '7 jours' },
  { key: '30d', label: '30 jours' },
  { key: 'month', label: 'Ce mois' },
  { key: 'all', label: 'Tout' },
];

export interface DateRange {
  start: Date;
  end: Date;
  label: string;
}

export function startOfDay(date: Date = new Date()): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfDay(date: Date = new Date()): Date {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function dayKey(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function getPeriodRange(key: PeriodKey): DateRange {
  const now = new Date();
  const end = endOfDay(now);
  const custom = parseRangeKey(key);
  if (custom) {
    const start = startOfDay(new Date(`${custom.from}T12:00:00`));
    const stop = endOfDay(new Date(`${custom.to}T12:00:00`));
    const fmt = (d: Date) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
    return {
      start,
      end: stop,
      label: custom.from === custom.to ? fmt(start) : `Du ${fmt(start)} au ${fmt(stop)}`,
    };
  }
  switch (key) {
    case 'today':
      return { start: startOfDay(now), end, label: "Aujourd'hui" };
    case '7d':
      return { start: startOfDay(addDays(now, -6)), end, label: '7 derniers jours' };
    case '30d':
      return { start: startOfDay(addDays(now, -29)), end, label: '30 derniers jours' };
    case 'month':
      return {
        start: new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0),
        end,
        label: 'Ce mois-ci',
      };
    case 'all':
    default:
      return { start: new Date(2000, 0, 1), end, label: "Tout l'historique" };
  }
}

export function isInRange(iso: string, range: DateRange): boolean {
  const time = new Date(iso).getTime();
  return time >= range.start.getTime() && time <= range.end.getTime();
}
