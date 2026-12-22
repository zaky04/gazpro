/** Billets et pièces : lecture du réglage et calculs du comptoir (mode simple). */

/** « 10000,5000,500 » → liste décroissante de montants entiers positifs, sans doublon. */
export function parseDenominations(value: string): number[] {
  const list = value
    .split(/[^\d]+/)
    .map((item) => Number.parseInt(item, 10))
    .filter((amount) => Number.isFinite(amount) && amount > 0);
  return [...new Set(list)].sort((a, b) => b - a);
}

/** Total d'un comptage « montant du billet → nombre de billets ». */
export function countTotal(counts: Record<number, number>): number {
  return Object.entries(counts).reduce((sum, [value, qty]) => sum + Number(value) * qty, 0);
}

/** Positif : monnaie à rendre ; négatif : ce qu'il manque. */
export function changeFor(received: number, due: number): number {
  return Math.round(received) - Math.round(due);
}
