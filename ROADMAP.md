# GazPro — Feuille de route produit

> Mémoire durable du projet. Toute évolution doit rester **hors ligne d'abord**, **mobile + PC**,
> en **français**, avec un **vocabulaire métier entièrement personnalisable** (aucun libellé
> d'action commerciale codé en dur dans l'interface).

## Positionnement

GazPro est un logiciel de gestion de dépôt de gaz : stock de bouteilles pleines et vides,
consignes, ventes comptant/crédit, encaissements, approvisionnements fournisseurs, dépenses,
caisse, marges et sauvegarde locale. Les données vivent dans IndexedDB ; l'application fonctionne
sans réseau et s'installe comme PWA (mobile et PC).

### Rôles

| Rôle | Portée |
| --- | --- |
| Administrateur | Tout, y compris utilisateurs, sauvegardes et paramètres sensibles |
| Propriétaire | Pilotage complet du dépôt, sans administration technique |
| Gérant | Opérations quotidiennes, crédit, caisse, approvisionnements |
| Vendeur | Ventes, encaissements, consultation du stock |
| Livreur | Uniquement ses livraisons du jour : feuille de route, appel client, validation, reprise des vides. Ni caisse, ni crédit, ni stock global |

Chaque écriture porte le nom de son auteur (`createdBy`) et apparaît nominativement dans le
journal.

## Diagnostic (analyse comparative)

Les logiciels du secteur (GBS, JGasFlow, Gasflow.pk, Mashqi, Irsaal, CTMS, GasApp, Cargas,
Bottle) couvrent généralement : stock pleins/vides, consignes, ventes, crédit simple, tournées
de livraison, comptabilité de base. Les manques récurrents observés — et donc les opportunités
de différenciation de GazPro — sont :

1. **Crédit client** limité à un solde global, sans plafond, sans échéance, sans balance âgée.
2. **Consignes** non rattachées nominativement au client (impossible de savoir qui détient quoi).
3. **Fournisseurs** suivis en achats, rarement en **compte courant** (dette, règlements, relevé).
4. **Documents** sans numérotation continue, sans facture A4 ni partage mobile.
5. **Caisse** rarement clôturée par journée, sans verrouillage des écritures passées.
6. **Exports** absents ou limités, ce qui bloque le comptable et l'analyse.
7. **Alertes stock** informatives plutôt qu'actionnables (quantité à recommander).

## Lots

### P0 — Socle professionnel (livré)

| # | Chantier | Contenu | État |
| --- | --- | --- | --- |
| P0.1 | Crédit encadré | Plafond et délai par client, blocage/alerte à la vente, balance âgée 0-30 / 31-60 / 61-90 / +90 j | Fait |
| P0.2 | Relevé bouteilles & consignes | Agrégation ventes avec consigne − reprises de vides, relevé imprimable par client | Fait |
| P0.3 | Compte fournisseur | Achats à crédit, règlements, solde dû et historique des règlements | Fait |
| P0.4 | Documents | Numérotation `VTE-AAAA-NNNN` / `ACH-AAAA-NNNN`, facture A4, partage WhatsApp | Fait |
| P0.5 | Clôture de caisse | Journal de caisse par journée, comptage, écart, verrouillage des journées closes | Fait |
| P0.6 | Exports | CSV/Excel : ventes, stock, encours clients, dépenses, marges | Fait |
| P0.7 | Alertes stock | Seuil de réapprovisionnement, quantité à recommander, action directe | Fait |

### P1 — Pilotage commercial

#### P1.1 — Livraisons & tournées (livré)

| # | Chantier | Contenu | État |
| --- | --- | --- | --- |
| P1.1.1 | Commande de livraison | Canal « Livraison » à la vente : client livrable (quartier, adresse, repère), créneau, frais, note livreur, paiement à la commande ou à la livraison | Fait |
| P1.1.2 | Réservation de stock | Une commande en attente réserve les bouteilles sans créer de vente, mouvement ni dette ; la vente réelle n'existe qu'à la validation | Fait |
| P1.1.3 | Validation livreur | `validateDelivery` crée la vente numérotée (`VTE-`), mouvements de stock, encaissement ou crédit ; idempotent, refus si journée clôturée | Fait |
| P1.1.4 | Tournées par quartier | Page Tournées : KPI, regroupement par quartier, affectation d'un livreur, appels/WhatsApp, livrée / absent / annulée | Fait |
| P1.1.5 | Feuille de route | Document A4 imprimable et message WhatsApp : ordre de passage, vides à reprendre, total à encaisser | Fait |
| P1.1.6 | Caisse livreur | Suivi des espèces en poche, remise au dépôt avec écart justifié, historique des remises | Fait |
| P1.1.7 | Rôle livreur | Accès restreint à ses propres livraisons, atterrissage direct sur la tournée | Fait |

#### P1.2 — Relances de crédit & consignes (livré)

| # | Chantier | Contenu | État |
| --- | --- | --- | --- |
| P1.2.1 | Échéancier de recouvrement | Onglet « Recouvrement » : dette la plus ancienne + délai client, retard en jours, ancienneté (0-30 / 31+), tri par urgence | Fait |
| P1.2.2 | Relances tracées | Relance WhatsApp / SMS / appel / visite, message pré-rempli modifiable, promesse de paiement, note, auteur et historique | Fait |
| P1.2.3 | Promesses & priorités | Filtres « À relancer » / « Débiteurs » / « Promesses » ; une promesse valide sort le client des priorités | Fait |
| P1.2.4 | Consignes anciennes | Bouteilles détenues depuis plus de 60 jours : client, quantité, valeur, ancienneté, relance WhatsApp | Fait |
| P1.2.5 | Rattachement des consignes | Une vente avec consigne comptant est rattachée au client (id ou nom reconnu) pour suivre les bouteilles détenues | Fait |
| P1.2.6 | Encaissement direct | Règlement de crédit depuis l'échéancier (versement partiel, tout régler, reste dû) | Fait |

#### P1.3 — Objectifs de vente & commissions (livré)

| # | Chantier | Contenu | État |
| --- | --- | --- | --- |
| P1.3.1 | Objectifs par personne | Objectif mensuel de chiffre d'affaires (FCFA) et taux de commission (% du CA) sur chaque compte, modifiables dans Paramètres | Fait |
| P1.3.2 | Page Équipe | KPI CA/objectif/commissions dues/versées, sélecteur de mois, progression par membre, badges « objectif atteint » et « soldé » | Fait |
| P1.3.3 | Calcul des commissions | Ventes attribuées au **nom** du compte qui les a enregistrées ; commission = CA × taux, arrondie au franc | Fait |
| P1.3.4 | Versements tracés | Acompte ou solde depuis la page Équipe : store `commissionPayments`, sortie de caisse (`expense`, réf. `commission:<id>`), journal avec auteur, mois de référence et note | Fait |
| P1.3.5 | Contrôles | Noms d'utilisateurs uniques (création/renommage), surpaiement refusé, versement impossible si journée clôturée, suppression d'un versement seulement si journée ouverte | Fait |
| P1.3.6 | Comptabilité | KPI « Commissions versées », ligne de flux de caisse, dépenses par poste, résultat net déduit, entrée de journal supprimable | Fait |
| P1.3.7 | Tableau de bord vendeur | Carte « Mon objectif » pour l'utilisateur connecté : CA du mois, progression, commission due et reste à verser | Fait |

#### P1.4 — Prix par client & tarifs dégressifs (livré)

| # | Chantier | Contenu | État |
| --- | --- | --- | --- |
| P1.4.1 | Prix de gros au catalogue | Chaque produit porte un prix de gros optionnel et un seuil de quantité (0 = réservé aux clients grossistes) ; marge de gros affichée dans Paramètres | Fait |
| P1.4.2 | Tarif du client | Fiche client : « Détail » ou « Gros / revendeur », badge « Tarif gros » dans la liste et rappel dans le modal de prix | Fait |
| P1.4.3 | Prix négociés | Modale « Prix négociés » par client et produit (store `customerPrices`, index unique `[customerId+productId]`), recherche, retour aux tarifs standard | Fait |
| P1.4.4 | Règle de prix | Ordre d'application : prix négocié → tarif de gros (niveau client ou quantité atteinte) → tarif détail ; tracé par ligne (`priceTier`) | Fait |
| P1.4.5 | Vente & livraison | Prix recalculé en direct dans le panier et la grille produits (badges « gros » / « négocié »), figé à la commande et à la validation de livraison, reçu et journal cohérents | Fait |
| P1.4.6 | Saisie libre du client | Un nom saisi au comptoir qui correspond à une fiche applique automatiquement ses tarifs et sa consigne | Fait |
| P1.4.7 | Sauvegarde | Version 7 : export/import/purge de `customerPrices` | Fait |

#### P1.5 — Inventaire tournant (livré)

| # | Chantier | Contenu | État |
| --- | --- | --- | --- |
| P1.5.1 | Feuille d'inventaire | Store `inventories` (DB v8), numéro `INV-AAAA-0001`, photographie du stock théorique de chaque produit actif au moment de l'ouverture | Fait |
| P1.5.2 | Comptage guidé | Modale de comptage par produit (pleines / vides), recherche, enregistrement en brouillon reprenable, brouillon supprimable | Fait |
| P1.5.3 | Écarts valorisés | Calcul en direct des écarts (pleines au prix d'achat, vides à la consigne), compteur d'écarts et valorisation totale signée | Fait |
| P1.5.4 | Clôture motivée | À la clôture : théorique recalculé, un ajustement motivé (`adjustments`) et un mouvement `adjustment` par produit en écart, feuille figée avec auteur et date | Fait |
| P1.5.5 | Feuille imprimable | Document A4 : théorique, cases vierges à remplir au stylo, observations, signature du compteur ; quantités comptées et écarts affichés après clôture | Fait |
| P1.5.6 | Page Inventaire | KPI (brouillons, clôturés, écart du dernier, produits suivis), historique, accès depuis le Stock, droit `stock.adjust` | Fait |
| P1.5.7 | Sauvegarde | Version 8 : export/import/purge de `inventories` | Fait |

#### P1.6 — Multi-dépôts & transferts (livré)

| # | Chantier | Contenu | État |
| --- | --- | --- | --- |
| P1.6.1 | Dépôts | Store `warehouses`, dépôt principal indélébile, création/renommage/désactivation, adresse, téléphone, note ; dépôt actif mémorisé dans `settings.activeWarehouseId` | Fait |
| P1.6.2 | Stock par dépôt | `stockMovements.warehouseId` : chaque vente, achat, reprise, ajustement, inventaire et livraison est rattaché au dépôt qui l'a produit ; `loadStock(warehouseId)` | Fait |
| P1.6.3 | Transferts | Deux mouvements symétriques par ligne (`transfer_out` / `transfer_in`), numéro `TRF-AAAA-0001`, contrôle des quantités disponibles, stock global inchangé | Fait |
| P1.6.4 | Annulation | Un transfert du jour peut être annulé : ses mouvements sont supprimés et le stock restauré | Fait |
| P1.6.5 | Page Dépôts | KPI (dépôts, pleines/vides totaux, dépôt actif), liste des points de stock, badge principal/actif, transferts récents, activation, suppression protégée | Fait |
| P1.6.6 | Migration | DB v9 : création du dépôt principal, rattachement de tout l'historique (mouvements, ajustements, inventaires) et initialisation du dépôt actif | Fait |
| P1.6.7 | Sauvegarde | Version 9 : export/import/purge de `warehouses` et `transfers` | Fait |

Reste à faire sur P1 :

- Aucun chantier bloquant : la phase P1 est complète.

### P2 — Croissance & intégrations

- Synchronisation optionnelle multi-appareils (le local reste la référence).
- Intégrations mobile money (Orange Money, MTN MoMo, Wave) et rapprochement.
- Application livreur dédiée (hors ligne, synchronisation différée).
- ~~Tableaux de bord avancés~~ : **livré** (page Analyses : marge par produit, rotation et jours de couverture, saisonnalité mensuelle, jours forts). Depuis le 25 déc. 2026 : choix du dépôt, marque affichée, cadence calculée depuis le début de l’activité, réservations déduites de la couverture, invendus listés, accessoires hors des graphiques de bouteilles, jours forts en moyenne. Périodes : aujourd’hui, 7 jours, 30 jours, ce mois, tout, ou dates au choix.
- ~~Gestion des bouteilles par numéro de série~~ : **abandonné** (les bouteilles du dépôt n'ont pas de numéro de série).

## Améliorations transverses

- **Vocabulaire** : 49 termes éditables dans Paramètres (vente, achat, livraison, dépôt,
  inventaire, transfert, produit, fournisseur, client, bouteille pleine/vide, etc.), propagés
  partout (pages, navigation, reçus, historique, messages, démo, rôles, erreurs métier). Les
  codes internes restent stables.
- **Design (refonte 17 déc.)** : identité éditoriale de carnet de dépôt, loin des gabarits
  SaaS génériques — papier chaud `#f1eee7` avec grain discret, surfaces ivoire `#fdfbf6`,
  encre bleu pétrole `#16262a`/`#305158`, ocre brûlé `#b9762e` pour les accents et alertes,
  rouge uniquement pour le destructif. Titres et chiffres clés en Newsreader (empattements),
  texte courant en Instrument Sans, badges en petites capitales, filets d'accent sur les
  cartes de synthèse, barre latérale encre, écran de connexion en deux volets. Rayons 4–6 px,
  ombres quasi nulles. Les composants partagés (`Stat`, `PageHeader`, `CardHeader`, `Badge`,
  `EmptyState`, `Modal`) portent ce langage sur toutes les pages PC et mobile.
- **Performance** : découpage des routes (`React.lazy` + `Suspense`), build ≈ 450 kB (139 kB gzip).
- **Robustesse** : transactions Dexie systématiques, verrouillage des journées clôturées,
  sauvegarde JSON versionnée (v9) incluant livraisons, remises de caisse, relances de crédit,
  versements de commissions, prix négociés par client, inventaires, dépôts et transferts. Le
  journal distingue l'impact réel sur la
  caisse : une vente ou un achat à crédit s'affiche « hors caisse » et n'entre pas dans le total du
  jour.
- **Piège Dexie** : `assertDayOpen` lit `dayClosures` ; il doit être appelé **avant** d'ouvrir
  la transaction, jamais à l'intérieur (sinon `NotFoundError: object store was not found`).
- **Accessibilité** : cibles tactiles ≥ 32 px, contrastes vérifiés, libellés explicites.

## Règles d'implémentation

- Aucun libellé métier en dur : passer par `settings.labels` (`useSettings()` ou paramètre
  `labels` des fonctions DB).
- Toute écriture financière met à jour la caisse **et** le journal dans la même transaction.
- Toute écriture datée vérifie que la journée n'est pas clôturée (`assertDayOpen`).
- Les nouveaux stores sont ajoutés à la sauvegarde/restauration et à la purge.
- Une commande de livraison ne touche ni stock, ni caisse, ni crédit : elle **réserve**. Seule la
  validation crée la vente, via `saveSale` (avec `excludeDeliveryId` pour ne pas déduire deux fois).
- Un encaissement à la livraison passe par la caisse livreur (`deliverySettlements`) et n'entre en
  caisse dépôt qu'à la remise ; un acompte à la commande est un mouvement `delivery_prepayment`.
- Le prix d'une ligne suit l'ordre **prix négocié → tarif de gros (niveau client ou quantité) →
  tarif détail** (`priceFor`) ; un prix transmis par l'interface reste prioritaire. Le tarif retenu
  est stocké sur la ligne de vente/livraison (`priceTier`) pour ne jamais recalculer un historique
  avec un tarif modifié plus tard.
- Les ventes sont attribuées au **nom** du compte (`sale.createdBy`) : les noms d'utilisateurs sont
  donc uniques (insensible à la casse). Un versement de commission est un store
  `commissionPayments` + un mouvement `expense` (`ref: commission:<id>`) pour la caisse et la
  clôture ; il est plafonné au reste dû du mois.
- Les montants sont arrondis en FCFA entiers à l'affichage ; les calculs restent en nombres.
- Un inventaire est une **photo** : le théorique est figé à l'ouverture pour la feuille papier mais
  recalculé à la clôture (les ventes du jour comptent). La clôture écrit un ajustement et un
  mouvement par produit en écart ; elle n'écrase jamais un inventaire déjà clôturé.
- Chaque mouvement de stock porte un `warehouseId`. Un transfert déplace le stock entre dépôts via
  deux mouvements symétriques et ne modifie jamais le total du magasin. Le dépôt principal ne peut
  être ni désactivé ni supprimé ; un dépôt qui porte de l'historique de stock ne peut pas être
  supprimé.
- Le code PIN est haché en PBKDF2-SHA256 (sel aléatoire, 210 000 itérations) ; les anciens hachages
  SHA-256 sont migrés silencieusement à la première connexion réussie. Cinq échecs verrouillent la
  connexion 60 secondes. Une session locale expire après 12 heures.
- L'import d'une sauvegarde est validé (application, version, présence et type de chaque section)
  avant toute écriture ; une sauvegarde d'une version plus récente est refusée.

## Vérifications (11 décembre 2026)

- Vente comptant : numéro `VTE-2026-0001`, reçu ticket/A4, WhatsApp, journal « par admin ».
- Achat à crédit : numéro `ACH-2026-0001`, badge « À crédit », compte fournisseur créditeur,
  règlement partiel, solde recalculé en direct, journal « par admin ».
- Crédit : plafond client affiché (reste disponible, délai), vente à crédit refusée si journée close.
- Journal : vente/achat à crédit marqués « hors caisse » et exclus du total de flux net.
- Clôture : théorique/compté, écart, verrouillage des saisies, réouverture confirmée.
- Exports CSV : génération du fichier stock, toast de confirmation, zéro erreur console.
- Relevé client : balance âgée, bouteilles & consigne, historique crédit, impression et WhatsApp.
- Démo : 7 jours d'activité, achats à crédit, règlement fournisseur partiel, plafonds clients.
- Build : `tsc --noEmit` + `vite build` OK, 36 entrées précachées, aucune erreur console.

## Vérifications (13 décembre 2026 — livraisons)

- Commande cash « à la livraison » : créée en `pending`, stock affiché comme réservé, aucune vente
  au journal avant validation.
- Validation : vente `VTE-2026-0001` créée, stock décrémenté, 13 000 FCFA crédités à la caisse
  livreur (la caisse dépôt reste intacte tant que les espèces ne sont pas remises).
- Commande « à la commande » : acompte `delivery_prepayment` au journal, caisse dépôt créditée,
  impact caisse de la vente prépayée = 0.
- Remise de caisse : attendu 13 000, compté 12 500, écart −500, livraisons soldées, entrée de
  caisse « Remise livreur » (+12 500) au journal, espèces à remettre remises à zéro, historique
  de remise affiché. Une vente issue d’une livraison ne peut pas être supprimée depuis le journal.
- Feuille de route : impression/sélection livreur, regroupement par quartier, total à encaisser,
  rappel des espèces détenues.
- Rôle livreur : connexion PIN, atterrissage sur « Mes livraisons », seulement ses tournées,
  validation et encaissement possible, pas de dashboard/clients/stock/comptabilité (tout accès
  direct est redirigé) ; aucun débordement horizontal à 583 px.
- Sauvegarde v4 : export `gazpro-sauvegarde-2026-12-13.json` (version 4, 5 livraisons,
  1 remise), réimport complet sans perte, session et données intactes.
- Démo : tournée du jour (3 à livrer, 2 livrées dont une de la veille), livreur `Idriss K.`
 , acompte à la commande, 18 500 FCFA en caisse livreur à remettre.
- Build : `tsc --noEmit` + `vite build` OK, 40 entrées précachées, aucune erreur console.

## Vérifications (13 décembre 2026 — relances & consignes)

- Onglet « Recouvrement & relances » dans Clients : KPI encours en retard, relances du mois,
  promesses en cours ; échéancier trié (retard, dette la plus ancienne + délai client).
- Relance WhatsApp : message pré-rempli (solde, retard, signature du dépôt), lien
  `wa.me/225…` correct, promesse datée (16 déc.), note, historique « par admin ».
- Une promesse valide retire le client des priorités ; le filtre « Promesses » le retrouve.
- Encaissement depuis l'échéancier : dette soldée (47 800 → 44 200), promesse close, KPI à jour.
- Consignes anciennes : vente avec consigne de 80 jours détectée (2 bouteilles, 12 000 FCFA,
  « depuis le 24 sept. »), message WhatsApp de rappel généré.
- Rattachement : une vente avec consigne payée comptant est désormais liée au client (id ou nom
  reconnu, liste de suggestions) ; les anciennes ventes sans id sont rapprochées par nom.
- Sauvegarde v5 : export/réimport (version 5, relances incluses) sans perte — 67 ventes,
  5 livraisons, relances restaurées, zéro erreur console.
- Démo : 3 relances (WhatsApp/appel/visite) dont une promesse, 1 consigne de 80 jours.
- Responsive : aucun débordement à 383 px, en-têtes empilés, montants et boutons lisibles.
- Build : `tsc --noEmit` + `vite build` OK, aucune erreur console.

## Vérifications (14 décembre 2026 — objectifs & commissions)

- Page « Équipe & commissions » : objectif global 1 500 000 FCFA, CA de la vendeuse 891 500 FCFA
  (59 %), commission due 26 745 FCFA (3 %), acompte de 13 500 déjà versé, reste 13 245.
- Versement depuis la page : 13 245 FCFA, caisse débitée, totaux soldés, historique daté et auteur
  (« par admin »), note conservée.
- Journal & comptabilité : deux entrées « Commission — Nadia S. » (mois 2026-12) ; KPI
  « Commissions versées » 26 745 FCFA ; ligne de flux de caisse dédiée ; dépenses par poste et
  résultat net recalculés (113 255 FCFA) ; aucune erreur console.
- Suppression d'un versement : confirmation, caisse restaurée, reste à verser recalculé,
  « Versement supprimé ».
- Paramètres : objectif et taux affichés sur la fiche utilisateur, modifiables via le modal ;
  création d'un doublon de nom (insensible à la casse) refusée avec message explicite.
- Tableau de bord : carte « Mon objectif » (progression, commission due, reste) affichée pour un
  compte doté d'un objectif ; absente pour les comptes non configurés.
- Sauvegarde v6 : export `gazpro-sauvegarde-2026-12-14.json` (version 6, 1 versement de 13 500,
  objectif/taux de Nadia), réimport complet sans perte, zéro erreur console.
- Démo : vendeuse `Nadia S.` (objectif 1 500 000 FCFA, commission 3 %), ~40 % des ventes
  du mois à son nom, acompte de commission déjà versé.
- Responsive : 383 px, KPI en 2 colonnes, boutons et barre d'onglets utilisables.
- Build : `tsc --noEmit` + `vite build` OK, 43 entrées précachées, aucune erreur console.

## Vérifications (14 décembre 2026 — prix par client)

- Catalogue : prix de gros 10 800 FCFA et seuil 3 sur « 12,5 kg » PETRO IVOIRE ; les deux champs
  apparaissent dans la modale produit et la marge de gros est affichée sur la carte.
- Prix négocié : 11 000 FCFA sur la fiche Koffi pour ce produit ; le panier affiche
  « 11 000 FCFA l’unité · prix négocié », la vente `VTE-2026-0594` est enregistrée à 11 000 FCFA et
  le reçu porte le bon montant.
- Tarif de gros par quantité : 3 bouteilles → 10 800 FCFA l’unité (32 400 FCFA), badge « tarif gros ».
- Tarif de gros par niveau client : Mariam passée en « Gros / revendeur » (badge dans la liste),
  1 bouteille facturée 10 800 FCFA, soit une remise de 700 FCFA sans saisie manuelle.
- Livraison : commande LIV-2026-0038 totalisée 11 000 FCFA pour Koffi, validation → vente
  `VTE-2026-0596` à 11 000 FCFA, encaissement livreur et journal cohérents.
- Saisie libre : le nom « Koffi » tapé au comptoir rattache la fiche et applique ses tarifs ; un
  client de passage reste facturé au tarif standard.
- Sauvegarde v7 : export `gazpro-sauvegarde-2026-12-14.json` (version 7, 199 214 octets),
  réimport complet sans perte ; le prix négocié de Koffi est toujours appliqué après rechargement.
- Build : `tsc --noEmit` + `vite build` OK, 44 entrées précachées, aucune erreur console.

## Vérifications (15 décembre 2026 — inventaire tournant)

- Page Inventaire : état vide correct, accès depuis Stock, KPI brouillons/clôturés/écart/produits.
- Ouverture : « Nouvel inventaire » → `INV-2026-0001`, 5 produits actifs photographiés
  (46/21, 55/5, 43/18, 50/11 et 45/14 pleines/vides), aucun écart initial.
- Comptage : première ligne passée de 46 à 45 pleines → « 1 écart(s) » et `-10 000 FCFA`
  (valorisation au prix d'achat). « Enregistrer » conserve le brouillon ; la réouverture affiche 45.
- Clôture : confirmation explicite, message « Inventaire clôturé : 1 ajustement(s) enregistré(s) »,
  feuille marquée « Clôturé », écart du dernier `-10 000 FCFA`.
- Stock : la ligne passe à 45 pleines et le mouvement « Inventaire INV-2026-0001 » apparaît dans les
  derniers mouvements ; aucun mouvement pour les produits sans écart.
- Feuille de comptage : A4 avec théorique (239 pleines / 69 vides), cases à remplir, observations et
  signature ; après clôture, les quantités comptées et les écarts sont imprimés à la place des cases.
- Sauvegarde v8 : export `gazpro-sauvegarde-2026-12-15.json` (version 8, 204 712 octets,
  1 inventaire clôturé de 5 lignes, 1 prix négocié) ; réimport complet via Paramètres → l'inventaire
  `INV-2026-0001` et son écart de `-10 000 FCFA` sont conservés, zéro erreur console.
- Build : `tsc --noEmit` + `vite build` OK, 49 entrées précachées, aucune erreur console.

## Vérifications (16 décembre 2026 — audit sécurité, intégrité & personnalisation)

- **Authentification** : hachage PBKDF2-SHA256 (préfixe `pbkdf2$`, 210 000 itérations) vérifié ;
  les anciens PIN SHA-256 sont migrés à la connexion. Cinq codes erronés verrouillent le compte
  60 secondes, même avec le bon PIN. Une session datée de 13 heures est refusée et renvoie à
  l'écran de connexion ; une session fraîche est acceptée.
- **Sauvegarde** : cinq fichiers invalides (JSON illisible, autre application, version future,
  section manquante, section mal typée) sont refusés sans aucune écriture ; les comptages de
  toutes les tables restent identiques. Un export/import v9 complet restitue les mêmes volumes,
  le PIN administrateur et le dépôt actif.
- **Intégrité** : la suppression d'un client avec historique est bloquée avec message explicite ;
  le dépôt principal ne peut pas être désactivé ni supprimé ; la suppression d'un dépôt
  sans mouvement est possible après réactivation du dépôt principal.
- **Caisse livreur** : la remise est transactionnelle (mouvement de caisse, soldes des livraisons
  et en-tête de remise dans la même transaction). Un second appel immédiat est refusé, ce qui
  neutralise le double clic.
- **Prix** : une vente au tarif détail transmet `priceTier: 'retail'` et n'est plus marquée
  « personnalisé » ; le prix négocié, le tarif de gros et le tarif détail restent figés sur la
  ligne.
- **Références** : un produit est protégé s'il apparaît dans une vente, un achat, une livraison,
  un inventaire, une reprise, un ajustement, un transfert ou un prix négocié ; un fournisseur
  s'il a des produits, achats ou règlements.
- **Export CSV** : les valeurs commençant par `=`, `+`, `-`, `@`, tabulation ou retour chariot
  sont préfixées par une apostrophe (anti-injection de formules).
- **Réglages métier** : catégories de dépense, motifs d'ajustement et indicatif téléphonique
  modifiables ; les écrans Comptabilité, Stock et Relances les consomment.
- **Vocabulaire** : jeu d'essai `Bonbonne`, `Bonbonnes pleines/vides`, `Magasin`, `Mouvement`
  saisi en base : propagé sur Vente (« Choisissez les bonbonnes… »), Stock (« Bonbonnes vides »)
  et Dépôts (« Magasins & mouvements ») ; libellés restaurés ensuite.
- **Nettoyage P1.6** : vente de test de 11 500 FCFA, vente de 23 000 FCFA et transfert
  `TRF-2026-0001` supprimés, `Dépôt Test` supprimé, `Dépôt principal` réactivé ; aucun mouvement
  orphelin sur l'ancien dépôt secondaire.
- **PWA** : `registerType: 'prompt'` ; vérification automatique au démarrage et au retour sur
  l'écran, bandeau « Nouvelle version prête » avec **Recharger / Plus tard**, bouton
  **Vérifier les mises à jour** dans Paramètres → Application ; jamais de rechargement
  silencieux pendant une opération. Flux testé sur build de production (détection, bandeau,
  rechargement, données et session conservées).
- Build : `tsc --noEmit` + `vite build` OK, 50 entrées précachées, aucune erreur console.
