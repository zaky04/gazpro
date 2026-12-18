import {
  assertDayOpen,
  assertRoleCan,
  assertWalletCovers,
  CASH_METHOD_CODE,
  db,
  resolvePaymentMethod,
} from './db';
import type { Obligation, ObligationKind, ObligationNature, ObligationPayment, UserRole } from './types';

/**
 * Dettes et créances hors clients et fournisseurs (salaire dû, loyer ou facture à payer, avance au
 * personnel, prêt…). Tant qu'elles ne sont pas réglées, elles n'agissent sur aucun portefeuille :
 * seul un règlement fait entrer ou sortir l'argent d'un portefeuille choisi.
 *
 * - Dette « charge » : la dépense est reconnue tout de suite (elle réduit le résultat) mais aucun
 *   argent ne sort avant le remboursement.
 * - Dette « emprunt » : l'argent reçu entre dans un portefeuille à la création.
 * - Créance « avance » : l'argent sort d'un portefeuille à la création.
 */

export interface ObligationRow extends Obligation {
  paid: number;
  remaining: number;
  payments: ObligationPayment[];
}

export async function loadObligations(): Promise<ObligationRow[]> {
  const [obligations, payments] = await Promise.all([db.obligations.toArray(), db.obligationPayments.toArray()]);
  const byObligation = new Map<number, ObligationPayment[]>();
  for (const payment of payments) {
    const list = byObligation.get(payment.obligationId) ?? [];
    list.push(payment);
    byObligation.set(payment.obligationId, list);
  }
  return obligations
    .filter((obligation) => !obligation.voidedAt)
    .map((obligation) => {
      const rows = (byObligation.get(obligation.id!) ?? []).sort((a, b) => b.date.localeCompare(a.date));
      const paid = rows.filter((row) => !row.voidedAt).reduce((sum, row) => sum + row.amount, 0);
      return { ...obligation, paid, remaining: Math.max(0, obligation.amount - paid), payments: rows };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

export async function createObligation(input: {
  kind: ObligationKind;
  nature: ObligationNature;
  partyName: string;
  motive: string;
  amount: number;
  date?: string;
  dueDate?: string;
  /** Dette « charge » : catégorie de la dépense reconnue */
  category?: string;
  /** Emprunt ou avance : portefeuille concerné à la création */
  method?: string;
  reference?: string;
  createdBy?: string;
  role?: UserRole;
}): Promise<number> {
  assertRoleCan(input.role, 'cash.manage');
  const amount = Math.round(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Le montant doit être supérieur à zéro.');
  const partyName = input.partyName.trim();
  const motive = input.motive.trim();
  if (!partyName) throw new Error('Indiquez la personne ou l’organisme concerné.');
  if (motive.length < 3) throw new Error('Indiquez le motif (au moins 3 caractères).');
  if (input.kind === 'receivable' && input.nature === 'charge') throw new Error('Nature incompatible avec une créance.');
  if (input.kind === 'debt' && input.nature === 'advance') throw new Error('Nature incompatible avec une dette.');
  const category = input.category?.trim();
  if (input.nature === 'charge' && !category) throw new Error('Indiquez la catégorie de la dépense.');
  const date = input.date ?? new Date().toISOString();
  await assertDayOpen(date);
  const createdAt = new Date().toISOString();
  const moves = input.nature === 'loan' || input.nature === 'advance';
  const wallet = moves ? await resolvePaymentMethod(input.method, input.reference) : undefined;
  const asMethod = wallet && wallet.code !== CASH_METHOD_CODE ? wallet.code : undefined;

  return db.transaction('rw', [db.obligations, db.expenses, db.cashMovements, db.settings], async () => {
    const id = (await db.obligations.add({
      kind: input.kind,
      nature: input.nature,
      partyName,
      motive,
      amount,
      date,
      dueDate: input.dueDate || undefined,
      category: input.nature === 'charge' ? category : undefined,
      createdBy: input.createdBy,
      createdAt,
    }))!;
    if (input.nature === 'charge') {
      const expenseId = (await db.expenses.add({
        date,
        category: category!,
        amount,
        note: `À payer — ${partyName} · ${motive}`,
        obligationId: id,
        createdBy: input.createdBy,
        createdAt,
      }))!;
      await db.obligations.update(id, { expenseId });
    }
    if (wallet) {
      if (input.kind === 'receivable') await assertWalletCovers(wallet.code, amount);
      await db.cashMovements.add({
        date,
        type: input.kind === 'receivable' ? 'cash_out' : 'cash_in',
        amount: input.kind === 'receivable' ? -amount : amount,
        label:
          input.kind === 'receivable'
            ? `Avance — ${partyName} · ${motive}`
            : `Emprunt — ${partyName} · ${motive}`,
        ref: `obligation:${id}`,
        method: asMethod,
        reference: wallet.reference,
        createdBy: input.createdBy,
        createdAt,
      });
    }
    return id;
  });
}

export async function payObligation(input: {
  obligationId: number;
  amount: number;
  method?: string;
  reference?: string;
  note?: string;
  date?: string;
  createdBy?: string;
  role?: UserRole;
}): Promise<number> {
  assertRoleCan(input.role, 'cash.manage');
  const amount = Math.round(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Le montant doit être supérieur à zéro.');
  const date = input.date ?? new Date().toISOString();
  await assertDayOpen(date);
  const createdAt = new Date().toISOString();
  const wallet = await resolvePaymentMethod(input.method, input.reference);
  const asMethod = wallet.code !== CASH_METHOD_CODE ? wallet.code : undefined;

  return db.transaction('rw', [db.obligations, db.obligationPayments, db.cashMovements, db.settings], async () => {
    const obligation = await db.obligations.get(input.obligationId);
    if (!obligation || obligation.voidedAt) throw new Error('Dette ou créance introuvable.');
    const paid = (await db.obligationPayments.where('obligationId').equals(obligation.id!).toArray())
      .filter((row) => !row.voidedAt)
      .reduce((sum, row) => sum + row.amount, 0);
    const remaining = obligation.amount - paid;
    if (amount > remaining + 0.5) {
      throw new Error(`Le montant dépasse le reste à ${obligation.kind === 'debt' ? 'rembourser' : 'encaisser'} (${Math.round(remaining)} FCFA).`);
    }
    if (obligation.kind === 'debt') await assertWalletCovers(wallet.code, amount);
    const id = (await db.obligationPayments.add({
      obligationId: obligation.id!,
      date,
      amount,
      method: asMethod,
      reference: wallet.reference,
      note: input.note?.trim() || undefined,
      createdBy: input.createdBy,
      createdAt,
    }))!;
    await db.cashMovements.add({
      date,
      type: obligation.kind === 'debt' ? 'cash_out' : 'cash_in',
      amount: obligation.kind === 'debt' ? -amount : amount,
      label:
        obligation.kind === 'debt'
          ? `Remboursement — ${obligation.partyName} · ${obligation.motive}`
          : `Encaissement — ${obligation.partyName} · ${obligation.motive}`,
      ref: `obligationpay:${id}`,
      method: asMethod,
      reference: wallet.reference,
      createdBy: input.createdBy,
      createdAt,
    });
    return id;
  });
}
