import Dexie, { type Table } from 'dexie';

/**
 * H2 : soldes cumulés calculés **de façon incrémentale**.
 *
 * Avant : chaque vente relisait tous les mouvements de stock du dépôt, chaque dépense toute la
 * caisse, chaque affichage du tableau de bord toutes les tables (≈ 350 ms par table de 58 000
 * lignes sur un PC rapide, 5 à 10 fois plus sur un téléphone d'entrée de gamme).
 *
 * Maintenant : le total est gardé en mémoire avec le dernier identifiant lu ; seules les lignes
 * *ajoutées depuis* sont lues (primary key croissante). Le cache est **contrôlé à chaque lecture** :
 *  - la ligne repérée par `upToId` doit toujours exister et avoir la même signature ;
 *  - le nombre de lignes d'identifiant ≤ `upToId` doit être inchangé (détecte suppression,
 *    remplacement d'une sauvegarde importée, effacement par un autre onglet).
 * Au moindre écart, il est jeté et reconstruit en lisant tout : le résultat est identique au calcul
 * complet, seul le coût change.
 *
 * Hypothèse documentée : une ligne déjà écrite ne change jamais ses montants (les annulations
 * ajoutent des écritures inverses et ne font que poser `voidedAt` / `ref`). Des crochets sur
 * `updating` / `deleting` invalident le cache dans l'onglet si cette règle était un jour violée.
 *
 * Sûreté transactionnelle : un cache n'est mis à jour que hors transaction. Dans une transaction,
 * le résultat est calculé sur une copie (cache + lignes ajoutées, y compris celles que la
 * transaction vient d'écrire) et jamais conservé : une transaction annulée ne peut donc pas
 * laisser de lignes fantômes dans le cache.
 */
export class IncrementalAggregate<Row extends { id?: number }, Acc> {
  private state?: { upToId: number; count: number; signature: string; acc: Acc };
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly table: () => Table<Row, number>,
    private readonly empty: () => Acc,
    private readonly apply: (acc: Acc, row: Row) => void,
    private readonly clone: (acc: Acc) => Acc,
    private readonly signatureOf: (row: Row) => string,
  ) {}

  /** Oublie le cache (import, effacement, démo, suppression de lignes). */
  invalidate(): void {
    this.state = undefined;
  }

  /** Total courant. Le résultat est en lecture seule : ne jamais le modifier. */
  async get(): Promise<Acc> {
    // Dans une transaction : pas de file d'attente (attendre une autre transaction ferait
    // valider celle-ci) et pas de mise en cache.
    if (Dexie.currentTransaction) return this.compute(false);
    const run = this.queue.then(() => this.compute(true));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async stillValid(table: Table<Row, number>): Promise<boolean> {
    const state = this.state;
    if (!state) return false;
    const last = await table.get(state.upToId);
    if (!last || this.signatureOf(last) !== state.signature) return false;
    const count = await table.where(':id').belowOrEqual(state.upToId).count();
    return count === state.count;
  }

  private async compute(store: boolean): Promise<Acc> {
    const table = this.table();
    if (this.state && !(await this.stillValid(table))) this.state = undefined;
    const base = this.state;
    const rows = await (base ? table.where(':id').above(base.upToId) : table.toCollection()).toArray();
    if (rows.length === 0 && base) return base.acc;
    // Copie à l'écriture : un total déjà mis en cache n'est jamais modifié (une lecture concurrente
    // dans une transaction le copie et ajoute ses propres lignes sans risque de double comptage).
    const acc = base ? this.clone(base.acc) : this.empty();
    for (const row of rows) this.apply(acc, row);
    if (store && rows.length > 0) {
      const last = rows[rows.length - 1];
      this.state = {
        upToId: last.id as number,
        count: (base?.count ?? 0) + rows.length,
        signature: this.signatureOf(last),
        acc,
      };
    }
    return acc;
  }
}

/** Stock cumulé : dépôt → produit → pleines / vides. */
export type StockTotals = Map<number, Map<number, { full: number; empty: number }>>;
/** Solde cumulé par mode de paiement (`cash` pour les espèces). */
export type WalletTotals = Map<string, number>;
/** Solde cumulé par client (positif = le client doit de l'argent). */
export type CreditTotals = Map<number, number>;

export function cloneStockTotals(totals: StockTotals): StockTotals {
  const copy: StockTotals = new Map();
  for (const [warehouseId, products] of totals) {
    const inner = new Map<number, { full: number; empty: number }>();
    for (const [productId, value] of products) inner.set(productId, { ...value });
    copy.set(warehouseId, inner);
  }
  return copy;
}
