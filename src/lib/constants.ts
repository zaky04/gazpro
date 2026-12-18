/**
 * Valeurs proposées par défaut. Elles sont recopiées dans les paramètres lors
 * de la première utilisation : l'utilisateur peut ensuite les modifier librement
 * depuis l'écran Paramètres (aucune liste métier n'est figée dans le code).
 */
export const DEFAULT_EXPENSE_CATEGORIES = [
  'Transport',
  'Salaires',
  'Nourriture du personnel',
  'Entretien du personnel',
  'Loyer',
  'Électricité / eau',
  'Communication (unités, internet)',
  'Entretien du local / réparation',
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

/** Code du mode espèces : la caisse comptée ne contient que ce mode. */
export const CASH_METHOD = 'cash';

/** Modes d'encaissement fournis ; seul « espèces » est actif au départ. */
export const DEFAULT_PAYMENT_METHODS = [
  { code: 'cash', label: 'Espèces', enabled: true },
  { code: 'wave', label: 'Wave', enabled: false, requireRef: true },
  { code: 'orange_money', label: 'Orange Money', enabled: false, requireRef: true },
  { code: 'mtn_momo', label: 'MTN MoMo', enabled: false, requireRef: true },
  { code: 'moov_money', label: 'Moov Money', enabled: false, requireRef: true },
];

export const CUSTOMER_PLACEHOLDER = 'Nom du client (facultatif)';
