/**
 * Valeurs proposées par défaut. Elles sont recopiées dans les paramètres lors
 * de la première utilisation : l'utilisateur peut ensuite les modifier librement
 * depuis l'écran Paramètres (aucune liste métier n'est figée dans le code).
 */
export const DEFAULT_EXPENSE_CATEGORIES = [
  'Transport',
  'Salaires',
  'Loyer',
  'Électricité / eau',
  'Entretien / réparation',
  'Emballages',
  'Taxes / impôts',
  'Autre',
];

export const DEFAULT_ADJUSTMENT_REASONS = [
  'Inventaire physique',
  'Bouteille endommagée',
  'Perte / vol',
  'Erreur de saisie',
  'Autre',
];

export const DEFAULT_PHONE_PREFIX = '225';

export const CUSTOMER_PLACEHOLDER = 'Nom du client (facultatif)';
