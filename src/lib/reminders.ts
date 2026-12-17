import type { DepositAlertRow, RecoveryRow, ReminderChannel, StoreSettings } from '../db/types';
import { formatMoney } from './format';
import { DEFAULT_PHONE_PREFIX } from './constants';

export const REMINDER_CHANNELS: { value: ReminderChannel; label: string }[] = [
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'sms', label: 'SMS' },
  { value: 'call', label: 'Appel' },
  { value: 'visit', label: 'Visite au dépôt' },
];

export const REMINDER_CHANNEL_LABELS: Record<ReminderChannel, string> = {
  whatsapp: 'WhatsApp',
  sms: 'SMS',
  call: 'Appel',
  visit: 'Visite',
};

const DEFAULT_COUNTRY_CODE = DEFAULT_PHONE_PREFIX;

function digitsOnly(phone: string | undefined): string {
  return (phone ?? '').replace(/[^\d]/g, '');
}

function countryCode(prefix: string | undefined): string {
  const digits = digitsOnly(prefix);
  return digits || DEFAULT_COUNTRY_CODE;
}

/** Numéro au format international attendu par WhatsApp (ex. 2250707452080). */
export function toWhatsAppNumber(phone: string | undefined, prefix?: string): string {
  let digits = digitsOnly(phone);
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  // Numéro local (≤ 10 chiffres) : on ajoute l'indicatif sans toucher au 0 initial,
  // qui fait partie des numéros ivoiriens à 10 chiffres depuis 2021 (B10).
  if (digits.length <= 10) digits = countryCode(prefix) + digits;
  return digits;
}

export function whatsappUrl(
  phone: string | undefined,
  message: string,
  prefix?: string,
): string | undefined {
  const number = toWhatsAppNumber(phone, prefix);
  if (!number) return undefined;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

export function smsUrl(phone: string | undefined, message: string): string | undefined {
  const number = digitsOnly(phone);
  if (!number) return undefined;
  return `sms:${number}?body=${encodeURIComponent(message)}`;
}

export function telUrl(phone: string | undefined): string | undefined {
  const number = digitsOnly(phone);
  return number ? `tel:${number}` : undefined;
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

function signature(store: StoreSettings): string[] {
  const lines: string[] = [];
  if (store.phone) lines.push(`Pour toute question : ${store.phone}.`);
  lines.push(`— ${store.storeName}`);
  return lines;
}

/** Message de relance d'une créance client. */
export function buildCreditMessage(row: RecoveryRow, store: StoreSettings): string {
  const lines = [
    `Bonjour ${firstName(row.name)},`,
    `Votre solde chez ${store.storeName} est de ${formatMoney(Math.max(0, row.balance))}.`,
  ];
  if (row.overdueDays > 0) {
    lines.push(
      `Ce montant est en retard de ${row.overdueDays} jour${row.overdueDays > 1 ? 's' : ''}.`,
    );
  } else if (row.dueInDays > 0) {
    lines.push(
      `L’échéance est prévue dans ${row.dueInDays} jour${row.dueInDays > 1 ? 's' : ''}.`,
    );
  }
  lines.push('Merci de bien vouloir régulariser votre compte dès que possible.');
  lines.push(...signature(store));
  return lines.join('\n');
}

/** Message invitant un client à rapporter ses bouteilles consignées. */
export function buildDepositMessage(row: DepositAlertRow, store: StoreSettings): string {
  const lines = [
    `Bonjour ${firstName(row.name)},`,
    `Vous détenez ${row.bottles} ${
      row.bottles > 1 ? store.labels.emptyBottles.toLowerCase() : store.labels.emptyBottle.toLowerCase()
    } consignée${row.bottles > 1 ? 's' : ''} chez ${store.storeName}, la plus ancienne depuis ${row.days} jours.`,
  ];
  if (row.depositValue > 0) {
    lines.push(`Valeur de consigne concernée : ${formatMoney(row.depositValue)}.`);
  }
  lines.push(`Merci de les rapporter au ${store.labels.warehouse.toLowerCase()} pour libérer votre ${store.labels.deposit.toLowerCase()}.`);
  lines.push(...signature(store));
  return lines.join('\n');
}
