import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { History } from 'lucide-react';
import { loadHistory, type HistoryEntity, type HistoryItem } from '../db/history';
import { useAuth } from '../lib/auth-context';
import { formatDateTime } from '../lib/format';
import { Badge, EmptyState, Modal } from './ui';

const TONE: Record<HistoryItem['tone'], { label: string; tone: 'brand' | 'amber' | 'rose' | 'slate' }> = {
  create: { label: 'Saisie', tone: 'brand' },
  check: { label: 'Pointage', tone: 'amber' },
  void: { label: 'Annulation', tone: 'rose' },
  info: { label: 'Suivi', tone: 'slate' },
};

function HistoryModal({
  entity,
  id,
  title,
  onClose,
}: {
  entity: HistoryEntity;
  id: number;
  title: string;
  onClose: () => void;
}) {
  const items = useLiveQuery(() => loadHistory(entity, id), [entity, id], [] as HistoryItem[]);
  return (
    <Modal
      open
      onClose={onClose}
      title={`Historique — ${title}`}
      subtitle="Qui a fait quoi, et quand. Visible par le propriétaire et l’administrateur."
    >
      {items.length === 0 ? (
        <EmptyState icon={<History className="size-5" />} title="Aucun historique" />
      ) : (
        <ol className="space-y-2">
          {items.map((item, index) => (
            <li key={`${item.at}-${index}`} className="rounded-[4px] border border-slate-100 px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={TONE[item.tone].tone}>{TONE[item.tone].label}</Badge>
                <span className="text-[12.5px] font-medium text-slate-900">{item.title}</span>
              </div>
              {item.detail ? <p className="mt-1 text-[11.5px] text-slate-600">{item.detail}</p> : null}
              <p className="mt-1 text-[10.5px] text-slate-500">
                {formatDateTime(item.at)} · {item.who ?? 'auteur non renseigné'}
              </p>
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}

/**
 * Bouton « Historique » à poser sur la ligne d'une opération. N'apparaît que pour les rôles
 * qui peuvent consulter le journal d'audit (propriétaire et administrateur).
 */
export function HistoryButton({
  entity,
  id,
  title,
  size = 'sm',
}: {
  entity: HistoryEntity;
  id: number;
  title: string;
  size?: 'sm' | 'md';
}) {
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  if (!can('audit.view')) return null;
  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
        className={
          (size === 'sm' ? 'size-7' : 'size-8') +
          ' grid shrink-0 place-items-center rounded-md text-slate-300 transition hover:bg-slate-100 hover:text-brand-700'
        }
        aria-label={`Historique : ${title}`}
        title="Historique"
      >
        <History className="size-3.5" />
      </button>
      {open ? <HistoryModal entity={entity} id={id} title={title} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
