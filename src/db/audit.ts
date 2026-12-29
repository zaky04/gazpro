/**
 * Trace des opérations sensibles hors annulations : prix, droits, codes PIN, exports.
 * Le journal est en ajout seul. Il ne contient jamais de code PIN ni de prix d'achat
 * (la comptabilité est visible sans le droit de voir les marges).
 */
import { db } from './db';
import { getActorUserId, getActorUserName } from '../lib/actor';
import type { AuditAction } from './types';

export async function recordAudit(entry: {
  action: AuditAction;
  entity: string;
  entityId?: number;
  summary: string;
  /** Auteur, quand aucune session n'est ouverte (récupération d'un code). */
  userId?: number;
  userName?: string;
}): Promise<void> {
  await db.auditLog.add({
    at: new Date().toISOString(),
    ...entry,
    userId: entry.userId ?? getActorUserId(),
    userName: entry.userName ?? getActorUserName(),
  });
}
