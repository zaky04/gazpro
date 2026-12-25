/** Minuscules sans accents : « Béta » et « beta » doivent se trouver. */
export function foldText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/**
 * Chaque mot saisi doit figurer dans le texte, dans n'importe quel ordre
 * (« 6 kg alpha » trouve « Alpha 6 kg »). Une saisie de chiffres retrouve aussi
 * un numéro de téléphone écrit avec ou sans espaces.
 */
export function matchesSearch(term: string, ...fields: (string | undefined)[]): boolean {
  const query = foldText(term).trim();
  if (!query) return true;
  const text = foldText(fields.filter(Boolean).join(' '));

  if (/^[\d\s+().-]+$/.test(query)) {
    const digits = query.replace(/\D/g, '');
    if (digits && text.replace(/[\s().-]/g, '').includes(digits)) return true;
  }
  return query.split(/\s+/).every((word) => text.includes(word));
}
