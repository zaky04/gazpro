# GazPro — Audit complet et plan de continuation

> Audit du 17 décembre 2026 (version complète, remplace la version précédente).
> Méthode : lecture du code, `tsc --noEmit` OK, `npm run build` OK (50 entrées précachées),
> `npm audit --omit=dev` = 0 vulnérabilité, un test ciblé sur le formatage des numéros WhatsApp.
> Rien n'a été exécuté dans un navigateur : les constats d'interface viennent de la lecture du code.

## 0. Périmètre réellement couvert (transparence)

Première version : lecture partielle, ce que j'avais écrit à tort comme « audit complet ». Cette version
a été reprise après votre remarque : **tout le code source a ensuite été lu**.

| Zone | Statut |
| --- | --- |
| `src/db/` : `db.ts` (3 255 lignes, schéma v1–v9 et migration comprises), `types.ts`, `seed.ts`, `demo.ts` | Lu en entier |
| `src/lib/` : `auth`, `auth-context`, `permissions`, `backup`, `report`, `exports`, `hooks`, `dates`, `reminders`, `format`, `constants`, `pwa`, `install`, `cx` | Lu en entier |
| `src/pages/` : `Dashboard`, `Sale`, `Customers`, `Deliveries`, `Stock`, `Warehouses`, `Inventory`, `Purchases`, `Accounting`, `Team`, `Settings` | Lu en entier |
| `src/components/` : `AuthGate`, `Layout`, `ui`, `Toast`, `UpdateBanner`, `Logo`, `CreditRecovery`, `CustomerModal`, `CustomerPricesModal`, `CustomerStatementModal`, `InventorySheetModal`, `PaymentModal`, `ReceiptModal`, `ReminderModal`, `RouteSheetModal`, `UserModal` | Lu en entier |
| `App.tsx`, `main.tsx`, `index.css`, `index.html`, `vite.config.ts`, `package.json`, `tsconfig.json`, `deploy.yml`, `scripts/make-icons.ps1`, `README.md`, `ROADMAP.md`, `CLAUDE.md`, `.gitignore` | Lu en entier |

**Exécuté** (sur une base IndexedDB simulée, `fake-indexeddb`, avec les vraies fonctions de `db.ts`) :
les scénarios du §3b. `npx tsc --noEmit` : propre. `npm run build` : OK (50 entrées précachées, 857,63 KiB).
`npm audit --omit=dev` : 0 vulnérabilité.

**Jamais fait** (limites réelles de cet audit) : aucun test dans un vrai navigateur ni sur un vrai téléphone ;
aucun test d'accessibilité, de charge (plusieurs milliers de ventes) ni d'impression ; les comportements de
`window.confirm` / `window.print` / `navigator.storage` en WebView ne sont pas vérifiés ; les interfaces sont
jugées à la lecture du code, pas à l'écran. Je n'ai pas non plus audité l'infrastructure GitHub (droits du dépôt,
secrets) au-delà du fichier de workflow.

## 1. Verdict d'ensemble

Bonne base pour une appli locale : stock en journal de mouvements, écritures financières
transactionnelles, prix figés sur les lignes, clôture de journée avec index unique, PIN en
PBKDF2 (210 000 itérations), pas de `innerHTML` / `eval`, exports CSV protégés contre l'injection
de formules, bouton d'enregistrement désactivé pendant l'envoi.

Trois problèmes de fond :

1. **L'intégrité financière repose sur des suppressions dures** (pas d'annulation traçable).
2. **L'application suppose un seul appareil partagé**, alors qu'un dépôt a un patron, un vendeur
   et un livreur sur des téléphones différents.
3. **Plusieurs règles métier propres à la filière ivoirienne ne sont pas modélisées** (voir §5).

## 2. Sécurité

| # | Gravité | Constat | Piste |
| --- | --- | --- | --- |
| S1 | Moyenne (inhérente au 100 % local) | Permissions vérifiées uniquement dans l'UI (`can()`, `RequirePermission`). `db.ts` ne contrôle aucun rôle. Session = `{userId, at}` en `localStorage`, modifiable ; IndexedDB lisible. Le PIN protège l'écran, pas les données. | Documenter le modèle de menace ; garde de rôle dans la couche données ; vraie sécurité seulement avec un serveur. |
| S2 | Moyenne | La **sauvegarde JSON contient `pinHash` + `pinSalt`** de tous les comptes : un PIN de 4 à 8 chiffres se casse hors ligne en secondes à minutes. Elle contient aussi tous les clients en clair, et elle circulera par WhatsApp / Drive. | Chiffrement par mot de passe (AES-GCM + PBKDF2) ou exclusion des empreintes. |
| S3 | Basse | Compteur d'échecs de PIN en `localStorage` (effaçable). | Acceptable en local. |
| S4 | Moyenne | `importBackup` remplace les utilisateurs sans vérifier qu'il reste un administrateur actif ; la session en cours (un `userId`) peut désigner un autre compte après import. | Contrôle ≥ 1 admin actif + déconnexion forcée. |
| S5 | Moyenne | **Aucune sauvegarde automatique avant import, reset ou démo.** L'import et la remise à zéro ne demandent qu'un `window.confirm`. | Export automatique avant toute opération destructrice ; confirmation par saisie d'un mot. |
| S6 | Basse | Pas de CSP dans `index.html` (une balise `<meta>` suffit sur GitHub Pages). | CSP stricte. |
| S7 | Basse | Session absolue de 12 h, pas de verrou d'inactivité ; le rôle n'est relu qu'à la reconnexion. | Verrou d'inactivité (court sur mobile partagé). |
| S8 | Basse | Sans `crypto.subtle` (HTTP sur IP locale), `hashPin` retombe sur un hachage maison faible, incompatible avec la vérification en HTTPS : compte créé ainsi, connexion impossible ensuite. | Refuser la création de PIN sans WebCrypto. |
| S9 | Moyenne (fraude interne) | Un gérant (`records.delete`) peut vendre, encaisser puis supprimer la vente : la ligne de caisse disparaît sans trace (B1). Reprise de vide : le montant remboursé est une saisie libre, sans contrôle de ce que le client a réellement consigné (B13). | Annulation tracée ; plafond de remboursement = consigne détenue. |
| S10 | Basse | Aucun `ErrorBoundary` : une exception de rendu donne un écran blanc ; si IndexedDB est indisponible (navigation privée, stockage plein) `ensureSeeded` échoue en silence. | `ErrorBoundary` + écran d'état de la base + alerte de stockage (`navigator.storage.estimate`). |

Compléments de la seconde passe :

| # | Gravité | Constat | Piste |
| --- | --- | --- | --- |
| S11 | Moyenne | **Comptes de démonstration à PIN `1234`** : `loadDemoData` crée `Idriss K.` (livreur) et `Nadia S.` (vendeuse) actifs avec ce PIN dans la base réelle, et le `ROADMAP.md` du dépôt **public** cite ce PIN. Après une démo en production, ces comptes restent. | Ne jamais créer de comptes en démo (ou les désactiver et les marquer) ; interdire les PIN triviaux (`0000`, `1234`, séquences, répétitions). |
| S12 | Basse | L'écran de connexion liste tous les comptes actifs avec leur rôle : on voit lequel est administrateur, et un PIN de 4 chiffres n'offre que 10 000 combinaisons derrière un limiteur contournable (S3). | Saisie du nom au lieu de la liste, PIN ≥ 6 chiffres conseillé. |
| S13 | Moyenne | **Droits incohérents** : le bouton « Transfert » de la page Dépôts est offert à tout détenteur de `stock.view` (vendeur compris) et `saveTransfer` ne contrôle rien ; de même `updateUser` / `removeUser` ne vérifient pas le rôle de l'appelant (le blocage propriétaire → administrateur n'existe que dans `UserModal` / `Settings`). | Garde de rôle dans la couche données (cf. S1) ; `stock.transfer` dédié. |
| S14 | Basse | Environ 25 actions destructives reposent sur `window.confirm` / `window.prompt`. Dans certains navigateurs intégrés (ouverture d'un lien reçu par WhatsApp, WebViews) ces boîtes peuvent être bloquées ; non testé ici. | Composant de dialogue interne, avec saisie d'un mot pour les actions irréversibles. |
| S15 | Basse | **Chaîne de livraison** : aucun test ni lint dans la CI ; déploiement direct de chaque push sur `main` ; actions GitHub épinglées par tag (`@v4`, `@v5`) et non par SHA ; pas de Dependabot ; `package.json` porte le nom `gaz-manager` et la version `0.2.0`, sans rapport avec GazPro ni le schéma v9 ; aucun script `lint` ni `test`. | `npm test` + `npm audit` dans la CI, Dependabot, SHA épinglés, version affichée dans Paramètres. |

*Correction par rapport à la première version :* je signalais un prix libre côté vendeur. Dans
l'écran de vente le prix vient de `priceFor` (négocié → gros → détail) et n'est pas modifiable à la
main ; seule la fonction de données accepte un `unitPrice`. Le risque reste donc théorique côté UI.

## 3. Bugs et risques d'intégrité

| # | Gravité | Constat | Correctif |
| --- | --- | --- | --- |
| B1 | Haute | **Suppressions dures des écritures de caisse** : `deleteSale`, `deletePurchase`, `deleteExpense`, `deleteCreditPayment`, `deleteSupplierPayment`, `deleteCommissionPayment`, `deleteEmptyReturn`, `deleteCashEntry` effacent les lignes de `cashMovements`. Le stock est corrigé par mouvements inverses, pas la caisse. `deleteDayClosure` rouvre une journée sans trace. | Annulation = écriture inverse + `voidedBy/At/Reason` ; journal d'audit. |
| B2 | Haute | **Suppression sans contrôle de cohérence** : annuler une vente à crédit laisse les règlements déjà reçus (solde négatif) ; `deletePurchase` retire des pleines déjà vendues (stock négatif) ; idem vides pour une vente en échange ; idem règlements fournisseur. | Refuser ou imposer l'annulation des documents liés. |
| B3 | Moyenne | Courses : `saveDelivery` et `saveTransfer` calculent stock et réservations **avant** la transaction ; `saveSale` lit les réservations avant la transaction. Le bouton est désactivé pendant l'envoi (bien) mais deux onglets ou un double tap très rapide passent. | Tout relire dans la transaction ; ajouter `db.deliveries` à `saveSale`. |
| B4 | Moyenne | `validateDelivery` n'est pas atomique (`saveSale` puis `deliveries.update`). Mitigé par la détection d'une vente existante au rejeu. | Une transaction englobante. |
| B5 | Moyenne | Commissions et objectifs rattachés **au nom** (`sale.createdBy`) : renommer un compte orpheline son historique. | `createdById` (migration v10). |
| B6 | Moyenne | `recordCreditPayment` et `recordSupplierPayment` n'ont pas de plafond (surpaiement → solde négatif) ; certains montants (crédit, dépense, mouvement de caisse) ne sont pas arrondis. | Plafond ou avoir explicite ; `Math.round`. |
| B7 | Moyenne | `settleDriverCash` : un manquant à la remise n'est enregistré nulle part (ni créance livreur, ni charge). | Créance livreur ou charge « écart de caisse ». |
| B8 | **Haute (comptable)** | **Marge et commissions gonflées par les consignes** : `salesStatsFor` (`db.ts` ~1363) additionne `sale.total` (gaz + consigne + frais de livraison) comme chiffre d'affaires, et calcule la marge par `total − costTotal`. Or la consigne est une dette envers le client, pas un revenu. Le commissionnement et l'objectif des vendeurs sont donc calculés sur des sommes remboursables. `report.ts` utilise bien `gasTotal` : deux définitions du CA coexistent. | Utiliser `gasTotal` partout (et décider du sort des frais de livraison). |
| B9 | Moyenne | **Les frais de livraison n'entrent ni dans le CA, ni dans la marge** de `computeReport` (qui utilise `gasTotal`), alors qu'ils entrent en caisse. Les coûts du livreur (carburant, prime) n'ont pas de rubrique. Résultat net sous-évalué. | Compte « produits annexes » + dépenses de tournée. |
| B10 | Moyenne | **Numéros WhatsApp faux pour les numéros saisis en local** (`reminders.ts`, test exécuté) : `07 07 45 20 80` devient `225707452080` (12 chiffres) au lieu de `2250707452080`, car le zéro initial est supprimé. Depuis la réforme de 2021 (numéros ivoiriens à 10 chiffres), ce zéro fait partie du numéro. Le commentaire du code donne d'ailleurs l'exemple correct. Touche relances, reçus, relevés et feuilles de route. | Ne plus supprimer le zéro quand la longueur est de 10 chiffres ; tests unitaires. |
| B11 | Basse | Le préfixe anti-injection de l'export CSV ajoute `'` aux téléphones commençant par `+` (`+225…` devient `'+225…`). | Exclure la colonne téléphone ou écrire en texte formaté. |
| B12 | Basse | Marge : `costTotal` utilise le `purchasePrice` courant, écrasé à chaque achat (même antidaté). Pas de coût moyen. | Coût moyen pondéré ou lot. |
| B13 | Moyenne | `saveEmptyReturn` ne vérifie pas que le client détient la bouteille ni que le remboursement ≤ consigne ; la quantité détenue peut devenir négative dans `buildHoldingsMap`. Les consignes de clients non enregistrés (passage au comptoir) ne sont suivies nulle part, seulement dans le total `depositLiability`. | Contrôle contre les détentions ; consigne anonyme agrégée. |
| B14 | Moyenne | **Démo mélangée aux données réelles** : `loadDemoData` ajoute des ventes factices dans la base de production ; le seul moyen de les retirer est d'effacer tout l'historique réel. | Données de démo dans une base séparée, ou marquées et supprimables. |
| B15 | Basse | `closeDay` accepte une date future ou une journée précédente non clôturée. | Valider la séquence. |
| B16 | Basse | Clients retrouvés par nom quand l'id manque ; crédit illimité si aucun plafond n'est saisi. | Plafond par défaut configurable. |
| B17 | Basse | Import sans validation par ligne (types, NaN, clés étrangères). | Validation par store. |
| B18 | Info | Le décalage horaire n'est pas un risque ici : Abidjan est en UTC+0, donc `toISOString()` et `getDate()` coïncident. À surveiller si l'appli sort du pays. | — |

Compléments de la seconde passe :

| # | Gravité | Constat | Correctif |
| --- | --- | --- | --- |
| B19 | Moyenne | **Reçus WhatsApp sans indicatif** : `ReceiptModal` compose `wa.me/${chiffres du téléphone}` sans normalisation (`07 07 45 20 80` → `wa.me/0707452080`, invalide), alors que `reminders.ts` en applique une autre (et fausse, cf. B10). Deux logiques de numéro coexistent. | Une seule fonction `toWhatsAppNumber`, testée, utilisée partout. |
| B20 | Basse | **Erreurs avalées** : `catch {}` dans `Customers` (annulation de règlement), `Accounting` (×2) et `CreditRecovery` remplacent le vrai motif (« journée clôturée… ») par « Annulation impossible. ». | Afficher `error.message`. |
| B21 | Basse | `PaymentModal` : le champ date n'a pas de `max`, un règlement peut être daté dans le futur (l'écran Équipe, lui, borne la date). Le plafond de montant n'existe que dans l'UI (cf. B6). | Borner la date ; contrôle côté données. |
| B22 | Moyenne | **Pas de preuve de livraison** (signature, photo, position) : le livreur valide seul, encaisse seul et déclare seul son écart ; une livraison « non livrée » rembourse automatiquement l'acompte en caisse. | Reçu signé / code client, remboursement soumis à validation. |
| B23 | Basse | `Dashboard` mélange les portées (stock du dépôt actif, trésorerie globale) et calcule deux rapports complets (jour + 7 jours) à chaque modification de la base. | Étiqueter la portée ; mutualiser le calcul. |
| B24 | Haute (reproduit) | **Import sans administrateur = verrouillage** : après import d'un fichier sans compte admin actif, plus aucune fonction d'administration n'est atteignable depuis l'interface (voir §3b). | Refuser l'import ou créer un compte de secours. |

Compléments de la lecture intégrale (troisième passe) :

| # | Gravité | Constat | Correctif |
| --- | --- | --- | --- |
| B25 | **Haute (reproduit)** | **Inventaire : stock fantôme à la clôture.** `createInventory` pré-remplit le comptage avec le théorique du moment ; `closeInventory` recalcule le théorique puis ajuste l'écart. Si une vente a lieu entre l'ouverture et la clôture et que l'utilisateur ne retouche pas la ligne, l'inventaire **réinjecte** la quantité vendue (voir §3b : 2 vendues → +2 pleines, −2 vides créées de toutes pièces, motif « Inventaire INV-… »). À l'inverse, un champ vidé vaut 0 et crée un « manque » massif. | Compter à partir de rien (champ vide = non compté, clôture refusée tant que tout n'est pas saisi) ; ou figer les mouvements survenus depuis l'ouverture. |
| B26 | Moyenne | **Le reçu n'affiche pas les frais de livraison** alors que le total les inclut : produits + consigne ≠ total sur le ticket (`ReceiptModal`, pas de ligne `deliveryFee`). Le détail de vente d'`Accounting` affiche la ligne mais calcule la marge sur `gasTotal`. | Ajouter la ligne au reçu et à la facture A4. |
| B27 | **Haute (reproduit)** | **La démonstration modifie le catalogue et la caisse réels.** `loadDemoData` écrit un prix de gros = prix de vente − 1 000 FCFA sur tous les produits sans tarif de gros (B6 vendue 2 000 → gros à **1 000, sous le coût d'achat de 1 840**), passe un client en « gros », complète les fiches clients existantes (téléphone, quartier, adresse **inventés**), injecte un **apport de caisse fictif de 2 500 000 FCFA**, crée un second dépôt, un inventaire, des commissions et deux comptes. Rien n'est marqué « démo » ni réversible, hormis l'effacement de l'historique (qui ne remet pas les prix). | Isoler la démo (base séparée ou préfixe `demo:` + purge), ne jamais modifier l'existant, la réserver à une base vide. |
| B28 | Moyenne | **Aucune alerte de marge négative** : ni `ProductModal` (le prix de gros peut être sous le prix d'achat), ni `CustomerPricesModal` (un prix négocié sous le coût est accepté), ni la vente. La marge unitaire affichée peut être négative sans avertissement. | Avertir, et exiger une confirmation, sous le coût. |
| B29 | Moyenne | Accessibilité : les `<label>` de `Field` ne sont pas reliés aux champs (`htmlFor` quasi jamais passé), les modales n'ont ni piège ni restitution du focus, les toasts d'erreur disparaissent en 3,4 s sans `aria-live`, la confirmation par `window.confirm`. Sur un petit écran, un message d'erreur de caisse peut être manqué. | Lier les labels, `role="alert"` pour les erreurs, durée plus longue pour les erreurs. |
| B30 | Basse | `ReminderModal` mémorise le lien WhatsApp avec `settings.phone` dans les dépendances au lieu de `settings.phonePrefix` : changer l'indicatif ne met pas le lien à jour. Idem `TransferModal` : `useMemo` sans les libellés en dépendance. | Corriger les dépendances (règle `exhaustive-deps` d'ESLint, absente). |
| B31 | Basse | **Vocabulaire encore codé en dur** malgré la règle n° 1 du projet : « Pleines », « Vides », « Stock », « Alertes », « Valeur du stock », « Comptabilité », « Tableau de bord », « gros », « négocié », « Réservé », « Rupture », « P » / « V » dans l'historique de stock, les quatre périodes… | Ajouter ces termes à `StoreLabels` ou assouplir la règle (certains termes, comme les noms de pages, n'ont pas besoin d'être personnalisables). |
| B32 | Basse | Trois chemins WhatsApp différents : `reminders.ts` (faux, B10), `ReceiptModal` (sans indicatif) et `Deliveries` (`wa.me/${chiffres}` sans indicatif non plus). | Une seule fonction testée. |
| B33 | Basse | `scripts/make-icons.ps1` génère les icônes avec l'**ancienne palette verte** (`#12896a`, `#063b30`) : le relancer écraserait les icônes actuelles « pétrole et ocre ». Le README cite ce script. | Mettre le script à jour ou le retirer. |
| B34 | Basse | **Documentation fausse** : le README affirme que « supprimer une opération inverse proprement ses effets » et que supprimer une vente à crédit « annule la dette » : c'est faux dès qu'un règlement existe (B1, B2, B2b). La structure du README ne mentionne ni livraisons, ni dépôts, ni inventaire. La version `0.2.0` ne reflète rien. | Mettre à jour après les correctifs. |
| B35 | Basse | `saveAdjustment` accepte n'importe quel écart (y compris un stock négatif) et `AdjustModal` ne borne pas les valeurs saisies à ≥ 0 ; un champ vide ou invalide est lu comme 0 sans message. | Refuser un stock cible négatif. |

### 3b. Reproductions (base IndexedDB simulée, règles de `db.ts` exécutées telles quelles)

Script : `probe.mts` dans le dossier temporaire de la session (à transformer en suite Vitest, phase C).

| Réf. | Scénario | Résultat observé |
| --- | --- | --- |
| B8 | Vente avec consigne de 2 B6 par une vendeuse à 3 % | Gaz 4 000, consigne 12 000, total 16 000. Page Équipe : CA **16 000**, marge **12 320**, commission **480**. Rapport : CA 4 000, marge 320. Commission attendue : **120** (×4 de trop). |
| B9 | Vente avec 500 F de livraison | Total 2 500 ; le CA du rapport n'augmente que de 2 000. |
| B2 | Vente à crédit 4 000, règlement 3 000 (solde 1 000), puis suppression de la vente | Solde client **−3 000**. |
| B6 | Règlement de 12 345,67 sur un solde négatif | Accepté, non arrondi, solde **−15 345,67**. |
| B1 | Vente puis suppression | Lignes de caisse 5 → 6 → 5 : **aucune trace** de l'opération annulée. |
| B2b | Stock 2, suppression d'un achat de 10 | Stock **−8**. |
| B13 | Reprise de 5 vides avec remboursement de 30 000 pour un client sans consigne | Sortie de caisse **−30 000**, détention du client **−5**. |
| B3 | Deux livraisons de 4 simultanées sur un stock de 5 | **Les deux acceptées** (8 réservées pour 5). |
| B3 | Deux transferts de 4 simultanés depuis un stock de 5 | **Les deux acceptés**, stock source **−3**. |
| — | Deux ventes comptoir simultanées avec 8 déjà réservées | Les deux refusées correctement (le contrôle de `saveSale` fonctionne). |
| Clôture | Dépense sur une journée clôturée | Refusée (correct). `deleteDayClosure` rouvre la journée sans aucune trace. |
| B5 | Renommage de « Nadia » en « Nadia S. » | CA attribué au nouveau nom : **0**, l'historique est orphelin. |
| B24 | Import d'une sauvegarde dont tous les comptes sont `seller` | `countAdmins() = 0`, import accepté. |
| S2 | Contenu de la sauvegarde | `pinHash` et `pinSalt` de chaque compte présents dans le fichier. |
| B25 | Inventaire ouvert avec 20 pleines, vente de 2, clôture sans toucher au comptage | Stock avant clôture : 18 pleines / 2 vides. **Après clôture : 20 pleines / 0 vide.** Ajustement créé : +2 pleines, −2 vides, motif « Inventaire INV-2026-0001 ». |
| B27 | `loadDemoData` sur une base avec un produit B6 vendu 2 000 FCFA (achat 1 840) | Prix de gros créé : **1 000 FCFA**. Apport de caisse fictif **+2 500 000 FCFA** « (démonstration) ». Comptes créés : `Idriss K.` (livreur) et `Nadia S.` (vendeuse), PIN `1234`. |

## 4. Performance

Chaque vente relit tous les mouvements du dépôt puis filtre par produit ; `loadStock`, `closeDay`,
`computeReport`, `buildHoldingsMap` et la plupart des pages chargent des tables entières à chaque
changement (`useLiveQuery`). Fluide à 129 ventes ; à surveiller vers quelques dizaines de milliers de
lignes sur un téléphone d'entrée de gamme. Piste : index `[warehouseId+productId]`, agrégats mis à jour
dans la transaction, pagination du journal.

## 5. L'activité : un dépôt de gaz de quartier à Abidjan

### 5.1 Ce que les sources établissent

- **Prix officiels plafonnés par l'État.** La décision de la DGH pour octobre 2026 maintient la B6
  à 2 000 FCFA et la B12 à 5 200 FCFA ([Yeclo](https://www.yeclo.com/voici-les-prix-officiels-du-gaz-butane-cote-divoire-pour-octobre-2026/),
  [Ghanamma](https://www.ghanamma.com/2026/10/03/voici-les-prix-officiels-du-gaz-butane-cote-divoire-pour-octobre-2026-13/)).
  Le prix est révisé périodiquement et subventionné.
- **Surfacturation courante chez les revendeurs** : majorations de 100 à 500 F documentées
  ([Afrique-Sur7](https://www.afrique-sur7.fr/393132-prix-bouteilles-gaz-butane-deux-ans)), B6 vendue 2 500 F
  en 2022 ([Koaci](https://www.koaci.com/article/2022/10/06/cote-divoire/societe/cote-divoire-maintien-des-prix-du-gaz-butane-mais-bouteille-de-6-kg-qui-passe-de-2000-a-2500-fcfa-chez-les-revendeurs_163728.html)),
  hausses lors des pénuries ([Abidjan.net](https://news.abidjan.net/h/642115.html)).
- **Pénuries récurrentes** (août 2023, navires en retard, stockage limité) :
  [Koaci](https://www.koaci.com/article/2023/08/22/cote-divoire/societe/cote-divoire-les-vraies-raisons-de-la-penurie-et-la-flambee-des-prix-des-bouteilles-de-gaz-constatees-ces-derniers-jours_171687.html),
  [Abidjan.net](https://news.abidjan.net/articles/611362/cote-divoire-penurie-de-gaz-butane-sur-le-marche-de-bouake).
- **Un secteur très dense et contrôlé** : plus de 14 000 dépôts de revente fin 2025 ; campagne nationale de
  sécurité des dépôts (murs coupe-feu, aération, distances réglementaires, conformité des installations)
  ([AllAfrica](https://fr.allafrica.com/stories/202509230512.html),
  [AllAfrica](https://fr.allafrica.com/stories/202510270489.html)) ; en 2019, 50 dépôts sur 91 inspectés à
  Korhogo fonctionnaient illégalement ([Annales.org](https://www.annales.org/gc/2021/gc143/2021-03-03.pdf)).
- **Lutte intense contre le transvasement illégal** : saisies de ~1 000 bouteilles à Port-Bouët
  ([AllAfrica](https://fr.allafrica.com/stories/202605220778.html)), plus de 2 140 à Yamoussoukro
  ([AllAfrica](https://fr.allafrica.com/stories/202602030357.html)), plus de 4 500 à Daloa
  ([Koaci](https://www.koaci.com/index.php/article/2026/01/20/cote-divoire/societe/cote-divoire-la-lutte-contre-lutilisation-illegale-du-gaz-butane-sintensifie-plus-de-4-500-bouteilles-saisies-a-daloa_193714.html)).
  Un dépôt doit pouvoir prouver l'origine de ses bouteilles.
- **Bouteilles de marques différentes non interchangeables** (thèse de 2005, donc à confirmer aujourd'hui) :
  les ménages gardent souvent une bouteille par distributeur
  ([MemoireOnline](https://www.memoireonline.com/04/07/432/analyse-determinants-demande-globale-ressource-energetique-menage-butane-cote-d-ivoire.html)).
  Distributeurs cités : Oryx, Petro Ivoire, Vivo Energy, Ola Energy, etc.

### 5.2 Ce que je n'ai pas pu établir (à valider avec vous)

Je n'ai trouvé **aucune source fiable** sur : la marge réglementée du revendeur, le montant actuel des
consignes par marque, l'agrément exact d'un dépositaire, l'usage de Wave / Orange Money / MTN MoMo dans
les dépôts, ni la façon dont un dépôt de quartier tient réellement ses comptes. Les points marqués
« hypothèse » ci-dessous reposent sur des pratiques courantes, pas sur une source : confirmez-les
avec votre propre activité avant de développer.

### 5.3 Manquements fonctionnels par rapport à cette réalité

| # | Priorité | Manque | Détail |
| --- | --- | --- | --- |
| M1 | **Critique** | **Un seul appareil** | Données locales par navigateur, sans synchronisation. La tournée créée sur le téléphone du patron n'existe pas sur celui du livreur ; le livreur « se connecte » à une base qu'il n'a pas. Tout le module livraisons suppose un appareil partagé. C'est la limite n° 1 pour un dépôt à plusieurs personnes. |
| M2 | Haute | **Prix homologué non géré** | Aucune notion de prix officiel ni d'alerte si on vend au-dessus ; pas d'historique des changements de prix (le prix d'achat est écrasé). Un contrôle DGH ou un client peut exiger la preuve du prix pratiqué. |
| M3 | Haute | **Échange de marques différentes** | Une vente en échange suppose que le vide rapporté est le même produit (`emptyDelta` sur le produit vendu). Le client qui rapporte un vide d'une autre marque n'est pas représenté ; pas de solde « vides d'autres marques à rendre au distributeur ». |
| M4 | Haute | **Modes de paiement** | Seulement espèces / crédit. Hypothèse : le mobile money est très répandu ; il faudrait un mode « mobile money » avec référence de transaction et rapprochement séparé de la caisse. |
| M5 | Haute | **Traçabilité d'origine** | Pas de pièce jointe (bon de livraison, facture distributeur) sur les achats ; pas de numéro de lot ni de série. Utile en cas de contrôle ou de saisie. |
| M6 | Moyenne | **Conformité du dépôt** | Rien pour suivre l'autorisation, l'assurance, les extincteurs (dates de péremption), les contrôles et visites ; une simple liste de contrôle avec rappels aurait de la valeur. |
| M7 | Moyenne | **Pénuries** | Pas de suivi des ventes perdues faute de stock, ni de liste d'attente / précommande, ni d'alerte de réapprovisionnement liée au rythme de vente (saisonnalité des pluies). |
| M8 | Moyenne | **Accessoires** | Hypothèse : un dépôt vend aussi détendeurs, tuyaux, réchauds. Le modèle `Product` impose un fournisseur et une consigne, et génère des vides : pas de produit non-gaz. |
| M9 | Moyenne | **Caisse par vendeur / par poste** | Une caisse unique ; pas de remise de fin de poste par vendeur (alors que le livreur en a une). |
| M10 | Moyenne | **Commande fournisseur** | Pas de bon de commande ni de rapprochement commandé / reçu ; pas de solde de vides dus par distributeur. |
| M11 | Basse | **Mentions légales sur les documents** | Reçus et factures sans NIF / RCCM / mentions fiscales (selon le statut du dépôt, formel ou non). |
| M12 | Basse | **Résumé du jour pour le patron** | Un message WhatsApp de fin de journée (ventes, caisse, stock bas, impayés) correspondrait à l'usage réel de l'application. |
| M13 | Basse | **Rappel de sauvegarde** | Aucune notion de dernière sauvegarde ni d'envoi vers Drive / WhatsApp. |

## 6. Plan de continuation (proposé)

Ordre fondé sur le risque d'erreur comptable d'abord, puis sur l'usage terrain.

### Phase 0 — Corrections rapides (quelques jours, faible risque)
- B10 numéros WhatsApp (avec tests) ; B8 chiffre d'affaires et commissions sur `gasTotal` ;
  B9 frais de livraison dans les produits ; B11 export CSV ; S10 `ErrorBoundary` + alerte stockage ;
  S5 export automatique avant import / reset / démo + confirmation par saisie ; B14 démo isolée.

### Phase A — Intégrité financière (~1 semaine)
Schéma v10 : `voidedAt/By/Reason`, `auditLog`, `createdById`. Annulation par écritures inverses
(B1), contrôles de cohérence (B2), plafonds de règlement (B6), transactions complètes (B3, B4),
écart livreur (B7), contrôle des reprises de vide (B13).

### Phase C — Tests (en parallèle de A)
Vitest + `fake-indexeddb` : vente (stock, plafond, crédit), livraison complète, clôture, commissions,
numéros de téléphone, import/export aller-retour, migration v9→v10. Playwright : connexion → vente
→ clôture, exécuté dans la CI avant le déploiement.

### Phase B — Durcissement local
Garde de rôle dans la couche données (S1), sauvegarde chiffrée (S2), contrôle admin après import (S4),
CSP (S6), verrou d'inactivité (S7), refus de PIN sans WebCrypto (S8).

### Phase D — Adaptation au métier (après validation de vos réponses)
Prix homologué avec alerte et historique (M2) ; modèle d'échange multi-marques et solde de vides à
rendre (M3) ; mode mobile money (M4) ; pièces jointes d'achat (M5) ; suivi des ruptures et saisonnalité
(M7) ; produits accessoires (M8) ; checklist de conformité (M6) ; résumé quotidien WhatsApp (M12).

### Phase E — Multi-appareils (M1, le plus gros chantier)
À décider tôt, car il conditionne l'architecture. Options : (1) rester local et formaliser « un appareil
caisse + exports » ; (2) synchronisation légère avec un serveur (Supabase / Firebase / backend maison)
conservant IndexedDB comme référence hors ligne et une file d'écritures ; (3) application livreur
séparée recevant la tournée par lien / QR. Cela impose le changement d'identifiants (UUID), la résolution
de conflits et une vraie authentification serveur (ce qui règle aussi S1).

### Ajouts à la Phase 0 après la seconde passe
- S11 : plus de comptes de démonstration actifs ; interdire les PIN triviaux ; retirer le PIN du `ROADMAP.md` public.
- B19 / B10 : une seule fonction de numéro WhatsApp, testée (cas `07…`, `+225 07…`, `00225…`, 8 chiffres anciens).
- B20 : afficher les vrais messages d'erreur ; B21 : borner les dates.
- B24 : refuser l'import sans administrateur actif.
- S15 : `npm test` et `npm audit` dans la CI, Dependabot, version de l'appli visible dans Paramètres.

### Ajouts à la Phase 0 après la lecture intégrale
- **B25** (inventaire fantôme) : à corriger avant toute utilisation réelle de l'inventaire ; c'est le seul
  bug trouvé qui crée du stock **sans action volontaire** de l'utilisateur.
- **B27** (démo) : désactiver le bouton « Données de démonstration » en attendant l'isolation ; retirer le
  prix de gros sous le coût des produits déjà touchés (vérifier Paramètres → Produits & prix).
- **B26** : afficher les frais de livraison sur le reçu. **B28** : avertissement de marge négative.
- **B33 / B34** : corriger le script d'icônes et la documentation une fois les correctifs faits.

### Test immédiat
Le script de reproduction couvre déjà 14 scénarios ; le convertir en tests Vitest (avec `fake-indexeddb`) donne
une première suite de non-régression avant de toucher à la logique.

## 7. Questions à trancher avant la Phase D / E
1. Combien de personnes et de téléphones utilisent l'appli au quotidien ? Le livreur utilise-t-il son
   propre téléphone ?
2. Quels paiements acceptez-vous réellement (espèces, Wave, Orange Money, MTN MoMo, crédit) ?
3. Prenez-vous des bouteilles de plusieurs marques en échange ? Comment gérez-vous les vides des
   autres marques ?
4. Êtes-vous dépositaire agréé d'un distributeur (Oryx, Petro Ivoire, Vivo…) ? Vous livre-t-il avec bon
   de livraison ?
5. Vendez-vous des accessoires (détendeurs, tuyaux, réchauds) ?
6. Les reçus doivent-ils porter un NIF / RCCM ?
