import { assertDayOpen, assertRoleCan, db, isCashMovement } from './db';
import type { BankEntry, BankEntryKind, CashMovement, CashPeriod, CashPeriodMode, UserRole } from './types';
import { addDays, dayKey } from '../lib/dates';

/**
 * Trésorerie : période comptable de caisse, versements en banque et soldes.
 *
 * - La caisse ne contient que des espèces (les autres modes ont leur propre solde).
 * - Une période clôturée verrouille tous ses jours (voir `assertDayOpen`) ; le comptage physique
 *   devient le solde d'ouverture de la période suivante, l'écart est donc tracé une fois.
 * - Un versement en banque sort les espèces de la caisse (mouvement `cash_out`, ref `bank:<id>`)
 *   et alimente le solde bancaire, dans la même transaction.
 */

export const BANK_REF_PREFIX = 'bank:';

const isBankMovement = (movement: Pick<CashMovement, 'ref'>): boolean =>
  movement.ref.startsWith(BANK_REF_PREFIX) || movement.ref.startsWith(`void:${BANK_REF_PREFIX}`);

function parseDay(day: string): Date {
  return new Date(`${day}T12:00:00`);
}

/** Dernier jour conseillé d'une période commençant à `start`. */
export function suggestedPeriodEnd(start: string, mode: CashPeriodMode, customDays: number): string {
  const first = parseDay(start);
  switch (mode) {
    case 'week':
      return dayKey(addDays(first, 6));
    case 'fortnight':
      return dayKey(addDays(first, 13));
    case 'month':
      return dayKey(new Date(first.getFullYear(), first.getMonth() + 1, 0, 12));
    case 'custom':
    default:
      return dayKey(addDays(first, Math.max(1, customDays) - 1));
  }
}

/* -------------------------------------------------------------------------- */
/*                                   Banque                                   */
/* -------------------------------------------------------------------------- */

export function bankBalanceOf(entries: BankEntry[]): number {
  return entries
    .filter((entry) => !entry.voidedAt)
    .reduce((sum, entry) => sum + (entry.kind === 'deposit' ? entry.amount : -entry.amount), 0);
}

export async function loadBankEntries(): Promise<BankEntry[]> {
  const rows = await db.bankEntries.toArray();
  return rows.sort((a, b) => b.date.localeCompare(a.date) || (b.id ?? 0) - (a.id ?? 0));
}

export async function loadBankBalance(): Promise<number> {
  return bankBalanceOf(await db.bankEntries.toArray());
}

async function cashOnHand(): Promise<number> {
  return (await db.cashMovements.toArray())
    .filter(isCashMovement)
    .reduce((sum, movement) => sum + movement.amount, 0);
}

/** À appeler dans une transaction qui couvre `bankEntries` et `cashMovements`. */
async function insertBankEntry(input: {
  kind: BankEntryKind;
  amount: number;
  account: string;
  reference?: string;
  note?: string;
  date: string;
  createdBy?: string;
}): Promise<number> {
  const amount = Math.round(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Le montant doit être supérieur à zéro.');
  const account = input.account.trim();
  if (!account) throw new Error('Indiquez le compte ou la banque concernée.');
  const createdAt = new Date().toISOString();

  if (input.kind === 'deposit') {
    const cash = await cashOnHand();
    if (amount > cash + 0.5) {
      throw new Error(
        `Le versement dépasse les espèces en caisse (${Math.round(cash)} FCFA disponibles).`,
      );
    }
  } else {
    const bank = bankBalanceOf(await db.bankEntries.toArray());
    if (amount > bank + 0.5) {
      throw new Error(`Le retrait dépasse le solde bancaire (${Math.round(bank)} FCFA).`);
    }
  }

  const id = (await db.bankEntries.add({
    date: input.date,
    kind: input.kind,
    amount,
    account,
    reference: input.reference?.trim() || undefined,
    note: input.note?.trim() || undefined,
    createdBy: input.createdBy,
    createdAt,
  }))!;
  await db.cashMovements.add({
    date: input.date,
    type: input.kind === 'deposit' ? 'cash_out' : 'cash_in',
    amount: input.kind === 'deposit' ? -amount : amount,
    label:
      input.kind === 'deposit'
        ? `Versement en banque — ${account}`
        : `Retrait de la banque — ${account}`,
    ref: `${BANK_REF_PREFIX}${id}`,
    createdBy: input.createdBy,
    createdAt,
  });
  return id;
}

export async function saveBankEntry(input: {
  kind: BankEntryKind;
  amount: number;
  account: string;
  reference?: string;
  note?: string;
  date?: string;
  createdBy?: string;
  role?: UserRole;
}): Promise<number> {
  assertRoleCan(input.role, 'cash.manage');
  const date = input.date ?? new Date().toISOString();
  await assertDayOpen(date);
  return db.transaction('rw', [db.bankEntries, db.cashMovements], async () =>
    insertBankEntry({ ...input, date }),
  );
}

/* -------------------------------------------------------------------------- */
/*                         Périodes comptables de caisse                      */
/* -------------------------------------------------------------------------- */

export interface PeriodSummary {
  start: string;
  end: string;
  openingCash: number;
  inflows: number;
  outflows: number;
  bankDeposited: number;
  expectedCash: number;
}

function summarize(
  movements: CashMovement[],
  start: string,
  end: string,
  openingCash: number,
): PeriodSummary {
  const cash = movements.filter(isCashMovement);
  let inflows = 0;
  let outflows = 0;
  let bankNet = 0;
  for (const movement of cash) {
    const day = dayKey(movement.date);
    if (day < start || day > end) continue;
    if (isBankMovement(movement)) {
      bankNet += movement.amount;
    } else if (movement.amount >= 0) {
      inflows += movement.amount;
    } else {
      outflows += -movement.amount;
    }
  }
  return {
    start,
    end,
    openingCash,
    inflows,
    outflows,
    bankDeposited: -bankNet,
    expectedCash: openingCash + inflows - outflows + bankNet,
  };
}

async function openingCashAt(start: string, last?: CashPeriod): Promise<number> {
  if (last) return last.countedCash;
  const movements = await db.cashMovements.toArray();
  return movements
    .filter(isCashMovement)
    .filter((movement) => dayKey(movement.date) < start)
    .reduce((sum, movement) => sum + movement.amount, 0);
}

export async function loadCashPeriods(): Promise<CashPeriod[]> {
  const rows = await db.cashPeriods.toArray();
  return rows.sort((a, b) => b.start.localeCompare(a.start));
}

/** Premier jour de la période en cours : lendemain de la dernière clôture, ou premier mouvement. */
export async function openPeriodStart(): Promise<string> {
  const last = await db.cashPeriods.orderBy('start').last();
  if (last) return dayKey(addDays(parseDay(last.end), 1));
  const first = (await db.cashMovements.toArray()).map((m) => m.date).sort()[0];
  return first ? dayKey(first) : dayKey(new Date());
}

export async function previewPeriod(end: string): Promise<PeriodSummary> {
  const [last, start, movements] = await Promise.all([
    db.cashPeriods.orderBy('start').last(),
    openPeriodStart(),
    db.cashMovements.toArray(),
  ]);
  return summarize(movements, start, end, await openingCashAt(start, last));
}

export async function closeCashPeriod(input: {
  end: string;
  countedCash: number;
  /** Espèces versées en banque au moment de la clôture (avant le comptage) */
  bankDeposit?: { amount: number; account: string; reference?: string };
  note?: string;
  createdBy?: string;
  role?: UserRole;
}): Promise<number> {
  assertRoleCan(input.role, 'cash.manage');
  const today = dayKey(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.end)) throw new Error('Date de fin invalide.');
  if (input.end > today) throw new Error('Une période ne peut pas se terminer dans le futur.');
  if (!Number.isFinite(input.countedCash) || input.countedCash < 0) {
    throw new Error('Le montant compté ne peut pas être négatif.');
  }
  const start = await openPeriodStart();
  if (input.end < start) {
    throw new Error(`La période en cours commence le ${start} : choisissez une date de fin à partir de ce jour.`);
  }
  const deposit = input.bankDeposit && input.bankDeposit.amount > 0 ? input.bankDeposit : undefined;
  const endIso = parseDay(input.end).toISOString();
  if (deposit) await assertDayOpen(endIso);

  return db.transaction('rw', [db.cashPeriods, db.cashMovements, db.bankEntries, db.auditLog], async () => {
    const last = await db.cashPeriods.orderBy('start').last();
    const freshStart = last ? dayKey(addDays(parseDay(last.end), 1)) : start;
    if (freshStart !== start) throw new Error('La période a été modifiée entre-temps : rechargez la page.');
    if (deposit) {
      await insertBankEntry({
        kind: 'deposit',
        amount: deposit.amount,
        account: deposit.account,
        reference: deposit.reference,
        note: `Versement de clôture de période`,
        date: endIso,
        createdBy: input.createdBy,
      });
    }
    const movements = await db.cashMovements.toArray();
    const summary = summarize(movements, start, input.end, await openingCashAt(start, last));
    const closedAt = new Date().toISOString();
    const id = (await db.cashPeriods.add({
      start,
      end: input.end,
      closedAt,
      closedBy: input.createdBy,
      openingCash: summary.openingCash,
      inflows: summary.inflows,
      outflows: summary.outflows,
      bankDeposited: summary.bankDeposited,
      expectedCash: summary.expectedCash,
      countedCash: input.countedCash,
      difference: input.countedCash - summary.expectedCash,
      note: input.note?.trim() || undefined,
    }))!;
    await db.auditLog.add({
      at: closedAt,
      userName: input.createdBy,
      action: 'close_period',
      entity: 'cashPeriod',
      entityId: id,
      ref: `${start}/${input.end}`,
      summary: `Période du ${start} au ${input.end} clôturée (écart ${Math.round(
        input.countedCash - summary.expectedCash,
      )} FCFA)`,
    });
    return id;
  });
}
