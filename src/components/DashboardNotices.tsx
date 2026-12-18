import { AlertTriangle, MessageCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth-context';
import { formatMoney } from '../lib/format';
import { useReport, useSettings } from '../lib/hooks';
import { toWhatsAppNumber } from '../lib/reminders';
import { Button } from './ui';

/** Jours écoulés depuis la dernière sauvegarde (null = jamais). */
export function daysSinceBackup(lastBackupAt: string, now = Date.now()): number | null {
  const time = Date.parse(lastBackupAt);
  if (!Number.isFinite(time)) return null;
  return Math.max(0, Math.floor((now - time) / 86_400_000));
}

/** Rappel de sauvegarde, selon le délai choisi dans les paramètres (0 = désactivé). */
export function BackupReminder() {
  const settings = useSettings();
  const { can } = useAuth();
  if (settings.backupReminderDays <= 0 || !can('backup.export')) return null;
  const days = daysSinceBackup(settings.lastBackupAt);
  if (days !== null && days < settings.backupReminderDays) return null;
  return (
    <div
      role="status"
      className="mb-4 flex flex-wrap items-center gap-3 rounded-md border-l-2 border-clay-500 bg-clay-50 px-3.5 py-2.5 text-[12px] text-clay-900"
    >
      <AlertTriangle className="size-4 shrink-0 text-clay-600" />
      <p className="min-w-0 flex-1">
        {days === null
          ? 'Aucune sauvegarde n’a encore été exportée.'
          : `Dernière sauvegarde il y a ${days} jour(s).`}{' '}
        Les données restent sur cet appareil : exportez un fichier de sauvegarde.
      </p>
      <Link to="/parametres">
        <Button size="sm" variant="outline">
          Sauvegarder
        </Button>
      </Link>
    </div>
  );
}

/** Envoie le résumé de la journée au propriétaire par WhatsApp (option activable). */
export function DailySummaryButton() {
  const settings = useSettings();
  const today = useReport('today');
  if (!settings.dailySummaryEnabled) return null;
  function send() {
    if (!today) return;
    const lines = [
      `${settings.storeName} — résumé du jour`,
      `${settings.labels.sales} : ${formatMoney(today.revenue)} (${today.salesCount})`,
      `Marge : ${formatMoney(today.margin)}`,
      `${settings.labels.expenses} : ${formatMoney(today.expenses)}`,
      ...today.methods.map((row) => `${row.label} : ${formatMoney(row.balance)}`),
      `${settings.labels.credit} à recouvrer : ${formatMoney(today.receivables)}`,
    ];
    const number = toWhatsAppNumber(settings.phone, settings.phonePrefix);
    window.open(
      `https://wa.me/${number}?text=${encodeURIComponent(lines.join('\n'))}`,
      '_blank',
      'noopener',
    );
  }
  return (
    <Button variant="outline" size="sm" onClick={send} disabled={!today || !settings.phone}>
      <MessageCircle className="size-4" /> Résumé WhatsApp
    </Button>
  );
}
