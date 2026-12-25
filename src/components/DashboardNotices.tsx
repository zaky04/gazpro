import { useState } from 'react';
import { AlertTriangle, HardDrive, MessageCircle, Send, ShieldAlert } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { useAuth } from '../lib/auth-context';
import { backupStatus, daysSince } from '../lib/backup-status';
import { formatMoney } from '../lib/format';
import { useReport, useSettings } from '../lib/hooks';
import { toWhatsAppNumber } from '../lib/reminders';
import { adviseStorage, formatBytes, useStorageHealth } from '../lib/storage';
import { Button } from './ui';
import { confirmDialog } from './Dialog';
import { useToast } from './Toast';
import { canShareBackup, shareBackup } from '../lib/backup';

/** Jours écoulés depuis la dernière sauvegarde (null = jamais). */
export function daysSinceBackup(lastBackupAt: string, now = Date.now()): number | null {
  return daysSince(lastBackupAt, now);
}

/** Opérations enregistrées depuis la dernière sauvegarde (ventes, achats, dépenses, crédits). */
function useChangesSince(lastBackupAt: string): number {
  return useLiveQuery(
    async () => {
      const counts = await Promise.all([
        db.sales.where('date').above(lastBackupAt).count(),
        db.purchases.where('date').above(lastBackupAt).count(),
        db.expenses.where('date').above(lastBackupAt).count(),
        db.creditMovements.where('date').above(lastBackupAt).count(),
      ]);
      return counts.reduce((sum, value) => sum + value, 0);
    },
    [lastBackupAt],
    0,
  );
}

/**
 * Rappel de sauvegarde, selon le délai choisi dans les paramètres (0 = désactivé).
 * H1 : il devient urgent (rouge, sur toutes les pages) quand du travail n'est couvert par aucune copie.
 * `onlyUrgent` : version discrète pour les pages autres que le tableau de bord.
 */
export function BackupReminder({ onlyUrgent = false }: { onlyUrgent?: boolean }) {
  const settings = useSettings();
  const { can } = useAuth();
  const changes = useChangesSince(settings.lastBackupAt);
  if (!can('backup.export')) return null;
  const status = backupStatus({
    reminderDays: settings.backupReminderDays,
    lastBackupAt: settings.lastBackupAt,
    changesSince: changes,
  });
  if (status.level === 'ok' || (onlyUrgent && status.level !== 'urgent')) return null;
  const urgent = status.level === 'urgent';
  const since =
    status.days === null
      ? 'Aucune sauvegarde n’a encore été exportée'
      : `Dernière sauvegarde il y a ${status.days} jour(s)`;
  return (
    <div
      role={urgent ? 'alert' : 'status'}
      className={
        urgent
          ? 'mb-3 flex flex-wrap items-center gap-3 rounded-md border border-red-200 border-l-[3px] border-l-red-600 bg-red-50 px-3.5 py-2 sm:mb-4 sm:py-3 text-[13px] text-slate-900'
          : 'mb-3 flex flex-wrap items-center gap-3 rounded-md border-l-2 border-clay-500 bg-clay-50 px-3.5 py-2 sm:mb-4 sm:py-2.5 text-[12.5px] text-clay-900'
      }
    >
      {urgent ? (
        <ShieldAlert className="size-4.5 shrink-0 text-red-700" />
      ) : (
        <AlertTriangle className="size-4 shrink-0 text-clay-600" />
      )}
      {onlyUrgent ? (
        // Une phrase seulement : ce rappel ne doit pas repousser les produits hors de l'écran.
        <p className="min-w-0 flex-1 font-semibold">
          {changes} opération(s) sans sauvegarde.
        </p>
      ) : (
        <p className="min-w-0 flex-1">
          <strong className="font-semibold">{since}.</strong>
          {/* Sur téléphone, le titre suffit : l'explication repousserait le contenu. */}
          <span className="hidden sm:inline">
            {' '}
            {urgent
              ? `${changes} opération(s) enregistrée(s) depuis ne sont dans aucune copie : si cet appareil est perdu, volé ou réinitialisé, elles disparaissent. Envoyez le fichier vers Drive, WhatsApp ou une clé USB.`
              : 'Les données restent sur cet appareil : exportez un fichier de sauvegarde.'}
          </span>
        </p>
      )}
      {canShareBackup() ? (
        <SendBackupButton />
      ) : (
        <Link to="/parametres?section=sauvegarde">
          <Button size="sm" variant={urgent ? 'primary' : 'outline'}>
            Sauvegarder
          </Button>
        </Link>
      )}
    </div>
  );
}

/**
 * Une copie qui quitte le téléphone sans serveur ni réglage : la feuille de partage (WhatsApp, Drive…).
 * N'apparaît que si le navigateur sait envoyer un fichier et pour les comptes autorisés.
 */
export function SendBackupButton({ large = false }: { large?: boolean }) {
  const { can } = useAuth();
  const { show } = useToast();
  const [sending, setSending] = useState(false);
  if (!can('backup.export') || !canShareBackup()) return null;

  async function send() {
    const ok = await confirmDialog({
      title: 'Envoyer une copie ?',
      message: 'Le fichier contient les noms et les téléphones de vos clients. Envoyez-le seulement au patron ou à vous-même.',
      confirmLabel: 'Oui, envoyer',
    });
    if (!ok) return;
    setSending(true);
    try {
      if (await shareBackup()) show('Copie envoyée.');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Envoi impossible.', 'error');
    } finally {
      setSending(false);
    }
  }

  return (
    <Button size={large ? 'lg' : 'sm'} className={large ? 'w-full' : undefined} disabled={sending} onClick={send}>
      <Send className={large ? 'size-5' : 'size-4'} /> Envoyer une copie
    </Button>
  );
}

/** Alerte sur la protection du stockage et le quota (le navigateur peut effacer des données non protégées). */
export function StorageNotice() {
  const { can } = useAuth();
  const health = useStorageHealth();
  const [expanded, setExpanded] = useState(false);
  if (!health || !can('backup.export')) return null;
  const advice = adviseStorage(health);
  if (advice.level === 'ok') return null;
  const severe = advice.level === 'critical' || advice.level === 'warning';
  return (
    <div
      role={advice.level === 'critical' ? 'alert' : 'status'}
      className={
        severe
          ? 'mb-4 flex items-start gap-3 rounded-md border border-red-200 border-l-[3px] border-l-red-600 bg-red-50 px-3.5 py-3 text-[12.5px] text-slate-900'
          : 'mb-4 flex items-start gap-3 rounded-md border border-slate-200 border-l-[3px] border-l-slate-400 bg-slate-50 px-3.5 py-3 text-[12.5px] text-slate-800'
      }
    >
      <HardDrive className={severe ? 'mt-0.5 size-4 shrink-0 text-red-700' : 'mt-0.5 size-4 shrink-0 text-slate-500'} />
      <div className="min-w-0 flex-1">
        {/* Simple information sur téléphone : deux lignes, le reste à la demande. */}
        <p className={!severe && !expanded ? 'max-sm:line-clamp-2' : undefined}>
          {advice.message}
        {health.usage !== null && health.quota !== null ? (
          <span className="mt-0.5 block text-[12px] text-slate-600">
            Espace utilisé : {formatBytes(health.usage)} sur {formatBytes(health.quota)}.
          </span>
        ) : null}
        </p>
        {!severe ? (
          <button
            type="button"
            onClick={() => setExpanded((open) => !open)}
            aria-expanded={expanded}
            className="font-semibold text-brand-800 underline sm:hidden"
          >
            {expanded ? 'Réduire' : 'Lire la suite'}
          </button>
        ) : null}
      </div>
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
