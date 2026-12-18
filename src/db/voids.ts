import Dexie from 'dexie';
import {
  assertDayOpen,
  buildHoldingsMap,
  db,
  DEFAULT_LABELS,
  getProductStock,
  readPaymentMethods,
  resolveActiveWarehouseId,
  walletTotals,
} from './db';
import type {
  AuditAction,
  CashMovement,
  CreditMovement,
  StoreLabels,
  UserRole,
} from './types';
import { canVoidDocument } from '../lib/permissions';

/**
 * Annulations tracées. Principe : on n'efface jamais une écriture financière. On ajoute les
 * écritures inverses (datées du jour de l'annulation, la journée d'origine reste figée),
 * on marque le document (`voidedAt/By/Reason`) et on écrit le journal d'audit, le tout dans
 * une seule transaction.
 */

export interface Actor {
  id?: number;
  name: string;
  /** Rôle de l'auteur : les droits d'annulation sont toujours contrôlés ici. */
  role: UserRole;
}

export interface VoidOptions {
  /** Motif obligatoire */
  reason: string;
  /** Obligatoire : sans auteur identifié, aucune annulation. */
  actor: Actor;
  labels?: StoreLabels;
}

const MIN_REASON = 3;

function requireActor(actor: Actor | undefined): UserRole {
  if (!actor?.name?.trim() || !actor.role) {
    throw new Error('Annulation impossible : utilisateur non identifié.');
  }
  return actor.role;
}

function prepare(options: VoidOptions, documentDate: string): { reason: string; by?: string } {
  const reason = options.reason?.trim() ?? '';
  if (reason.length < MIN_REASON) {
    throw new Error('Indiquez le motif de l’annulation (au moins 3 caractères).');
  }
  const role = requireActor(options.actor);
  if (!canVoidDocument(role, documentDate)) {
    throw new Error(
      role === 'manager'
        ? 'Un gérant ne peut annuler que les opérations du jour. Demandez au propriétaire.'
        : 'Vous n’avez pas le droit d’annuler cette opération.',
    );
  }
  return { reason, by: options.actor?.name };
}

async function audit(entry: {
  at: string;
  actor?: Actor;
  action: AuditAction;
  entity: string;
  entityId?: number;
  ref?: string;
  reason?: string;
  summary: string;
}): Promise<void> {
  await db.auditLog.add({
    at: entry.at,
    userId: entry.actor?.id,
    userName: entry.actor?.name,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId,
    ref: entry.ref,
    reason: entry.reason,
    summary: entry.summary,
  });
}

/** Contre-passe les mouvements de caisse d'une référence : écriture inverse + original marqué. */
async function reverseCash(ref: string, now: string, by: string | undefined, reason: string) {
  const rows = (await db.cashMovements.where('ref').equals(ref).toArray()).filter(
    (m: CashMovement) => !m.voidedAt && m.type !== 'void',
  );
  // M1 : annuler ne doit jamais rendre un portefeuille négatif (ex. annuler une vente comptant dont
  // l'argent a déjà été dépensé). Les contre-passations négatives sont totalisées par mode.
  const outflow = new Map<string, number>();
  for (const m of rows) outflow.set(m.method || 'cash', (outflow.get(m.method || 'cash') ?? 0) - m.amount);
  for (const [code, net] of outflow) {
    if (net >= 0) continue;
    if (-net <= ((await walletTotals()).get(code) ?? 0) + 0.5) continue;
    // Lecture des réglages hors transaction : leur table n'est pas dans la portée de l'annulation.
    const setting = await Dexie.ignoreTransaction(() => db.settings.get('paymentMethods'));
    const label = readPaymentMethods(setting?.value).find((x) => x.code === code)?.label ?? code;
    throw new Error(
      `Annulation impossible : « ${label} » ne contient plus assez d'argent pour rendre ${Math.round(-net).toLocaleString('fr-FR')} FCFA. ` +
        'Enregistrez d’abord un apport ou un transfert (Comptabilité → Trésorerie), puis annulez.',
    );
  }
  for (const m of rows) {
    await db.cashMovements.add({
      date: now,
      type: 'void',
      amount: -m.amount,
      label: `Annulation — ${m.label}`,
      ref: `void:${ref}`,
      method: m.method,
      reference: m.reference,
      createdBy: by,
      createdAt: now,
    });
    await db.cashMovements.update(m.id!, { voidedAt: now });
  }
}

async function reverseCredit(
  rows: CreditMovement[],
  now: string,
  by: string | undefined,
  reason: string,
) {
  for (const m of rows.filter((row) => !row.voidedAt && row.type !== 'void')) {
    await db.creditMovements.add({
      date: now,
      customerId: m.customerId,
      type: 'void',
      amount: -m.amount,
      label: `Annulation — ${m.label}`,
      ref: `void:${m.ref}`,
      saleId: m.saleId,
      createdBy: by,
      createdAt: now,
      voidReason: reason,
    });
    await db.creditMovements.update(m.id!, { voidedAt: now, voidedBy: by, voidReason: reason });
  }
}

const mark = (now: string, by: string | undefined, reason: string) => ({
  voidedAt: now,
  voidedBy: by,
  voidReason: reason,
});

/* ------------------------------- Ventes ------------------------------------ */

export async function voidSale(saleId: number, options: VoidOptions): Promise<void> {
  const labels = options.labels ?? DEFAULT_LABELS;
  const sale = await db.sales.get(saleId);
  if (!sale) return;
  if (sale.voidedAt) throw new Error('Cette opération est déjà annulée.');
  if (sale.deliveryId) {
    throw new Error(
      'Cette vente provient d’une livraison : elle se gère depuis la tournée, pas depuis le journal.',
    );
  }
  const { reason, by } = prepare(options, sale.date);
  const now = new Date().toISOString();
  await assertDayOpen(now);
  const fallbackWarehouseId = await resolveActiveWarehouseId();

  await db.transaction(
    'rw',
    [
      db.sales,
      db.saleItems,
      db.stockMovements,
      db.cashMovements,
      db.creditMovements,
      db.emptyReturns,
      db.products,
      db.customers,
      db.brandSwaps,
      db.auditLog,
    ],
    async () => {
      const fresh = await db.sales.get(saleId);
      if (!fresh || fresh.voidedAt) throw new Error('Cette opération est déjà annulée.');
      const items = await db.saleItems.where('saleId').equals(saleId).toArray();
      const originals = await db.stockMovements.where('ref').equals(`sale:${saleId}`).toArray();
      const warehouseByProduct = new Map(
        originals.filter((m) => m.type === 'sale').map((m) => [m.productId, m.warehouseId]),
      );
      const saleCredit = (await db.creditMovements.where('saleId').equals(saleId).toArray()).filter(
        (m) => !m.voidedAt && m.type !== 'void',
      );

      // Cohérence : ne jamais laisser un solde client négatif.
      if (sale.customerId && saleCredit.length > 0) {
        const all = await db.creditMovements.where('customerId').equals(sale.customerId).toArray();
        const balance = all.reduce((sum, m) => sum + m.amount, 0);
        const removed = saleCredit.reduce((sum, m) => sum + m.amount, 0);
        if (balance - removed < -0.5) {
          throw new Error(
            `Ce crédit a déjà été réglé en partie : annulez d’abord les ${labels.creditPayments.toLowerCase()} du client avant d’annuler cette ${labels.sale.toLowerCase()}.`,
          );
        }
      }
      const saleMoves = originals.filter((m) => m.type === 'sale');
      // Les vides reçus (de toutes marques) ne doivent pas déjà être repartis.
      if (saleMoves.length > 0) {
        const emptiesIn = new Map<string, { productId: number; warehouseId: number; qty: number }>();
        for (const m of saleMoves) {
          if (m.emptyDelta <= 0) continue;
          const warehouseId = m.warehouseId ?? fallbackWarehouseId;
          const key = `${m.productId}:${warehouseId}`;
          const entry = emptiesIn.get(key) ?? { productId: m.productId, warehouseId, qty: 0 };
          entry.qty += m.emptyDelta;
          emptiesIn.set(key, entry);
        }
        for (const entry of emptiesIn.values()) {
          const stock = await getProductStock(entry.productId, entry.warehouseId);
          if (stock.empty - entry.qty < 0) {
            throw new Error(
              `Annulation impossible : les ${labels.emptyBottles.toLowerCase()} reçus lors de cette ${labels.sale.toLowerCase()} ne sont plus en stock.`,
            );
          }
        }
      } else if (sale.mode === 'exchange') {
        for (const item of items) {
          const warehouseId = warehouseByProduct.get(item.productId) ?? fallbackWarehouseId;
          const stock = await getProductStock(item.productId, warehouseId);
          if (stock.empty - item.qty < 0) {
            throw new Error(
              `Annulation impossible : les ${labels.emptyBottles.toLowerCase()} reçus lors de cette ${labels.sale.toLowerCase()} ne sont plus en stock.`,
            );
          }
        }
      }
      // Consigne : le client ne doit pas déjà avoir rendu les bouteilles.
      if (sale.mode === 'with_bottle' && sale.customerId) {
        const [sales, saleItems, returns, products, customers] = await Promise.all([
          db.sales.toArray(),
          db.saleItems.toArray(),
          db.emptyReturns.toArray(),
          db.products.toArray(),
          db.customers.toArray(),
        ]);
        const holdings = buildHoldingsMap(
          sales.filter((row) => !row.voidedAt && row.id !== saleId),
          saleItems,
          returns.filter((row) => !row.voidedAt),
          products,
          customers,
        ).get(sale.customerId);
        if (holdings?.rows.some((row) => row.qty < 0)) {
          throw new Error(
            `Annulation impossible : le client a déjà rendu ces ${labels.bottles.toLowerCase()}. Annulez d’abord la ${labels.emptyReturn.toLowerCase()}.`,
          );
        }
      }

      // Échanges de marque liés : un écart déjà rétabli par une autre vente bloque l'annulation.
      const allSwaps = await db.brandSwaps.toArray();
      const created = allSwaps.filter((swap) => swap.saleId === saleId && !swap.voidedAt);
      if (created.some((swap) => swap.settledQty > 0 || swap.closedAt)) {
        throw new Error(
          `Annulation impossible : l’${labels.exchange.toLowerCase()} de ${labels.brand.toLowerCase()} de cette ${labels.sale.toLowerCase()} a déjà été rétabli ou clôturé.`,
        );
      }

      if (saleMoves.length > 0) {
        for (const m of saleMoves) {
          await db.stockMovements.add({
            date: now,
            productId: m.productId,
            fullDelta: -m.fullDelta,
            emptyDelta: -m.emptyDelta,
            type: 'delete_sale',
            ref: `sale:${saleId}`,
            note: `${labels.sale} · annulation`,
            warehouseId: m.warehouseId ?? fallbackWarehouseId,
            createdBy: by,
            createdAt: now,
          });
        }
      } else {
        for (const item of items) {
          await db.stockMovements.add({
            date: now,
            productId: item.productId,
            fullDelta: item.qty,
            emptyDelta: sale.mode === 'exchange' ? -item.qty : 0,
            type: 'delete_sale',
            ref: `sale:${saleId}`,
            note: `${labels.sale} · annulation`,
            warehouseId: warehouseByProduct.get(item.productId) ?? fallbackWarehouseId,
            createdBy: by,
            createdAt: now,
          });
        }
      }
      for (const swap of created) await db.brandSwaps.update(swap.id!, { voidedAt: now });
      for (const swap of allSwaps) {
        const mine = (swap.settlements ?? []).filter((s) => s.saleId === saleId);
        if (mine.length === 0 || swap.voidedAt) continue;
        const undone = mine.reduce((sum, s) => sum + s.qty, 0);
        await db.brandSwaps.update(swap.id!, {
          settledQty: Math.max(0, swap.settledQty - undone),
          settlements: (swap.settlements ?? []).filter((s) => s.saleId !== saleId),
        });
      }
      await reverseCash(`sale:${saleId}`, now, by, reason);
      await reverseCredit(saleCredit, now, by, reason);
      await db.sales.update(saleId, mark(now, by, reason));
      await audit({
        at: now,
        actor: options.actor,
        action: 'void',
        entity: 'sale',
        entityId: saleId,
        ref: sale.number,
        reason,
        summary: `${labels.sale} ${sale.number ?? `#${saleId}`} annulée (${Math.round(sale.total)} FCFA)`,
      });
    },
  );
}

/* ------------------------------ Approvisionnements ------------------------- */

export async function voidPurchase(purchaseId: number, options: VoidOptions): Promise<void> {
  const labels = options.labels ?? DEFAULT_LABELS;
  const purchase = await db.purchases.get(purchaseId);
  if (!purchase) return;
  if (purchase.voidedAt) throw new Error('Cette opération est déjà annulée.');
  const { reason, by } = prepare(options, purchase.date);
  const now = new Date().toISOString();
  await assertDayOpen(now);
  const fallbackWarehouseId = await resolveActiveWarehouseId();

  await db.transaction(
    'rw',
    [
      db.purchases,
      db.purchaseItems,
      db.stockMovements,
      db.cashMovements,
      db.supplierPayments,
      db.products,
      db.auditLog,
    ],
    async () => {
      const fresh = await db.purchases.get(purchaseId);
      if (!fresh || fresh.voidedAt) throw new Error('Cette opération est déjà annulée.');
      const items = await db.purchaseItems.where('purchaseId').equals(purchaseId).toArray();
      const originals = await db.stockMovements.where('ref').equals(`purchase:${purchaseId}`).toArray();
      const warehouseByProduct = new Map(
        originals.filter((m) => m.type === 'purchase').map((m) => [m.productId, m.warehouseId]),
      );

      // Cohérence : les bouteilles reçues ne doivent pas déjà être vendues.
      for (const item of items) {
        const warehouseId = warehouseByProduct.get(item.productId) ?? fallbackWarehouseId;
        const stock = await getProductStock(item.productId, warehouseId);
        if (stock.full - item.qty < 0) {
          throw new Error(
            `Annulation impossible : ${labels.fullBottles.toLowerCase()} de cet ${labels.purchase.toLowerCase()} déjà vendues ou déplacées (il en reste ${stock.full}).`,
          );
        }
      }
      // Dette fournisseur : ne jamais laisser un solde négatif.
      if (purchase.paymentMode === 'credit') {
        const [purchases, payments] = await Promise.all([
          db.purchases.where('supplierId').equals(purchase.supplierId).toArray(),
          db.supplierPayments.where('supplierId').equals(purchase.supplierId).toArray(),
        ]);
        const owed = purchases
          .filter((p) => !p.voidedAt && p.paymentMode === 'credit' && p.id !== purchaseId)
          .reduce((sum, p) => sum + p.total, 0);
        const paid = payments.filter((p) => !p.voidedAt).reduce((sum, p) => sum + p.amount, 0);
        if (owed - paid < -0.5) {
          throw new Error(
            `Ce crédit fournisseur a déjà été réglé en partie : annulez d’abord les règlements fournisseur.`,
          );
        }
      }

      for (const item of items) {
        await db.stockMovements.add({
          date: now,
          productId: item.productId,
          fullDelta: -item.qty,
          emptyDelta: item.emptiesReturned,
          type: 'delete_purchase',
          ref: `purchase:${purchaseId}`,
          note: `${labels.purchase} · annulation`,
          warehouseId: warehouseByProduct.get(item.productId) ?? fallbackWarehouseId,
          createdBy: by,
          createdAt: now,
        });
      }
      await reverseCash(`purchase:${purchaseId}`, now, by, reason);
      await db.purchases.update(purchaseId, mark(now, by, reason));
      await audit({
        at: now,
        actor: options.actor,
        action: 'void',
        entity: 'purchase',
        entityId: purchaseId,
        ref: purchase.number,
        reason,
        summary: `${labels.purchase} ${purchase.number ?? `#${purchaseId}`} annulé (${Math.round(purchase.total)} FCFA)`,
      });
    },
  );
}

/* ------------------------------ Reprises de vides -------------------------- */

export async function voidEmptyReturn(id: number, options: VoidOptions): Promise<void> {
  const labels = options.labels ?? DEFAULT_LABELS;
  const row = await db.emptyReturns.get(id);
  if (!row) return;
  if (row.voidedAt) throw new Error('Cette opération est déjà annulée.');
  const { reason, by } = prepare(options, row.date);
  const now = new Date().toISOString();
  await assertDayOpen(now);
  const fallbackWarehouseId = await resolveActiveWarehouseId();

  await db.transaction(
    'rw',
    [db.emptyReturns, db.stockMovements, db.cashMovements, db.creditMovements, db.auditLog],
    async () => {
      const fresh = await db.emptyReturns.get(id);
      if (!fresh || fresh.voidedAt) throw new Error('Cette opération est déjà annulée.');
      const original = await db.stockMovements.where('ref').equals(`empty:${id}`).first();
      const warehouseId = original?.warehouseId ?? fallbackWarehouseId;
      const stock = await getProductStock(row.productId, warehouseId);
      if (stock.empty - row.qty < 0) {
        throw new Error(
          `Annulation impossible : les ${labels.emptyBottles.toLowerCase()} repris ne sont plus en stock.`,
        );
      }
      await db.stockMovements.add({
        date: now,
        productId: row.productId,
        fullDelta: 0,
        emptyDelta: -row.qty,
        type: 'delete_empty_return',
        ref: `empty:${id}`,
        note: `${labels.emptyReturn} · annulation`,
        warehouseId,
        createdBy: by,
        createdAt: now,
      });
      await reverseCash(`empty:${id}`, now, by, reason);
      await reverseCredit(await db.creditMovements.where('ref').equals(`empty:${id}`).toArray(), now, by, reason);
      await db.emptyReturns.update(id, mark(now, by, reason));
      await audit({
        at: now,
        actor: options.actor,
        action: 'void',
        entity: 'emptyReturn',
        entityId: id,
        reason,
        summary: `${labels.emptyReturn} #${id} annulée (${row.qty} × ${labels.bottle.toLowerCase()}, remboursement ${Math.round(row.depositRefund)} FCFA)`,
      });
    },
  );
}

/* ------------------------------ Dépenses & caisse -------------------------- */

export async function voidExpense(id: number, options: VoidOptions): Promise<void> {
  const labels = options.labels ?? DEFAULT_LABELS;
  const expense = await db.expenses.get(id);
  if (!expense) return;
  if (expense.voidedAt) throw new Error('Cette opération est déjà annulée.');
  if (expense.obligationId) {
    throw new Error('Cette dépense vient d’une dette à payer : annulez la dette depuis Comptabilité → Dettes & créances.');
  }
  const { reason, by } = prepare(options, expense.date);
  const now = new Date().toISOString();
  await assertDayOpen(now);
  await db.transaction('rw', [db.expenses, db.cashMovements, db.auditLog], async () => {
    const fresh = await db.expenses.get(id);
    if (!fresh || fresh.voidedAt) throw new Error('Cette opération est déjà annulée.');
    await reverseCash(`expense:${id}`, now, by, reason);
    await db.expenses.update(id, mark(now, by, reason));
    await audit({
      at: now,
      actor: options.actor,
      action: 'void',
      entity: 'expense',
      entityId: id,
      reason,
      summary: `${labels.expense} #${id} annulée (${expense.category}, ${Math.round(expense.amount)} FCFA)`,
    });
  });
}

export async function voidCashEntry(id: number, options: VoidOptions): Promise<void> {
  const movement = await db.cashMovements.get(id);
  if (!movement || (movement.type !== 'cash_in' && movement.type !== 'cash_out')) return;
  if (movement.voidedAt) throw new Error('Cette opération est déjà annulée.');
  if (movement.ref?.startsWith('obligation')) {
    throw new Error('Ce mouvement vient d’une dette ou créance : annulez-le depuis Comptabilité → Dettes & créances.');
  }
  if (movement.ref?.startsWith('bank:')) {
    throw new Error('Ce mouvement est un versement en banque : annulez-le depuis l’onglet Trésorerie.');
  }
  if (movement.ref?.startsWith('delivery-settlement:')) {
    throw new Error(
      'Cette remise est la trace de la caisse livreur : elle ne s’annule pas. Les livraisons restent soldées.',
    );
  }
  const { reason, by } = prepare(options, movement.date);
  const now = new Date().toISOString();
  await assertDayOpen(now);
  await db.transaction('rw', [db.cashMovements, db.auditLog], async () => {
    const fresh = await db.cashMovements.get(id);
    if (!fresh || fresh.voidedAt) throw new Error('Cette opération est déjà annulée.');
    await reverseCash(movement.ref, now, by, reason);
    await audit({
      at: now,
      actor: options.actor,
      action: 'void',
      entity: 'cashEntry',
      entityId: id,
      ref: movement.ref,
      reason,
      summary: `Mouvement de caisse « ${movement.label} » annulé (${Math.round(movement.amount)} FCFA)`,
    });
  });
}

export async function voidObligationPayment(id: number, options: VoidOptions): Promise<void> {
  const payment = await db.obligationPayments.get(id);
  if (!payment) return;
  if (payment.voidedAt) throw new Error('Cette opération est déjà annulée.');
  const { reason, by } = prepare(options, payment.date);
  const now = new Date().toISOString();
  await assertDayOpen(now);
  await db.transaction('rw', [db.obligationPayments, db.obligations, db.cashMovements, db.auditLog], async () => {
    const fresh = await db.obligationPayments.get(id);
    if (!fresh || fresh.voidedAt) throw new Error('Cette opération est déjà annulée.');
    await reverseCash(`obligationpay:${id}`, now, by, reason);
    await db.obligationPayments.update(id, mark(now, by, reason));
    await audit({
      at: now,
      actor: options.actor,
      action: 'void',
      entity: 'obligationPayment',
      entityId: id,
      reason,
      summary: `Règlement de dette/créance #${id} annulé (${Math.round(payment.amount)} FCFA)`,
    });
  });
}

export async function voidObligation(id: number, options: VoidOptions): Promise<void> {
  const obligation = await db.obligations.get(id);
  if (!obligation) return;
  if (obligation.voidedAt) throw new Error('Cette opération est déjà annulée.');
  const { reason, by } = prepare(options, obligation.date);
  const now = new Date().toISOString();
  await assertDayOpen(now);
  await db.transaction('rw', [db.obligations, db.obligationPayments, db.expenses, db.cashMovements, db.auditLog], async () => {
    const fresh = await db.obligations.get(id);
    if (!fresh || fresh.voidedAt) throw new Error('Cette opération est déjà annulée.');
    const live = (await db.obligationPayments.where('obligationId').equals(id).toArray()).filter((p) => !p.voidedAt);
    if (live.length > 0) {
      throw new Error('Annulez d’abord les règlements enregistrés sur cette ligne.');
    }
    await reverseCash(`obligation:${id}`, now, by, reason);
    if (obligation.expenseId) await db.expenses.update(obligation.expenseId, mark(now, by, reason));
    await db.obligations.update(id, mark(now, by, reason));
    await audit({
      at: now,
      actor: options.actor,
      action: 'void',
      entity: 'obligation',
      entityId: id,
      reason,
      summary: `${obligation.kind === 'debt' ? 'Dette' : 'Créance'} « ${obligation.partyName} — ${obligation.motive} » annulée (${Math.round(obligation.amount)} FCFA)`,
    });
  });
}

export async function voidBankEntry(id: number, options: VoidOptions): Promise<void> {
  const entry = await db.bankEntries.get(id);
  if (!entry) return;
  if (entry.voidedAt) throw new Error('Cette opération est déjà annulée.');
  const { reason, by } = prepare(options, entry.date);
  const now = new Date().toISOString();
  await assertDayOpen(now);
  await db.transaction('rw', [db.bankEntries, db.cashMovements, db.auditLog], async () => {
    const fresh = await db.bankEntries.get(id);
    if (!fresh || fresh.voidedAt) throw new Error('Cette opération est déjà annulée.');
    const all = await db.bankEntries.toArray();
    const bank = all
      .filter((row) => !row.voidedAt)
      .reduce((sum, row) => sum + (row.kind === 'deposit' ? row.amount : -row.amount), 0);
    if (entry.kind === 'deposit' && bank - entry.amount < -0.5) {
      throw new Error('Annulation impossible : le solde bancaire deviendrait négatif (des retraits ont été faits depuis).');
    }
    if (entry.kind === 'withdrawal') {
      const cash = (await walletTotals()).get('cash') ?? 0;
      if (cash - entry.amount < -0.5) {
        throw new Error('Annulation impossible : la caisse deviendrait négative.');
      }
    }
    await reverseCash(`bank:${id}`, now, by, reason);
    await db.bankEntries.update(id, mark(now, by, reason));
    await audit({
      at: now,
      actor: options.actor,
      action: 'void',
      entity: 'bankEntry',
      entityId: id,
      reason,
      summary: `${entry.kind === 'deposit' ? 'Versement en banque' : 'Retrait de la banque'} #${id} annulé (${Math.round(entry.amount)} FCFA)`,
    });
  });
}

/** Rouvre la dernière période comptable clôturée (administrateur ou propriétaire, motif obligatoire). */
export async function reopenCashPeriod(periodId: number, options: VoidOptions): Promise<void> {
  const period = await db.cashPeriods.get(periodId);
  if (!period) return;
  const reason = options.reason?.trim() ?? '';
  if (reason.length < MIN_REASON) {
    throw new Error('Indiquez le motif de la réouverture (au moins 3 caractères).');
  }
  const role = requireActor(options.actor);
  if (role !== 'admin' && role !== 'owner') {
    throw new Error('Seuls l’administrateur et le propriétaire peuvent rouvrir une période.');
  }
  const now = new Date().toISOString();
  await db.transaction('rw', [db.cashPeriods, db.auditLog], async () => {
    const last = await db.cashPeriods.orderBy('start').last();
    if (last?.id !== periodId) {
      throw new Error('Seule la dernière période clôturée peut être rouverte.');
    }
    await db.cashPeriods.delete(periodId);
    await audit({
      at: now,
      actor: options.actor,
      action: 'reopen_period',
      entity: 'cashPeriod',
      entityId: periodId,
      ref: `${period.start}/${period.end}`,
      reason,
      summary: `Période du ${period.start} au ${period.end} rouverte`,
    });
  });
}

/* ------------------------------ Règlements --------------------------------- */

export async function voidCreditPayment(id: number, options: VoidOptions): Promise<void> {
  const labels = options.labels ?? DEFAULT_LABELS;
  const movement = await db.creditMovements.get(id);
  if (!movement || movement.type !== 'payment') return;
  if (movement.voidedAt) throw new Error('Cette opération est déjà annulée.');
  const { reason, by } = prepare(options, movement.date);
  const now = new Date().toISOString();
  await assertDayOpen(now);
  await db.transaction('rw', [db.creditMovements, db.cashMovements, db.auditLog], async () => {
    const fresh = await db.creditMovements.get(id);
    if (!fresh || fresh.voidedAt) throw new Error('Cette opération est déjà annulée.');
    await reverseCash(movement.ref, now, by, reason);
    await reverseCredit([movement], now, by, reason);
    await audit({
      at: now,
      actor: options.actor,
      action: 'void',
      entity: 'creditPayment',
      entityId: id,
      ref: movement.ref,
      reason,
      summary: `${labels.creditPayment} #${id} annulé (${Math.round(-movement.amount)} FCFA)`,
    });
  });
}

export async function voidSupplierPayment(id: number, options: VoidOptions): Promise<void> {
  const payment = await db.supplierPayments.get(id);
  if (!payment) return;
  if (payment.voidedAt) throw new Error('Cette opération est déjà annulée.');
  const { reason, by } = prepare(options, payment.date);
  const now = new Date().toISOString();
  await assertDayOpen(now);
  await db.transaction('rw', [db.supplierPayments, db.cashMovements, db.auditLog], async () => {
    const fresh = await db.supplierPayments.get(id);
    if (!fresh || fresh.voidedAt) throw new Error('Cette opération est déjà annulée.');
    await reverseCash(`supplierpay:${id}`, now, by, reason);
    await db.supplierPayments.update(id, mark(now, by, reason));
    await audit({
      at: now,
      actor: options.actor,
      action: 'void',
      entity: 'supplierPayment',
      entityId: id,
      reason,
      summary: `Règlement fournisseur #${id} annulé (${Math.round(payment.amount)} FCFA)`,
    });
  });
}

export async function voidCommissionPayment(id: number, options: VoidOptions): Promise<void> {
  const labels = options.labels ?? DEFAULT_LABELS;
  const payment = await db.commissionPayments.get(id);
  if (!payment) return;
  if (payment.voidedAt) throw new Error('Cette opération est déjà annulée.');
  const { reason, by } = prepare(options, payment.date);
  const now = new Date().toISOString();
  await assertDayOpen(now);
  await db.transaction('rw', [db.commissionPayments, db.cashMovements, db.auditLog], async () => {
    const fresh = await db.commissionPayments.get(id);
    if (!fresh || fresh.voidedAt) throw new Error('Cette opération est déjà annulée.');
    await reverseCash(`commission:${id}`, now, by, reason);
    await db.commissionPayments.update(id, mark(now, by, reason));
    await audit({
      at: now,
      actor: options.actor,
      action: 'void',
      entity: 'commissionPayment',
      entityId: id,
      reason,
      summary: `${labels.commission} versée à ${payment.userName} annulée (${Math.round(payment.amount)} FCFA)`,
    });
  });
}

/* ------------------------------ Clôture de journée ------------------------- */

/** Rouvre une journée clôturée : motif obligatoire, administrateur ou propriétaire, journalisé. */
export async function reopenDay(closureId: number, options: VoidOptions): Promise<void> {
  const closure = await db.dayClosures.get(closureId);
  if (!closure) return;
  const reason = options.reason?.trim() ?? '';
  if (reason.length < MIN_REASON) {
    throw new Error('Indiquez le motif de la réouverture (au moins 3 caractères).');
  }
  const role = requireActor(options.actor);
  if (role !== 'admin' && role !== 'owner') {
    throw new Error('Seuls l’administrateur et le propriétaire peuvent rouvrir une journée.');
  }
  const now = new Date().toISOString();
  await db.transaction('rw', [db.dayClosures, db.auditLog], async () => {
    await db.dayClosures.delete(closureId);
    await audit({
      at: now,
      actor: options.actor,
      action: 'reopen_day',
      entity: 'dayClosure',
      entityId: closureId,
      ref: closure.day,
      reason,
      summary: `Journée du ${closure.day} rouverte`,
    });
  });
}
