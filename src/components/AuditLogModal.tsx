import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { AuditEntry } from '../db/types';
import { Badge, EmptyState, Modal } from './ui';
import { formatDateTime } from '../lib/format';
import { getPeriodRange, isInRange, type PeriodKey } from '../lib/dates';
import { PeriodPicker } from './PeriodPicker';
import { ShieldCheck } from 'lucide-react';

const ACTION_LABELS: Record<AuditEntry['action'], string> = {
  void: 'Annulation',
  reopen_day: 'Journée rouverte',
  close_period: 'Période clôturée',
  reopen_period: 'Période rouverte',
  import: 'Import',
  reset: 'Remise à zéro',
  brand_swap_close: 'Échange de marque clôturé',
  anonymous_refund: 'Consigne remboursée sans client',
  commission_freeze: 'Commissions du mois figées',
  commission_unfreeze: 'Commissions du mois débloquées',
  price_change: 'Prix',
  access_change: 'Comptes et droits',
  pin_change: 'Code PIN',
  export: 'Export',
};

/** Lecture seule du journal d'audit : qui a annulé quoi, quand et pourquoi. */
export function AuditLogModal({ onClose, initialPeriod = 'all' }: { onClose: () => void; initialPeriod?: PeriodKey }) {
  const [period, setPeriod] = useState<PeriodKey>(initialPeriod);
  const entries = useLiveQuery(
    async () => {
      const range = getPeriodRange(period);
      return (await db.auditLog.toArray())
        .filter((entry) => period === 'all' || isInRange(entry.at, range))
        .sort((a, b) => b.at.localeCompare(a.at));
    },
    [period],
    [] as AuditEntry[],
  );
  return (
    <Modal
      open
      onClose={onClose}
      title="Journal d’audit"
      subtitle="Annulations, réouvertures, prix, droits, codes PIN, imports et exports. Ce journal ne peut pas être modifié."
      width="lg"
    >
      <div className="mb-3">
        <PeriodPicker value={period} onChange={setPeriod} />
      </div>
      {entries.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="size-5" />}
          title="Aucune entrée"
          description="Aucune action tracée sur cette période."
        />
      ) : (
        <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
          {entries.map((entry) => (
            <li key={entry.id} className="px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={entry.action === 'void' ? 'amber' : 'slate'}>
                  {ACTION_LABELS[entry.action]}
                </Badge>
                <span className="text-[12px] font-medium text-slate-800">{entry.summary}</span>
              </div>
              <p className="mt-1 text-[12px] text-slate-500">
                {formatDateTime(entry.at)} · {entry.userName ?? 'système'}
                {entry.reason ? ` · motif : ${entry.reason}` : ''}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
