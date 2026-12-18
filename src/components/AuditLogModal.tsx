import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { AuditEntry } from '../db/types';
import { Badge, EmptyState, Modal } from './ui';
import { formatDateTime } from '../lib/format';
import { ShieldCheck } from 'lucide-react';

const ACTION_LABELS: Record<AuditEntry['action'], string> = {
  void: 'Annulation',
  reopen_day: 'Journée rouverte',
  close_period: 'Période clôturée',
  reopen_period: 'Période rouverte',
  import: 'Import',
  reset: 'Remise à zéro',
  brand_swap_close: 'Échange de marque clôturé',
};

/** Lecture seule du journal d'audit : qui a annulé quoi, quand et pourquoi. */
export function AuditLogModal({ onClose }: { onClose: () => void }) {
  const entries = useLiveQuery(
    async () => (await db.auditLog.toArray()).sort((a, b) => b.at.localeCompare(a.at)),
    [],
    [] as AuditEntry[],
  );
  return (
    <Modal
      open
      onClose={onClose}
      title="Journal d’audit"
      subtitle="Annulations, réouvertures de journée, imports et remises à zéro. Ce journal ne peut pas être modifié."
      width="lg"
    >
      {entries.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="size-5" />}
          title="Aucune entrée"
          description="Les annulations apparaîtront ici avec leur motif."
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
              <p className="mt-1 text-[10.5px] text-slate-500">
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
