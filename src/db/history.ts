import { db } from './db';
import type { AuditEntry } from './types';

/**
 * Historique d'une opération comptable ou de vente : sa création (relue sur le document
 * lui-même, donc disponible aussi pour les anciennes données) puis chaque entrée du journal
 * d'audit qui la concerne (annulation, réouverture de journée…).
 */

export type HistoryEntity =
  | 'sale'
  | 'purchase'
  | 'expense'
  | 'emptyReturn'
  | 'creditPayment'
  | 'supplierPayment'
  | 'commissionPayment'
  | 'cashEntry'
  | 'dayClosure';

export interface HistoryItem {
  at: string;
  who?: string;
  title: string;
  detail?: string;
  tone: 'create' | 'check' | 'void' | 'info';
}

const money = (value: number) => `${Math.round(value).toLocaleString('fr-FR')} FCFA`;

async function creationItem(entity: HistoryEntity, id: number): Promise<HistoryItem | null> {
  switch (entity) {
    case 'sale': {
      const row = await db.sales.get(id);
      return row
        ? {
            at: row.createdAt ?? row.date,
            who: row.createdBy,
            title: `Vente ${row.number ?? `#${id}`} enregistrée`,
            detail: `${money(row.total)}${row.paymentMode === 'credit' ? ' · à crédit' : ''}`,
            tone: 'create',
          }
        : null;
    }
    case 'purchase': {
      const row = await db.purchases.get(id);
      return row
        ? {
            at: row.createdAt ?? row.date,
            who: row.createdBy,
            title: `Approvisionnement ${row.number ?? `#${id}`} enregistré`,
            detail: `${money(row.total)}${row.paymentMode === 'credit' ? ' · à crédit' : ''}`,
            tone: 'create',
          }
        : null;
    }
    case 'expense': {
      const row = await db.expenses.get(id);
      return row
        ? {
            at: row.createdAt ?? row.date,
            who: row.createdBy,
            title: `Dépense « ${row.category} » enregistrée`,
            detail: money(row.amount),
            tone: 'create',
          }
        : null;
    }
    case 'emptyReturn': {
      const row = await db.emptyReturns.get(id);
      return row
        ? {
            at: row.createdAt ?? row.date,
            who: row.createdBy,
            title: `Reprise de ${row.qty} vide(s) enregistrée`,
            detail: `Remboursement ${money(row.depositRefund)}`,
            tone: 'create',
          }
        : null;
    }
    case 'creditPayment': {
      const row = await db.creditMovements.get(id);
      return row
        ? {
            at: row.createdAt ?? row.date,
            who: row.createdBy,
            title: 'Règlement de crédit enregistré',
            detail: money(Math.abs(row.amount)),
            tone: 'create',
          }
        : null;
    }
    case 'supplierPayment': {
      const row = await db.supplierPayments.get(id);
      return row
        ? {
            at: row.createdAt ?? row.date,
            who: row.createdBy,
            title: 'Règlement fournisseur enregistré',
            detail: money(row.amount),
            tone: 'create',
          }
        : null;
    }
    case 'commissionPayment': {
      const row = await db.commissionPayments.get(id);
      return row
        ? {
            at: row.createdAt ?? row.date,
            who: row.createdBy,
            title: `Commission versée à ${row.userName}`,
            detail: `${money(row.amount)} · mois ${row.period}`,
            tone: 'create',
          }
        : null;
    }
    case 'cashEntry': {
      const row = await db.cashMovements.get(id);
      if (!row) return null;
      let detail = money(Math.abs(row.amount));
      let title = `Mouvement de caisse « ${row.label} » enregistré`;
      let tone: HistoryItem['tone'] = 'create';
      const settlementId = row.ref?.startsWith('delivery-settlement:')
        ? Number.parseInt(row.ref.slice('delivery-settlement:'.length), 10)
        : NaN;
      if (Number.isFinite(settlementId)) {
        const settlement = await db.deliverySettlements.get(settlementId);
        if (settlement) {
          title = `Remise de caisse livreur — ${settlement.driverName}`;
          detail = `Attendu ${money(settlement.expected)} · compté ${money(settlement.counted)} · écart ${money(settlement.difference)}`;
          tone = 'check';
        }
      }
      return { at: row.createdAt ?? row.date, who: row.createdBy, title, detail, tone };
    }
    case 'dayClosure': {
      const row = await db.dayClosures.get(id);
      return row
        ? {
            at: row.closedAt,
            who: row.closedBy,
            title: `Journée du ${row.day} clôturée (pointage de caisse)`,
            detail: `Attendu ${money(row.expectedCash)} · compté ${money(row.countedCash)} · écart ${money(row.difference)}${row.note ? ` · ${row.note}` : ''}`,
            tone: 'check',
          }
        : null;
    }
  }
}

export async function loadHistory(entity: HistoryEntity, id: number): Promise<HistoryItem[]> {
  const items: HistoryItem[] = [];
  const created = await creationItem(entity, id);
  if (created) items.push(created);

  let audit: AuditEntry[];
  if (entity === 'dayClosure') {
    // Une journée rouverte puis reclôturée change d'identifiant : on relie par le jour.
    const closure = await db.dayClosures.get(id);
    audit = await db.auditLog
      .filter((e) => e.entity === 'dayClosure' && (e.entityId === id || (!!closure && e.ref === closure.day)))
      .toArray();
  } else {
    audit = await db.auditLog.filter((e) => e.entity === entity && e.entityId === id).toArray();
  }
  for (const entry of audit) {
    items.push({
      at: entry.at,
      who: entry.userName,
      title: entry.action === 'void' ? 'Annulée' : entry.action === 'reopen_day' ? 'Journée rouverte' : entry.summary,
      detail: [entry.summary, entry.reason ? `Motif : ${entry.reason}` : ''].filter(Boolean).join(' · '),
      tone: entry.action === 'void' ? 'void' : 'info',
    });
  }
  return items.sort((a, b) => a.at.localeCompare(b.at));
}
