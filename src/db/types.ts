import type { Permission } from '../lib/permissions';
/** Types métier de l'application GazPro. Tous les montants sont en FCFA (entiers). */

export type SaleMode = 'exchange' | 'with_bottle';

export type PaymentMode = 'cash' | 'credit';

/** Niveaux de droit : administrateur, propriétaire, gérant, vendeur, livreur. */
export type UserRole = 'admin' | 'owner' | 'manager' | 'seller' | 'driver';

export interface User {
  id?: number;
  name: string;
  role: UserRole;
  /** Profil personnalisé (voir `AccessConfig`) ; `role` reste son niveau de base. */
  profileId?: string;
  /** Droits ajoutés ou retirés à cette personne seulement. */
  grants?: Permission[];
  revokes?: Permission[];
  pinHash: string;
  pinSalt: string;
  active: boolean;
  createdAt: string;
  lastLoginAt?: string;
  /** Thème d'affichage choisi (voir `lib/theme.ts`) ; absent = « carnet ». */
  theme?: string;
  /** Objectif de ventes mensuel (FCFA), 0 ou absent = aucun objectif */
  salesTarget?: number;
  /** Taux de commission sur le chiffre d'affaires (%), 0 ou absent = aucune */
  commissionRate?: number;
}

/** Niveau de tarif appliqué à un client. */
export type PriceLevel = 'retail' | 'wholesale';

/** Origine du prix unitaire appliqué à une ligne de vente. */
export type PriceTier = 'custom' | 'wholesale' | 'retail';

export interface Customer {
  id?: number;
  name: string;
  phone?: string;
  notes?: string;
  /** Quartier / zone de livraison */
  area?: string;
  /** Adresse ou repère de livraison */
  address?: string;
  /** Point de repère complémentaire (portail, boutique voisine…) */
  landmark?: string;
  /** Plafond de crédit autorisé (0 ou absent = pas de plafond) */
  creditLimit?: number;
  /** Délai de paiement indicatif, en jours (0 ou absent = non défini) */
  creditDays?: number;
  /** Tarif appliqué par défaut : détail ou gros (absent = détail) */
  priceLevel?: PriceLevel;
  /** Crédit non autorisé tant qu'un gérant ou le patron ne l'a pas ouvert. */
  creditBlocked?: boolean;
  active: boolean;
  createdAt: string;
}

/** Prix négocié pour un client et un produit (prioritaire sur les tarifs standards). */
export interface CustomerPrice {
  id?: number;
  customerId: number;
  productId: number;
  price: number;
  updatedBy?: string;
  updatedAt: string;
}

export interface CustomerRow extends Customer {
  /** Solde dû par le client (positif = il doit de l'argent au dépôt) */
  balance: number;
  lastActivity?: string;
}

export type CreditMovementType = 'credit_sale' | 'payment' | 'consigne_refund' | 'void';

export interface CreditMovement {
  id?: number;
  date: string;
  customerId: number;
  type: CreditMovementType;
  /** Montant signé : positif = dette du client, négatif = règlement / avoir */
  amount: number;
  label: string;
  /** Référence du document d'origine, ex. « sale:12 » */
  ref: string;
  saleId?: number;
  createdBy?: string;
  createdAt: string;
  /** Annulation tracée : jamais de suppression d'une écriture financière */
  voidedAt?: string;
  voidedBy?: string;
  voidReason?: string;
}

export interface Supplier {
  id?: number;
  name: string;
  phone?: string;
  createdAt: string;
}

/** Marque de bouteille (Oryx, Petro Ivoire…) : indépendante des fournisseurs qui la rechargent. */
export interface Brand {
  id?: number;
  name: string;
  active: boolean;
  createdAt: string;
  /** Couleur de reconnaissance (« #rrggbb »), pour vendre sans lire. */
  color?: string;
  /** Photo réduite de la bouteille, en « data:image/… » (gardée dans la base et la sauvegarde). */
  photo?: string;
}

export interface Product {
  id?: number;
  /** Marque de la bouteille (v11). Absent seulement sur des données antérieures non migrées. */
  brandId?: number;
  /** Fournisseur habituel (facultatif, simple suggestion) : le fournisseur se choisit à chaque approvisionnement. */
  supplierId?: number;
  /** Taille / modèle, ex : « 6 kg », « 12,5 kg » */
  name: string;
  /** Prix d'achat de la recharge (dernier prix fournisseur connu) */
  /** Dernier prix payé au fournisseur (pré-remplit l'approvisionnement) ; `purchasePrice` est le coût moyen pondéré (M4). */
  lastPurchasePrice?: number;
  purchasePrice: number;
  /** Prix de vente de la recharge au client (tarif détail) */
  salePrice: number;
  /** Prix de vente réservé aux grossistes / revendeurs (0 ou absent = pas de tarif de gros) */
  wholesalePrice?: number;
  /** Quantité à partir de laquelle le prix de gros s'applique (0 ou absent = seuil non pratiqué) */
  wholesaleMinQty?: number;
  /** Montant de la consigne d'une bouteille (0 si non pratiqué) */
  depositPrice: number;
  /** Seuil d'alerte sur le stock de bouteilles pleines */
  lowStock: number;
  /** Nature de l'article : « accessory » = détendeur, tuyau… sans consigne ni vide (option activable). */
  kind?: 'gas' | 'accessory';
  /** Prix officiel (réglementé) : une vente au-dessus déclenche une alerte si l'option est active. */
  officialPrice?: number;
  active: boolean;
  createdAt: string;
}

export interface StockRow extends Product {
  brandName: string;
  brandColor?: string;
  brandPhoto?: string;
  /** Fournisseur habituel, s'il est renseigné. */
  supplierName: string;
  full: number;
  empty: number;
  /** Bouteilles pleines déjà promises à des livraisons en attente */
  reserved?: number;
}

export type PurchasePaymentMode = 'cash' | 'credit';

export interface Purchase {
  id?: number;
  /** Numéro de document, ex. « ACH-2026-0001 » */
  number?: string;
  date: string;
  supplierId: number;
  total: number;
  /** Payé comptant (défaut) ou à crédit fournisseur (dette) */
  paymentMode?: PurchasePaymentMode;
  /** Mode de paiement quand l'achat est payé comptant (absent = espèces) */
  paymentMethod?: string;
  notes?: string;
  createdBy?: string;
  createdAt: string;
  /** Annulation tracée : une écriture financière n'est jamais supprimée */
  voidedAt?: string;
  voidedBy?: string;
  voidReason?: string;
}

/** Règlement effectué à un fournisseur : réduit la dette et la caisse. */
export interface SupplierPayment {
  id?: number;
  date: string;
  supplierId: number;
  amount: number;
  note?: string;
  createdBy?: string;
  createdAt: string;
  /** Annulation tracée : une écriture financière n'est jamais supprimée */
  voidedAt?: string;
  voidedBy?: string;
  voidReason?: string;
}

/** Clôture de caisse d'une journée : verrouille les écritures du jour. */
export interface DayClosure {
  id?: number;
  /** Jour local au format YYYY-MM-DD */
  day: string;
  closedAt: string;
  closedBy?: string;
  expectedCash: number;
  countedCash: number;
  difference: number;
  salesTotal: number;
  expensesTotal: number;
  paymentsTotal: number;
  purchasesCashTotal: number;
  cashInTotal: number;
  cashOutTotal: number;
  depositRefundTotal: number;
  /** Acomptes de livraison encaissés (net des remboursements) */
  deliveryPrepaymentsTotal?: number;
  /** Encaissements nets de la journée par mode non espèces (Wave, Orange Money…) */
  methodTotals?: MethodTotal[];
  note?: string;
}

export interface PurchaseItem {
  id?: number;
  purchaseId: number;
  productId: number;
  qty: number;
  unitCost: number;
  /** Bouteilles vides reprises par le fournisseur lors de la livraison */
  emptiesReturned: number;
}

export interface Sale {
  id?: number;
  /** Mode d'encaissement quand la vente est payée (absent = espèces) */
  paymentMethod?: string;
  paymentRef?: string;
  /** Numéro de document, ex. « VTE-2026-0001 » */
  number?: string;
  date: string;
  mode: SaleMode;
  /** Espèces (défaut) ou à crédit. Absent sur les anciennes ventes = espèces. */
  paymentMode?: PaymentMode;
  customer?: string;
  customerId?: number;
  /** Montant du gaz uniquement (chiffre d'affaires) */
  gasTotal: number;
  /** Montant des consignes encaissées (dette envers le client) */
  depositTotal: number;
  /** Frais de livraison facturés (hors gaz) */
  deliveryFee?: number;
  /** Livraison d'origine, si la vente a été finalisée lors d'une tournée */
  deliveryId?: number;
  /** Total de la vente = gaz + consignes + livraison */
  total: number;
  /** Coût d'achat des bouteilles vendues */
  costTotal: number;
  notes?: string;
  createdBy?: string;
  createdAt: string;
  /** Annulation tracée : une écriture financière n'est jamais supprimée */
  voidedAt?: string;
  voidedBy?: string;
  voidReason?: string;
  /** Auteur par identifiant : survit au renommage du compte */
  createdById?: number;
}

export interface SaleItem {
  id?: number;
  saleId: number;
  productId: number;
  qty: number;
  unitPrice: number;
  unitDeposit: number;
  unitCost: number;
  /** Tarif appliqué : détail, gros ou prix négocié */
  priceTier?: PriceTier;
}

export interface Expense {
  id?: number;
  date: string;
  category: string;
  amount: number;
  note?: string;
  /** Charge reconnue à crédit : liée à la dette qui l'a engendrée (aucune sortie de caisse) */
  obligationId?: number;
  createdBy?: string;
  createdAt: string;
  /** Annulation tracée : une écriture financière n'est jamais supprimée */
  voidedAt?: string;
  voidedBy?: string;
  voidReason?: string;
}

/** Reprise d'une bouteille vide au client, avec remboursement de la consigne. */
export interface EmptyReturn {
  id?: number;
  date: string;
  productId: number;
  qty: number;
  depositRefund: number;
  customer?: string;
  customerId?: number;
  createdBy?: string;
  createdAt: string;
  /** Annulation tracée : une écriture financière n'est jamais supprimée */
  voidedAt?: string;
  voidedBy?: string;
  voidReason?: string;
}

export interface StockAdjustment {
  id?: number;
  date: string;
  productId: number;
  fullDelta: number;
  emptyDelta: number;
  reason: string;
  /** Dépôt ajusté (absent sur les données antérieures au multi-dépôts) */
  warehouseId?: number;
  createdBy?: string;
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/*                            Inventaire tournant                             */
/* -------------------------------------------------------------------------- */

export type InventoryStatus = 'draft' | 'closed';

/** Ligne de comptage figée : théorique, compté et valorisation de l'écart. */
export interface InventoryLine {
  productId: number;
  productName: string;
  brandName: string;
  expectedFull: number;
  expectedEmpty: number;
  /** Quantité comptée ; absente tant que la ligne n'a pas été comptée (B25). */
  countedFull?: number;
  countedEmpty?: number;
  /**
   * Dernier mouvement de stock existant quand la ligne a été comptée (M3). À la clôture, les
   * mouvements postérieurs (ventes entre le comptage et la clôture) sont conservés : l'écart est
   * calculé sur le théorique **au moment du comptage**, pas à la clôture.
   */
  countedAtMovementId?: number;
  /** Prix d'achat de la recharge au moment du comptage */
  purchasePrice: number;
  /** Consigne unitaire au moment du comptage */
  depositPrice: number;
}

export interface Inventory {
  id?: number;
  /** Numéro de document, ex. « INV-2026-0001 » */
  number?: string;
  date: string;
  status: InventoryStatus;
  /** Dépôt compté (principal par défaut) */
  warehouseId?: number;
  lines: InventoryLine[];
  note?: string;
  createdBy?: string;
  createdAt: string;
  closedAt?: string;
  closedBy?: string;
}

/* -------------------------------------------------------------------------- */
/*                          Livraisons à domicile                             */
/* -------------------------------------------------------------------------- */

/** Créneau de livraison demandé par le client. */
export type DeliverySlot = 'any' | 'morning' | 'afternoon' | 'evening';

/** Cycle de vie d'une livraison. */
export type DeliveryStatus = 'pending' | 'delivered' | 'failed' | 'cancelled';

/** Moment où le client règle une livraison payée en espèces. */
export type DeliveryPaymentTiming = 'delivery' | 'order';

/** Ligne figée au moment de la commande (prix et consigne mémorisés). */
export interface DeliveryItem {
  productId: number;
  qty: number;
  unitPrice: number;
  unitDeposit: number;
  unitCost: number;
  /** Tarif appliqué : détail, gros ou prix négocié */
  priceTier?: PriceTier;
}

/**
 * Commande de livraison à domicile. Tant qu'elle est « pending », elle réserve
 * du stock mais ne crée ni vente, ni mouvement de stock, ni dette client.
 * La validation transforme la commande en vente réelle.
 */
export interface Delivery {
  id?: number;
  /** Numéro de document, ex. « LIV-2026-0001 » */
  number?: string;
  /** Date/heure prévue de livraison */
  date: string;
  slot?: DeliverySlot;
  status: DeliveryStatus;
  customerId?: number;
  customerName: string;
  /** Dépôt qui prépare et livre (réservation de stock) */
  warehouseId?: number;
  phone?: string;
  area?: string;
  address?: string;
  landmark?: string;
  note?: string;
  mode: SaleMode;
  paymentMode: PaymentMode;
  paymentTiming: DeliveryPaymentTiming;
  items: DeliveryItem[];
  /** Frais de livraison facturés */
  fee: number;
  /** Total attendu (articles + livraison) */
  total: number;
  driverId?: number;
  driverName?: string;
  saleId?: number;
  /** Montant déjà encaissé à la commande (espèces uniquement) */
  prepaid: number;
  /** Espèces remises par le client au livreur lors de la livraison */
  collectedCash?: number;
  deliveredAt?: string;
  deliveredBy?: string;
  settledAt?: string;
  settledBy?: string;
  failedReason?: string;
  createdBy?: string;
  createdAt: string;
}

/** Remise de caisse d'un livreur en fin de tournée. */
export interface DeliverySettlement {
  id?: number;
  date: string;
  driverId?: number;
  driverName: string;
  expected: number;
  counted: number;
  difference: number;
  /** Nombre de livraisons concernées */
  count: number;
  note?: string;
  createdBy?: string;
  createdAt: string;
}

/** Espèces détenues par un livreur, non encore remises au dépôt. */
export interface DriverCash {
  driverId?: number;
  driverName: string;
  count: number;
  amount: number;
}

export type StockMovementType =
  | 'purchase'
  | 'sale'
  | 'empty_return'
  | 'adjustment'
  | 'transfer_in'
  | 'transfer_out'
  | 'delete_sale'
  | 'delete_purchase'
  | 'delete_empty_return';

export interface StockMovement {
  id?: number;
  date: string;
  productId: number;
  fullDelta: number;
  emptyDelta: number;
  type: StockMovementType;
  /** Référence du document, ex : « sale:12 » */
  ref: string;
  note?: string;
  /** Dépôt concerné (absent sur les données antérieures au multi-dépôts) */
  warehouseId?: number;
  /** Nom de l'utilisateur qui a effectué le mouvement */
  createdBy?: string;
  createdAt: string;
}

export interface Warehouse {
  id?: number;
  name: string;
  address?: string;
  phone?: string;
  /** Dépôt principal : ne peut être ni supprimé ni désactivé. */
  isDefault?: boolean;
  active: boolean;
  note?: string;
  createdAt: string;
}

export interface TransferLine {
  productId: number;
  productName: string;
  /** Bouteilles pleines transférées */
  qty: number;
  /** Bouteilles vides transférées */
  emptyQty: number;
}

export interface Transfer {
  id?: number;
  /** Numéro de document, ex. « TRF-2026-0001 » */
  number?: string;
  date: string;
  fromWarehouseId: number;
  toWarehouseId: number;
  lines: TransferLine[];
  /** Annulation tracée : les mouvements inverses sont datés du jour. */
  voidedAt?: string;
  voidedBy?: string;
  note?: string;
  createdBy?: string;
  createdAt: string;
}

export type CashMovementType =
  | 'sale'
  | 'credit_payment'
  | 'purchase'
  | 'supplier_payment'
  | 'delivery_prepayment'
  | 'expense'
  | 'empty_return'
  | 'cash_in'
  | 'cash_out'
  | 'void';

/**
 * Mode d'encaissement configurable (espèces, Wave, Orange Money, MTN MoMo, Moov Money…).
 * Les espèces sont toujours présentes ; les autres s'activent dans les paramètres.
 */
export interface PaymentMethod {
  /** Code interne stable (jamais réutilisé) */
  code: string;
  label: string;
  enabled: boolean;
  /** Exiger la référence de transaction à l'encaissement */
  requireRef?: boolean;
}

export interface MethodTotal {
  code: string;
  label: string;
  amount: number;
}

export interface CashMovement {
  id?: number;
  /** Mode d'encaissement (absent = espèces). Seules les espèces forment la caisse comptée. */
  method?: string;
  /** Référence de transaction (mobile money) */
  reference?: string;
  date: string;
  type: CashMovementType;
  /** Montant signé : positif = encaissement, négatif = décaissement */
  amount: number;
  label: string;
  ref: string;
  createdBy?: string;
  createdAt: string;
  voidedAt?: string;
}

export interface Setting {
  key: string;
  value: string;
}

export interface StoreLabels {
  sale: string;
  sales: string;
  exchange: string;
  withBottle: string;
  purchase: string;
  purchases: string;
  delivery: string;
  deliveries: string;
  emptyReturn: string;
  emptyReturns: string;
  expense: string;
  expenses: string;
  creditPayment: string;
  creditPayments: string;
  cashIn: string;
  cashOut: string;
  /** Catégorie de dépense d'un manquant à la remise de caisse d'un livreur */
  driverShortfall: string;
  adjustment: string;
  cash: string;
  credit: string;
  deposit: string;
  purchasePrice: string;
  costPrice: string;
  reminder: string;
  reminders: string;
  commission: string;
  commissions: string;
  salesTarget: string;
  warehouse: string;
  warehouses: string;
  warehouseDefault: string;
  inventory: string;
  inventories: string;
  transfer: string;
  transfers: string;
  product: string;
  products: string;
  supplier: string;
  suppliers: string;
  customer: string;
  customers: string;
  walkInCustomer: string;
  bottle: string;
  bottles: string;
  fullBottle: string;
  fullBottles: string;
  emptyBottle: string;
  emptyBottles: string;
  /** Produit épuisé (étiquette d'une carte produit) */
  outOfStock: string;
  /** Produit entièrement réservé par des livraisons en attente */
  reserved: string;
  deliveryFee: string;
  unassigned: string;
  brand: string;
  brands: string;
  /** Mots courants du mode simple */
  simpleSell: string;
  simpleReceive: string;
  simpleCollect: string;
  simpleClose: string;
  owedToMe: string;
  moneyAvailable: string;
  moneyOut: string;
  salesGain: string;
  realGain: string;
}

export interface StoreSettings {
  storeName: string;
  ownerName: string;
  phone: string;
  address: string;
  /** Indicatif téléphonique utilisé pour les liens WhatsApp (ex. « 225 »). */
  phonePrefix: string;
  labels: StoreLabels;
  /** Catégories proposées pour les dépenses. */
  expenseCategories: string[];
  /** Motifs proposés pour les ajustements de stock. */
  adjustmentReasons: string[];
  /** Modes d'encaissement proposés (espèces toujours actif). */
  paymentMethods: PaymentMethod[];
  /** Verrouillage automatique après inactivité, en minutes (0 = jamais). */
  idleLockMinutes: number;
  /** Permet de vendre des accessoires (articles sans consigne ni vide). */
  accessoriesEnabled: boolean;
  /** Imprime le NIF / RCCM sur les reçus et factures. */
  showLegalIds: boolean;
  nif: string;
  rccm: string;
  /** Alerte au comptoir quand le prix saisi dépasse le prix officiel du produit. */
  officialPriceAlert: boolean;
  /** Rappel de sauvegarde après ce nombre de jours sans export (0 = pas de rappel). */
  backupReminderDays: number;
  /** Date de la dernière sauvegarde exportée (ISO), vide si jamais. */
  lastBackupAt: string;
  /** Propose d'envoyer le résumé de la journée par WhatsApp au propriétaire. */
  dailySummaryEnabled: boolean;
  /** Style du logo (bouteille) : pleine sur fond pétrole, inversée sur fond papier, ou au trait. */
  logoStyle: LogoStyle;
  /** Durée d'une période comptable de caisse (clôture, report, versement en banque). */
  cashPeriodMode: CashPeriodMode;
  /** Nombre de jours quand la période est « personnalisée ». */
  cashPeriodDays: number;
  /** Nom du compte bancaire proposé par défaut pour les versements. */
  bankAccountName: string;
  /** Accueil à quatre tuiles, mots courants, monnaie à rendre. */
  simpleMode: boolean;
  /** Lit les montants à voix haute (synthèse vocale de l'appareil). */
  voiceEnabled: boolean;
  /** Billets et pièces utilisés au comptoir et au comptage, séparés par des virgules. */
  cashDenominations: string;
  /** Plafond donné à un client créé par un vendeur (0 = pas de crédit sans accord). */
  newCustomerCreditLimit: number;
}

export type CashPeriodMode = 'week' | 'fortnight' | 'month' | 'custom';

export const CASH_PERIOD_MODES: { key: CashPeriodMode; label: string }[] = [
  { key: 'week', label: 'Semaine' },
  { key: 'fortnight', label: 'Quinzaine' },
  { key: 'month', label: 'Mois' },
  { key: 'custom', label: 'Personnalisée' },
];

/**
 * Période comptable de caisse clôturée : solde d'ouverture reporté, flux, comptage physique,
 * écart. Le comptage devient le solde d'ouverture de la période suivante.
 */
export interface CashPeriod {
  id?: number;
  /** Premier jour (YYYY-MM-DD) */
  start: string;
  /** Dernier jour inclus (YYYY-MM-DD) */
  end: string;
  closedAt: string;
  closedBy?: string;
  /** Espèces en caisse à l'ouverture (comptage de la période précédente) */
  openingCash: number;
  /** Entrées d'espèces de la période (hors versements en banque) */
  inflows: number;
  /** Sorties d'espèces de la période (hors versements en banque) */
  outflows: number;
  /** Espèces versées en banque pendant la période (net des retraits) */
  bankDeposited: number;
  expectedCash: number;
  countedCash: number;
  difference: number;
  methodTotals?: MethodTotal[];
  note?: string;
}

export type ObligationKind = 'debt' | 'receivable';
/** Origine : frais à payer plus tard, argent emprunté, avance consentie, autre. */
export type ObligationNature = 'charge' | 'loan' | 'advance' | 'other';

/**
 * Dette (je dois) ou créance (on me doit) hors clients et fournisseurs : salaire dû, loyer ou facture
 * à payer, avance au personnel, prêt… Elle n'agit sur aucun portefeuille tant qu'elle n'est pas réglée.
 */
export interface Obligation {
  id?: number;
  kind: ObligationKind;
  nature: ObligationNature;
  /** Personne ou organisme concerné (employé, bailleur, société d'électricité…) */
  partyName: string;
  /** Raison : l'action qui a engendré la dette ou la créance */
  motive: string;
  amount: number;
  date: string;
  dueDate?: string;
  /** Catégorie de dépense reconnue quand une dette correspond à une charge */
  category?: string;
  expenseId?: number;
  createdBy?: string;
  createdAt: string;
  voidedAt?: string;
  voidedBy?: string;
  voidReason?: string;
}

/** Remboursement d'une dette ou encaissement d'une créance, par un portefeuille. */
export interface ObligationPayment {
  id?: number;
  obligationId: number;
  date: string;
  amount: number;
  /** Portefeuille concerné (absent = espèces) */
  method?: string;
  reference?: string;
  note?: string;
  createdBy?: string;
  createdAt: string;
  voidedAt?: string;
  voidedBy?: string;
  voidReason?: string;
}

export type BankEntryKind = 'deposit' | 'withdrawal';

/** Versement des espèces en banque (ou retrait de la banque vers la caisse). */
export interface BankEntry {
  id?: number;
  date: string;
  kind: BankEntryKind;
  /** Montant positif ; le sens est donné par `kind` */
  amount: number;
  /** Compte ou établissement (texte libre) */
  account: string;
  /** Numéro de bordereau / référence */
  reference?: string;
  note?: string;
  createdBy?: string;
  createdAt: string;
  voidedAt?: string;
  voidedBy?: string;
  voidReason?: string;
}

export type LogoStyle = 'plein' | 'inverse' | 'trait';

export const LOGO_STYLES: LogoStyle[] = ['plein', 'inverse', 'trait'];

export interface SaleLineInput {
  productId: number;
  qty: number;
  /**
   * Échange : produit (marque) du vide rapporté par le client, s'il diffère de la
   * bouteille remise. Absent = même produit.
   */
  returnedProductId?: number;
  /** Prix unitaire convenu (sinon calculé selon le tarif du client et la quantité) */
  unitPrice?: number;
  /** Tarif appliqué : évite de marquer « personnalisé » un prix simplement recopié. */
  priceTier?: PriceTier;
}

/**
 * Échange de marque : le client a rapporté un vide d'une autre marque que celle remise.
 * Ce n'est pas un crédit : on suit seulement qui a changé de marque, pour rétablir
 * (lui rendre sa marque au rechargement suivant).
 */
export interface BrandSwap {
  id?: number;
  date: string;
  saleId: number;
  customerId?: number;
  customerName?: string;
  /** Produit (marque) du plein remis au client. */
  givenProductId: number;
  /** Produit (marque) du vide rapporté, c'est-à-dire la marque d'origine du client. */
  receivedProductId: number;
  qty: number;
  /** Quantité déjà rétablie (marque d'origine rendue). */
  settledQty: number;
  /** Rétablissements automatiques, par vente (annulables avec la vente). */
  settlements?: { saleId: number; qty: number }[];
  /** Clôturé à la main sans vente (motif obligatoire). */
  closedAt?: string;
  closedBy?: string;
  closeReason?: string;
  voidedAt?: string;
}

export interface BrandSwapRow extends BrandSwap {
  customerLabel: string;
  givenLabel: string;
  receivedLabel: string;
  open: number;
}

export interface PurchaseLineInput {
  productId: number;
  qty: number;
  unitCost: number;
  emptiesReturned: number;
}

export interface MovementView extends StockMovement {
  productName: string;
  brandName: string;
}

/** Créances d'un client réparties par ancienneté. */
export interface CustomerAging {
  current: number;
  d31: number;
  d61: number;
  d90: number;
  total: number;
}

/** Bouteilles et consignes détenues par un client, par produit. */
export interface CustomerHoldingRow {
  productId: number;
  productName: string;
  qty: number;
  depositValue: number;
  /** Date de la plus ancienne bouteille encore détenue */
  oldestDate?: string;
  /** Ancienneté de la plus ancienne bouteille, en jours */
  days?: number;
}

export interface CustomerHoldings {
  rows: CustomerHoldingRow[];
  bottles: number;
  depositValue: number;
  oldestDate?: string;
  oldestDays?: number;
}

export type ReminderChannel = 'whatsapp' | 'sms' | 'call' | 'visit';

/** Trace d'une relance de crédit auprès d'un client. */
export interface CreditReminder {
  id?: number;
  customerId: number;
  /** Nom figé au moment de la relance */
  customerName: string;
  date: string;
  channel: ReminderChannel;
  /** Dette du client au moment de la relance */
  amount: number;
  /** Promesse de paiement éventuelle */
  promisedDate?: string;
  note?: string;
  createdBy?: string;
  createdAt: string;
}

/** Ligne de l'échéancier de recouvrement. */
export interface RecoveryRow {
  customerId: number;
  name: string;
  phone?: string;
  balance: number;
  creditLimit?: number;
  creditDays?: number;
  aging: CustomerAging;
  /** Jours écoulés depuis la plus ancienne dette non réglée */
  daysSinceOldestDebt?: number;
  /** Jours de retard (0 = pas encore échu) */
  overdueDays: number;
  /** Jours restants avant l'échéance (0 si déjà en retard) */
  dueInDays: number;
  lastReminder?: CreditReminder;
  reminderCount: number;
  /** Promesse de paiement encore valable */
  promisedDate?: string;
  holdingBottles: number;
  holdingValue: number;
  holdingDays?: number;
}

/** Consigne détenue au-delà du seuil d'alerte. */
export interface DepositAlertRow {
  customerId: number;
  name: string;
  phone?: string;
  bottles: number;
  depositValue: number;
  oldestDate: string;
  days: number;
}

/** Commission versée à un membre de l'équipe pour un mois donné. */
export interface CommissionPayment {
  id?: number;
  date: string;
  userId: number;
  /** Nom figé au moment du versement */
  userName: string;
  /** Mois de référence, format AAAA-MM */
  period: string;
  amount: number;
  note?: string;
  createdBy?: string;
  createdAt: string;
  /** Annulation tracée : une écriture financière n'est jamais supprimée */
  voidedAt?: string;
  voidedBy?: string;
  voidReason?: string;
}

/** Performance commerciale d'un utilisateur sur un mois. */
export interface SellerPerformance {
  userId: number;
  name: string;
  role: UserRole;
  active: boolean;
  salesTarget?: number;
  commissionRate?: number;
  salesCount: number;
  revenue: number;
  margin: number;
  commissionDue: number;
  paid: number;
  remaining: number;
  /** Versé en trop après annulation d'une vente : à régulariser */
  overpaid: number;
  /** Mois figé : chiffre d'affaires et taux ne bougent plus */
  frozen?: boolean;
  /** Avancement vers l'objectif (0–100, plafonné pour l'affichage) */
  progress: number;
}

export interface SupplierBalance {
  supplierId: number;
  supplierName: string;
  /** Achats à crédit fournisseur (dette) */
  creditPurchases: number;
  /** Règlements déjà effectués */
  paid: number;
  /** Reste dû au fournisseur */
  balance: number;
}

/* ------------------------------ Journal d'audit ----------------------------- */

export type AuditAction =
  | 'void'
  | 'reopen_day'
  | 'close_period'
  | 'reopen_period'
  | 'import'
  | 'reset'
  | 'brand_swap_close'
  | 'anonymous_refund'
  | 'commission_freeze'
  | 'commission_unfreeze'
  | 'price_change'
  | 'access_change'
  | 'pin_change'
  | 'export';

/** Journal en ajout seul : aucune fonction ne le modifie ni ne le supprime. */
export interface AuditEntry {
  id?: number;
  at: string;
  userId?: number;
  userName?: string;
  action: AuditAction;
  /** Type de document : sale, purchase, expense… */
  entity: string;
  entityId?: number;
  ref?: string;
  reason?: string;
  summary: string;
}
