const numberFmt = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

export function formatNumber(value: number): string {
  // Espace insécable standard (U+00A0) plutôt qu'espace fine insécable : rendu
  // plus net dans les polices à empattements et copier-coller plus fiable.
  return numberFmt.format(Math.round(value)).replace(/\u202f/g, '\u00a0');
}

/** « 12 500 FCFA » */
export function formatMoney(value: number): string {
  return `${numberFmt.format(Math.round(value))} FCFA`;
}

/** Version courte : « 12,5 k » / « 1,2 M » */
export function formatMoneyShort(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace('.', ',')} M`;
  if (abs >= 10_000) return `${Math.round(value / 1000)} k`;
  return numberFmt.format(Math.round(value));
}

const dateFmt = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});
const dayFmt = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const longFmt = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

export function formatDate(value: string | Date): string {
  return dateFmt.format(typeof value === 'string' ? new Date(value) : value);
}

export function formatDayShort(value: string | Date): string {
  return dayFmt.format(typeof value === 'string' ? new Date(value) : value);
}

export function formatTime(value: string | Date): string {
  return timeFmt.format(typeof value === 'string' ? new Date(value) : value);
}

export function formatDateTime(value: string | Date): string {
  return `${formatDate(value)} · ${formatTime(value)}`;
}

export function formatLongDate(value: string | Date = new Date()): string {
  const text = longFmt.format(typeof value === 'string' ? new Date(value) : value);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Lit un montant saisi librement : « 12 500 » → 12500 */
export function parseAmount(value: string): number {
  const cleaned = value.replace(/[^\d-]/g, '');
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function percent(part: number, whole: number): string {
  if (whole <= 0) return '—';
  return `${Math.round((part / whole) * 100)}\u00A0%`;
}

/** « 1 vente », « 2 ventes » : mot au singulier ou au pluriel, en minuscules. */
export function plural(count: number, singular: string, many: string): string {
  return (Math.abs(count) > 1 ? many : singular).toLowerCase();
}
