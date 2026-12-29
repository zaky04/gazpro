# GazPro — mémoire du projet (reprise / handoff)

> Fichier de reprise destiné à Claude Code ou à tout assistant qui poursuit le projet.
> À lire avec `README.md` (guide utilisateur) et `ROADMAP.md` (feuille de route détaillée).
> Dernière mise à jour : **23 décembre 2026**.

---

## 1. En bref

**GazPro** est une application de gestion pour un dépôt de bouteilles de gaz butane
(Côte d'Ivoire) : stock pleines/vides, consignes, livraisons à domicile et tournées
par quartier, ventes comptant/crédit, clients et recouvrement, achats fournisseurs,
comptabilité, inventaire, multi-dépôts, objectifs et commissions.

- **Hors ligne d'abord** : aucune donnée envoyée sur internet, IndexedDB locale.
- **Mobile + PC**, installable comme PWA, interface en français.
- **Multi-utilisateurs** avec rôles et PIN, journal avec auteur de chaque action.
- **Vocabulaire et paramètres 100 % personnalisables** : aucun libellé métier codé en dur.

### Liens

- Dépôt GitHub (public) : <https://github.com/zaky04/gazpro>
- Application en ligne : **<https://zaky04.github.io/gazpro/>**
- Déploiement : GitHub Pages via GitHub Actions, à chaque push sur `main`.

### État général

- **P0** (socle professionnel) : livré.
- **P1.1 à P1.6** : livrés (livraisons/tournées, relances/consignes, objectifs/commissions,
  prix par client, inventaire tournant, multi-dépôts/transferts).
- **Audit sécurité / intégrité / personnalisation** : livré (16 déc. 2026).
- **Refonte design « carnet de dépôt »** : livrée et vérifiée (17 déc. 2026).
- **Mises à jour PWA** : bandeau + bouton de vérification, testées sur build de production.
- **Déploiement GitHub Pages** : actif et testé (installation, hors ligne, manifeste).
- **P2** : tableaux de bord avancés livrés (page Analyses, `/#/analyses`). Traçabilité par numéro de série abandonnée. Reste : synchronisation, mobile money, application livreur (voir `ROADMAP.md`).

---

## 2. Stack et commandes

- React 19 + TypeScript, Vite 8, Tailwind CSS 4, Dexie 4 (IndexedDB), React Router 7 (HashRouter).
- PWA : `vite-plugin-pwa` (Workbox), `registerType: 'prompt'`.
- Icônes : `lucide-react` ; icônes de navigation dessinées pour l’application (`NavIcons.tsx`). Polices : `@fontsource-variable/instrument-sans` et
  `@fontsource-variable/newsreader` (embarquées, donc hors ligne).
- Tests : Vitest (`npm.cmd test`, dossier `tests/`), complétés par `tsc`, build et essai dans le navigateur.

### Commandes (Windows / PowerShell)

```powershell
npm.cmd install          # dépendances
npm.cmd run dev          # serveur local http://127.0.0.1:5173
npx.cmd tsc --noEmit     # vérification TypeScript
npm.cmd run build        # typecheck + build production + service worker
npm.cmd run preview      # prévisualiser dist/ (http://localhost:4173)
```

> Sous PowerShell, utiliser `npm.cmd` / `npx.cmd` (politique d'exécution Windows).

---

## 3. Git, GitHub et déploiement

- Branche principale : `main`. Remote : `origin` → `https://github.com/zaky04/gazpro.git`.
- **Identité Git locale du dépôt** : `Zack <34682768+zaky04@users.noreply.github.com>`
  (e-mail noreply, car GitHub refuse de publier l'e-mail Outlook privé).
- **Règle explicite de l'utilisateur : ne jamais ajouter de co-auteur** (`Co-authored-by`)
  aux commits.
- `node_modules/`, `dist/`, `.vite/`, logs et fichiers locaux sont ignorés (`.gitignore`).

### Publication d'une mise à jour

```powershell
npm.cmd run build        # facultatif en local : la CI rebuild
git add -A
git commit -m "…"
git push origin main     # déclenche le workflow GitHub Pages
```

Le workflow `.github/workflows/deploy.yml` :

1. checkout, Node 22, `npm ci`, `npm run build` ;
2. `actions/configure-pages` + upload de `dist/` ;
3. `actions/deploy-pages` → publication sur <https://zaky04.github.io/gazpro/>.

Durée observée : environ 45 s. En cas d'échec, vérifier que Pages est bien activé en
mode **GitHub Actions** (`build_type: workflow`) dans les réglages du dépôt.

> Le dépôt était privé au départ ; GitHub Pages sur dépôt privé exige un plan payant.
> Décision de l'utilisateur : **dépôt public**. Ne pas le repasser en privé sans
> prévenir, sinon le déploiement casse.

### Mises à jour sur les appareils installés

- Vérification automatique au démarrage et au retour sur l'écran (événement
  `visibilitychange`), via `registration.update()`.
- Bandeau **« Nouvelle version prête »** (`UpdateBanner`) avec **Recharger / Plus tard**.
- Bouton **Vérifier les mises à jour** dans **Paramètres → Application**.
- **Copie de sécurité avant installation** (`applyUpdate`, `src/lib/pwa.ts`) : une sauvegarde JSON est téléchargée avant de recharger, sauf si la dernière date de moins de 2 h (`hasRecentBackup`, `src/lib/dbstatus.ts`). Si elle échoue, l'installation est suspendue ; « Installer sans copie » reste possible.
- **Base inutilisable au démarrage** : `DbErrorScreen` explique la cause (stockage plein, navigation privée, échec de migration…) au lieu d'un écran vide. **Autre onglet mis à niveau** : `db.on('versionchange')` affiche une bannière « Cette fenêtre doit être rechargée » (ne jamais renvoyer `false` dans ce handler : cela bloquerait la migration de l'autre onglet).
- Aucun rechargement silencieux : une vente en cours ne doit jamais être perdue.
- Après rechargement : données IndexedDB et session conservées (testé).

---

## 4. Architecture

```
index.html                     HTML racine (thème #16262a, description, icônes)
vite.config.ts                 Vite + Tailwind + PWA (manifeste, Workbox, prompt)
src/
  main.tsx                     bootstrap, seed, stockage persistant, setupPwa()
  App.tsx                      routes lazy + protections par permission
  index.css                    design tokens, polices, grain papier, impression
  vite-env.d.ts
  db/
    db.ts                      schéma Dexie v14 + toute la logique métier transactionnelle
    types.ts                   types (produits, ventes, livraisons, réglages, libellés…)
    seed.ts                    valeurs par défaut + dépôt principal
    demo.ts                    jeu de démonstration
  lib/
    auth.ts                    PIN PBKDF2-SHA256, verrouillage, sessions, migration
    auth-context.tsx           provider de session, login/logout/setup, `can()`
    permissions.ts             matrice des droits + libellés de rôles
    backup.ts                  export/import JSON v10, validation stricte
    pwa.ts                     état des mises à jour, vérification, application
    install.ts                 invite d'installation PWA
    hooks.ts                   useSettings, useStock, useCashBalance, useOnline…
    format.ts                  money, dates, nombres (NBSP), pourcentages
    exports.ts                 CSV/Excel avec anti-injection
    report.ts                  documents A4 (facture, relevé, feuille de route…)
    reminders.ts               messages de relance (crédit, consignes)
    analytics.ts               marge/rotation par produit, saisonnalité (calculs purs)
    constants.ts, dates.ts, cx.ts
  components/
    ui.tsx                     design system (Button, Card, CardHeader, Stat, Badge,
                               PageHeader, Modal, Segmented, EmptyState, Field…)
    Layout.tsx                 sidebar desktop encre, header/bottom-nav mobile, UpdateBanner
    AuthGate.tsx               connexion (colonne centrée), mise en service, écran verrouillé + RoleBadge
    Logo.tsx                   LogoMark + LogoFull (bouteille, 3 styles : réglage `logoStyle`)
    NavIcons.tsx               icônes de navigation
    UpdateBanner.tsx           bandeau de mise à jour PWA
    Toast.tsx                  notifications
    …Modal.tsx                 clients, prix, reçus, relevés, feuilles, paiements, PIN
  pages/
    Dashboard, Sale, Deliveries, Customers, Stock, Warehouses, Inventory,
    Purchases, Analytics, Accounting, Team, Settings
public/
  favicon.svg, pwa-192/512, maskable-512, apple-touch-icon
.github/workflows/deploy.yml   CI build + GitHub Pages
README.md                      guide utilisateur / installation / données
ROADMAP.md                     feuille de route, règles, historique des vérifications
CLAUDE.md                      ce fichier
```

### Routage (HashRouter)

`/#/` tableau de bord, `/#/vente`, `/#/livraisons`, `/#/clients`, `/#/stock`,
`/#/depots`, `/#/inventaire`, `/#/achats`, `/#/analyses`, `/#/resultats`, `/#/comptabilite`, `/#/equipe`,
`/#/parametres`, `/#/recherche` (recherche générale, `src/db/search.ts` : tout nouveau document consultable s’y ajoute, filtré par droit ; jamais de coût ni de marge ; Ctrl+K). Les pages sont chargées en lazy et précachées par le service worker.

Le routeur en `#` et `base: './'` permettent un hébergement dans un sous-dossier
(comme `/gazpro/`) sans règle de réécriture serveur.

---

## 5. Données et sauvegarde

- Base IndexedDB **`gazpro-db`**, schéma Dexie **v14** (annulations tracées, `auditLog`, `Sale.createdById`, `brands`, `brandSwaps`, `cashPeriods`, `bankEntries`, `obligations`, `obligationPayments`).
- **Trésorerie, banque et résultats (v13)** : `src/db/treasury.ts`. La **période comptable de caisse** (`settings.cashPeriodMode` semaine/quinzaine/mois/personnalisée, `cashPeriodDays`) se clôture dans Comptabilité → onglet **Trésorerie** (`closeCashPeriod`) : ouverture = comptage de la période précédente, entrées/sorties, versement en banque, théorique, comptage, écart. Une période clôturée **verrouille tous ses jours** (`assertDayOpen` → `findClosedPeriod`) ; seule la dernière se rouvre (`reopenCashPeriod`, admin/propriétaire, motif, audit). Un **versement en banque** (`saveBankEntry`, store `bankEntries`) = écriture `cash_out` de ref `bank:<id>` + ligne bancaire dans la même transaction ; refusé au-delà des espèces en caisse ; s'annule par `voidBankEntry` (jamais par `voidCashEntry`, qui le refuse). Le solde bancaire est la somme des `bankEntries` non annulées. **Portefeuilles** : achats comptants, règlements fournisseurs et dépenses se paient en espèces ou par un mode activé (`method`/`reference` sur le mouvement ; `Purchase.paymentMethod`). `saveWalletTransfer` déplace de l'argent entre portefeuilles (deux écritures de même ref `wallet:…`, une seule annulation via `voidCashEntry`, frais éventuels = dépense `Frais de transfert` sur le portefeuille d'origine, solde source vérifié). Un achat ou une vente à crédit ne touche aucun portefeuille. **Périodes libres** : `PeriodKey` accepte `range:AAAA-MM-JJ:AAAA-MM-JJ` (`rangeKey`, `parseRangeKey`, `getPeriodRange`), donc tous les rapports et exports suivent ; composant `PeriodPicker` (flèches jour précédent/suivant) utilisé en Comptabilité, Approvisionnement et journal d'audit ; `PeriodSummary` = « Le point » + actions tracées. **Liquidité jamais négative** : toute sortie (achat comptant, règlement fournisseur, dépense, commission, remboursement de consigne, sortie de caisse, transfert, dette remboursée, avance) appelle `assertWalletCovers` et est refusée au-delà du solde du portefeuille ; on passe alors à crédit ou on enregistre un apport. **Dettes & créances** (`src/db/obligations.ts`, onglet Comptabilité → Dettes & créances) : vue unifiée clients (créances, origine = ventes à crédit), fournisseurs (dettes, origine = achats à crédit) et lignes manuelles (`obligations`/`obligationPayments` : salaire ou loyer dû, avance, emprunt). Une dette « charge » reconnaît la dépense tout de suite (`Expense.obligationId`, aucune sortie d'argent) ; chaque règlement passe par un portefeuille choisi ; annulation par `voidObligation` / `voidObligationPayment` uniquement. La page **Résultats**  (`/#/resultats`, `src/lib/results.ts`, permission `finance.view`) est **séparée de la trésorerie** : compte de résultat (CA gaz, coût, marge brute, frais de livraison, charges par catégorie + commissions versées, écarts de caisse, net), comparaison avec la période de même durée, six derniers mois, seuil de rentabilité, et situation (caisse, banque, mobile money, stock plein au prix d'achat, créances − dettes fournisseurs − consignes dues). **Bénéfice réalisé** (`incomeStatement`) : la marge n'est effective qu'après remboursement des fournisseurs ; les règlements soldent les achats les plus anciens et les ventes consomment les arrivages dans l'ordre ; la part encore due de ce qui a été vendu sur la période (`unpaidShare`) est retirée de la marge. Les deux chiffres (net calculé à la vente / réalisé) sont affichés.
- **Échange de marque (v12)** : en échange au comptoir, une ligne peut porter `returnedProductId` (vide d'une autre marque). Le vide entre en stock sous sa propre marque et un `BrandSwap` suit le client (aucune dette d'argent, caisse inchangée). Un échange inverse du même client rétablit automatiquement l'écart ; `closeBrandSwap` clôture à la main avec motif. L'annulation d'une vente est refusée si son écart est déjà rétabli.
- **Modes de paiement (P6c, sans changement de schéma)** : `settings.paymentMethods` (espèces toujours actif ; Wave, Orange Money, MTN MoMo, Moov Money activables ; modes personnalisés possibles ; référence de transaction exigée ou non). `CashMovement.method` / `reference` (absent = espèces) et `Sale.paymentMethod` / `paymentRef`. **La caisse comptée = espèces seules** (`isCashMovement`, `loadCashBalance`, `closeDay`) ; chaque autre mode a son solde (`loadMethodBalances`, `Report.methods`) et son total de journée figé dans `DayClosure.methodTotals`. Les contre-passations d'annulation gardent le mode d'origine. Un retrait mobile money vers la caisse = deux écritures manuelles (sortie du mode, entrée en espèces).
- **Options activables (P6d, sans changement de schéma, toutes désactivées par défaut)** : `settings.accessoriesEnabled` (produits `kind:'accessory'` : jamais de consigne ni de vide, ni en échange ni avec consigne), `officialPriceAlert` (+ `Product.officialPrice`, alerte seulement, jamais bloquante), `showLegalIds` + `nif` / `rccm` (reçu, partage WhatsApp, relevé client ; composant `LegalIds`), `dailySummaryEnabled` (bouton « Résumé WhatsApp » du tableau de bord, vers `settings.phone`), `backupReminderDays` (7 par défaut, 0 = off) avec `lastBackupAt` mis à jour par `downloadBackup` (hors copies de sécurité). Les accessoires comptent dans le CA « produits » comme les bouteilles.
- **Marques (v11)** : `Product.brandId` identifie la marque de la bouteille ; `Product.supplierId` n'est plus qu'un fournisseur habituel facultatif. Le fournisseur se choisit à chaque approvisionnement (`Purchase.supplierId`). `ensureProductBrands` migre/importe les anciennes données (une marque par fournisseur).
- Les données sont **locales à l'appareil et au navigateur** : aucune synchronisation
  automatique entre téléphone et PC.
- `navigator.storage.persist()` est demandé au démarrage pour limiter l'éviction.
- **Sauvegarde JSON v14** : `Paramètres → Sauvegarde & données` (administrateur seulement).
  - **Export compact par lots** (`buildBackupBlob`, `src/lib/backup.ts`) : table par table, 2 000 lignes par lot, une seule transaction de lecture, JSON non indenté. `BACKUP_TABLES` doit lister **toutes** les tables (un test le vérifie) : tout nouveau store s'y ajoute. La sauvegarde chiffrée garde l'ancien chemin (tout en mémoire).
  - **Partage natif** (`shareBackup`, bouton « Envoyer la sauvegarde… » si `navigator.canShare` accepte un fichier) : copie qui quitte l'appareil sans aucun réglage ; `lastBackupAt` n'est mis à jour qu'après un envoi abouti.
  - **Rappel gradué** (`src/lib/backup-status.ts`) : rappel simple après `backupReminderDays`, **urgent** (rouge, sur toutes les pages) après max(14 j, 2× le délai) ou si jamais sauvegardé, dès qu'il y a des opérations non couvertes. **Stockage** (`src/lib/storage.ts`, `StorageNotice`) : alerte à 80 % / 95 % du quota et information si `persist()` est refusé.
  - `Exporter la sauvegarde` → `gazpro-sauvegarde-AAAA-MM-JJ.json`.
  - `Importer une sauvegarde` → validation stricte (application, version, sections)
    puis **remplacement** de toutes les données.
- Stores principaux : `users`, `settings`, `suppliers`, `products`, `purchases`,
  `purchaseItems`, `sales`, `saleItems`, `expenses`, `emptyReturns`, `adjustments`,
  `inventories`, `warehouses`, `transfers`, `stockMovements`, `cashMovements`,
  `customers`, `customerPrices`, `creditMovements`, `creditReminders`,
  `commissionPayments`, `supplierPayments`, `dayClosures`, `cashPeriods`, `bankEntries`, `obligations`, `obligationPayments`, `deliveries`,
  `deliverySettlements`.
- **Google Drive (facultatif, activé par appareil via `localStorage`)** : `src/lib/drive.ts` + `DriveBackupCard`. Jeton Google Identity Services en mémoire (1 h), portée `drive.file`, copie **toujours chiffrée**, envoi manuel avec avertissement si un autre appareil a une copie plus récente non reprise (`findNewerDriveBackup`, repère `gazpro.drive.seen.<dossier>` ; pas de fusion, les identifiants auto-incrémentés l'interdisent), 10 copies gardées **par appareil** (identifiant `gazpro.drive.device`, le reste à la corbeille), jeton et adresse du compte (affichée, jamais enregistrée) oubliés à la déconnexion et au verrouillage, choix du compte à chaque connexion, restauration par le même chemin que l’import. Seule exception au « rien ne sort de l’appareil » : la CSP (`vite.config.ts`) n’autorise que Google. Le client OAuth est celui d’un projet Google Cloud propre à GazPro (`187113968960-…`, Drive API activée, portée `drive.file`).
- **Limite de sécurité connue** : IndexedDB n'est pas chiffrée au repos. Le PIN protège
  l'interface, pas les fichiers du navigateur. Sauvegardes régulières recommandées.
- Sur iPhone, retirer l'icône de l'écran d'accueil peut supprimer les données : garder
  une sauvegarde à jour.

---

## 6. Fonctionnalités clés (comportements à préserver)

### Ventes et prix

- Canal comptoir ou livraison ; échange (reprise de vide) ou avec consigne ;
  paiement espèces ou crédit.
- Ordre du prix d'une ligne : **prix négocié → tarif de gros (niveau client ou quantité)
  → tarif détail** (`priceFor`). Un prix saisi par l'interface reste prioritaire.
- Le tarif retenu est figé sur la ligne (`priceTier`) : ne jamais recalculer un
  historique avec un tarif modifié plus tard.
- Numérotation `VTE-AAAA-NNNN`, `ACH-AAAA-NNNN`, `LIV-AAAA-NNNN`, `INV-AAAA-NNNN`,
  `TRF-AAAA-NNNN`.

### Livraisons et tournées

- Une commande de livraison **réserve** le stock : ni vente, ni mouvement, ni dette.
- Seule la validation livreur (`validateDelivery`) crée la vente (`saveSale` avec
  `excludeDeliveryId`), les mouvements et l'encaissement/crédit ; opération idempotente
  et refusée si la journée est clôturée.
- Regroupement par quartier, livreur affecté, appels/WhatsApp, feuille de route A4,
  statuts livrée / absente / annulée.
- Encaissement à la livraison : caisse livreur (`deliverySettlements`) ; entrée en caisse
  dépôt uniquement à la remise. Acompte à la commande : mouvement `delivery_prepayment`.
- Rôle livreur : accès uniquement à ses livraisons du jour.

### Crédit, consignes, recouvrement

- Plafond et délai par client, blocage/alerte à la vente, balance âgée.
- Relances tracées (WhatsApp/SMS/appel/visite), promesses de paiement, historique et auteur.
- Consignes anciennes (> 60 jours), rattachement des ventes avec consigne au client.
- Règlement de crédit partiel ou total depuis l'échéancier.

### Objectifs et commissions

- Objectif mensuel et taux de commission par utilisateur.
- Ventes attribuées au **nom** du compte (`sale.createdBy`) → noms uniques (insensible à la casse).
- Commission = CA × taux ; versement = store `commissionPayments` + mouvement `expense`
  (`ref: commission:<id>`) dans la même transaction, plafonné au reste dû, interdit si
  journée clôturée.

### Mode simple et droits sur les clients (22 déc. 2026)

- Réglages `simpleMode`, `voiceEnabled`, `cashDenominations`, `newCustomerCreditLimit` (désactivés / 0 par défaut). En mode simple, l'accueil (`pages/simple/`) propose quatre tuiles (`/vente`, `/recevoir`, `/encaisser`, `/fermer`), le tableau de bord complet est sur `/tableau`, le livreur garde sa navigation.
- Mots courants : libellés `simpleSell`, `simpleReceive`, `simpleCollect`, `simpleClose`, `owedToMe`, `moneyAvailable`, `moneyOut`, `salesGain`, `realGain` (modifiables dans Paramètres).
- Voix : `lib/speech.ts` (synthèse vocale de l'appareil, français ; dioula à faire plus tard avec des messages enregistrés).
- Un compte sans `customer.manage` ne choisit ni plafond, ni délai, ni tarif d'un client : plafond par défaut, ou `creditBlocked` si ce plafond vaut 0 (vérifié dans `saveCustomer`, `saveSale`, `saveDelivery`). Marge et valeur du stock réservées à `finance.view`.
- Démonstration sur dépôt neuf : crée un catalogue marqué « (démo) ».

### Droits sur mesure (22 déc. 2026)

- Droits réels = niveau (`ROLE_PERMISSIONS`, modifiable) ou profil créé, + `User.grants`, − `User.revokes` (`effectivePermissions`, `lib/permissions.ts`). Admin : tout. `data.reset` / `demo.load` ne se distribuent pas. Profils et niveaux modifiés : réglage `accessConfig` (`lib/access.ts`), sans changement de schéma. `User.role` reste le niveau de base (livreur = ses tournées seulement).
- **Ne jamais tester `role === …` pour un droit** : `useAuth().can`, ou `actorCan` / `assertRoleCan` dans la couche données. Annuler : `records.delete` (jour même), `records.voidAny` (toute date, réouvertures).
- Garde-fous dans la couche données : pas de modification de ses propres droits, pas de distribution d'un droit non possédé, pas de gestion d'un compte plus puissant, niveau Propriétaire réservé à l'administrateur (`tests/p13-access.test.ts`).

### Gardes de la couche données (29 déc. 2026)

- Toute fonction d'écriture exportée commence par `assertRoleCan` / `assertAnyCan`. Aucun écran n'écrit directement dans la base : catalogue et messages vocaux passent par `src/db/catalog.ts`. Test : `tests/p15-security.test.ts`.
- `saveSale` est gardée ; `validateDelivery` passe par `writeSale` (interne). Un livreur ne valide que ses livraisons.
- Sans `catalog.manage` ni `customer.manage`, un prix ne descend pas sous le tarif en vigueur.
- Un contrôle de solde, de stock ou de reste dû se fait **dans** la transaction qui écrit (doubles envois).
- Fichier complet de la base : `backup.export`, `backup.import` ou `data.reset` ; la copie avant mise à jour n'est pas faite pour les autres comptes.
- Import par un non-administrateur : comptes et droits locaux conservés ; les comptes inconnus arrivent désactivés.
- Un compte désactivé ou supprimé perd sa session ouverte.
- **Journal d'audit** (`src/db/audit.ts`, `recordAudit`) : prix (produits, prix négociés, tarif client), comptes et droits, codes PIN, sauvegardes et exports CSV. Jamais de code ni de prix d'achat dans le texte. Toute nouvelle écriture de ces données, ou tout nouvel export, s'y ajoute.

### Verrou de suppression (29 déc. 2026)

- `clearHistory` et `importBackup` sont réservés à l’administrateur (`backup.import` rejoint `ADMIN_ONLY`) et exigent `authorizeWipe` (`src/lib/wipe-guard.ts`) : PIN, mot de passe de suppression distinct, mot recopié ; autorisation à usage unique, contrôlée dans la couche données. L’empreinte (`settings.wipeGuard`) n’est jamais exportée et survit à l’import ; aucune récupération prévue. Toute nouvelle opération qui efface en masse appelle `consumeWipeGrant`.

### Aides à l'usage (22 déc. 2026)

- **Mise en service guidée** (`/demarrage`, `pages/Setup.tsx`, `db/setup.ts`) : relançable, ne double ni ne réécrit produits, stock ni caisse ; aucun nom ni prix proposé d'office.
- **Marques** : `Brand.color` / `Brand.photo` (data URL réduite), champs non indexés, sans changement de schéma ; toujours passer par `safeColor` / `safePhoto`.
- **Vides à rendre** (`EmptiesReturnSheet`) : document seul, aucun mouvement de stock.
- **Voix** : enregistrements `settings` `voice:<phrase>` (`lib/speech.ts`, `VOICE_PHRASES`), joués avant la synthèse française ; la CSP doit garder `media-src data:`.
- **Envoyer une copie** (`SendBackupButton`, permission `backup.export`) : partage natif, sans serveur.

### Annulations tracées (P3, conception : `DESIGN-INTEGRITE.md`)

- **Aucune écriture financière n'est supprimée** : `src/db/voids.ts` (`voidSale`, `voidPurchase`, `voidExpense`, `voidCreditPayment`, `voidSupplierPayment`, `voidCommissionPayment`, `voidEmptyReturn`, `voidCashEntry`, `reopenDay`).
- Une annulation = écritures inverses datées **du jour** (type `void`, journée d'origine intacte), document marqué `voidedAt/By/Reason`, entrée dans `auditLog` (ajout seul), le tout dans une transaction. Motif obligatoire (≥ 3 caractères).
- Refus si le solde client/fournisseur ou un stock deviendrait négatif, ou si les bouteilles ont déjà été rendues.
- Droits (`canVoidDocument`) : admin/propriétaire toujours, gérant le jour même, vendeur/livreur jamais. Contrôlé dans la couche données quand le rôle est transmis.
- Les agrégats sur documents (`report.ts`, commissions, soldes fournisseur, détentions de consignes, exports) excluent les documents annulés ; caisse et crédit se compensent par leurs écritures inverses.
- CA, marge et commissions = **gaz seul** (`gasTotal`). Frais de livraison : ligne `deliveryFees` du rapport, dans le résultat net, hors marge et hors commissions.
- Règlements client/fournisseur plafonnés au solde dû ; reprise de vide remboursée au plus la consigne détenue.

### Stock, inventaire, dépôts

- Chaque mouvement de stock porte un `warehouseId` ; dépôt actif dans
  `settings.activeWarehouseId`.
- Transfert = deux mouvements symétriques (`transfer_out` / `transfer_in`) ; total global
  inchangé. Annulation le jour même : mouvements inverses, transfert marqué `voidedAt`, journal
  d'audit ; refusée si le dépôt d'arrivée n'a plus les bouteilles.
- Dépôt principal indélébile ; dépôt avec historique de stock non supprimable.
- Inventaire = **photo** : théorique figé à l'ouverture, recalculé à la clôture ;
  clôture = un ajustement motivé + un mouvement `adjustment` par produit en écart ;
  un inventaire clôturé n'est plus modifiable, un brouillon est supprimable.

### Caisse, comptabilité, journal

- Toute écriture financière met à jour la caisse **et** le journal dans la même transaction.
- Une vente ou un achat à crédit est « hors caisse » et n'entre pas dans le total du jour.
- Clôture de caisse par journée : comptage, écart, verrouillage (`assertDayOpen`).
- Exports CSV/Excel : ventes, stock, encours clients, dépenses, marges.

---

## 7. Règles d'implémentation non négociables

1. **Aucune valeur métier codée en dur** : noms, prix, catégories, motifs, indicatifs,
   vocabulaire → réglages/données. Les libellés passent par `settings.labels`
   (`StoreLabels`, 49 termes) ; les codes internes restent stables.
2. Toute écriture datée vérifie `assertDayOpen` **avant** d'ouvrir la transaction.
3. Toute écriture financière met à jour caisse + journal dans la même transaction.
4. Tout nouveau store doit être ajouté à l'export, l'import, la purge et la validation
   de sauvegarde (versionner le schéma si nécessaire).
5. Les montants sont arrondis en FCFA entiers à l'affichage ; les calculs restent numériques.
6. Ne jamais casser la compatibilité des codes internes ni l'historique.
7. Les migrations Dexie doivent préserver les données existantes (voir v9 : création du
   dépôt principal et rattachement de tout l'historique).
8. Tester `npx.cmd tsc --noEmit` et `npm.cmd run build` avant chaque push.
9. Ne jamais ajouter de co-auteur aux commits.
10. L'interface et la documentation sont en **français**.

---

## 8. Pièges techniques connus

- **Dexie** : une transaction avec plus de 5 tables doit recevoir un **tableau** de tables.
- **`assertDayOpen`** doit être appelé **avant** la transaction (sinon
  `NotFoundError: object store was not found`).
- `db.inventories` n'a pas d'index `warehouseId` : filtrer en mémoire.
- Les `liveQuery` ne réagissent pas aux écritures IndexedDB brutes : recharger la page.
- **Cache de transformation Vite** : après certains ajouts d'exports (ex. `CardHeader`,
  `Stat`), le serveur de dev peut servir un module obsolète (`ReferenceError: CardHeader
  is not defined`). Redémarrer Vite (`Ctrl+C` puis `npm.cmd run dev`) règle le problème ;
  ce n'est pas une erreur de code.
- **PWA** : pour vérifier une mise à jour, utiliser `registration.update()` ; ne pas
  appeler `updateSW(false)` pour « vérifier » (cela active le service worker en attente).
- `formatNumber` remplace l'espace fine insécable (U+202F) par une espace insécable
  (U+00A0) pour un rendu net des montants en Newsreader.
- PowerShell peut mal afficher les accents dans la console ; les fichiers sont en UTF-8.
  Utiliser l'outil d'édition plutôt que des redirections shell pour les textes accentués.
- **Service worker** : l'installation et le mode hors ligne exigent HTTPS (ou localhost).
  Une IP LAN en HTTP ne suffit pas.
- Le bouton « Vérifier les mises à jour » est volontairement indisponible en mode
  développement (`devOptions.enabled: false`) : tester sur `npm run preview` ou sur le
  site GitHub Pages.

- **Soldes incrémentaux (H2, `src/db/aggregates.ts`)** : stock par dépôt/produit, solde de chaque mode de paiement et solde de chaque client ne sont plus recalculés en relisant toute la table : un total est gardé en mémoire avec le dernier identifiant lu, contrôlé à chaque lecture (ligne repère + nombre de lignes) et reconstruit à la moindre incohérence. **Règle à respecter** : une ligne de `stockMovements`, `cashMovements` ou `creditMovements` déjà écrite ne voit **jamais** ses montants, son mode, son produit, son dépôt ou son client modifiés (on ajoute une écriture inverse ; seuls `voidedAt` et `ref` se modifient). Tout remplacement en bloc (import, effacement) doit appeler `invalidateAggregates()`. Dans une transaction, le cache n'est jamais mis à jour (une transaction annulée ne peut pas le polluer). Pour lire ces soldes : `stockTotalsFor`, `walletTotals`, `creditTotals`, `stockFullByProduct` (lecture seule) ; ne plus faire `db.cashMovements.toArray()` pour sommer. Test de référence : `tests/p9-aggregates.test.ts`, `tests/p9-report-equivalence.test.ts` (ancien calcul complet conservé dans `tests/reference-report.ts`).
- **Liquidité et dates** : `assertWalletCovers(mode, montant, date)` vérifie aussi le solde de fin de chaque journée depuis la date de l'écriture (antidatage) ; toute annulation (`reverseCash`) est refusée si elle rendrait un portefeuille négatif. **Coût** : `Product.purchasePrice` est le coût moyen pondéré, `lastPurchasePrice` le dernier prix payé (pré-remplissage des achats). **Inventaire** : chaque ligne porte `countedAtMovementId` ; l'écart se calcule sur le théorique au moment du comptage. **Numéros de documents** : 6 chiffres (`VTE-2026-000001`), les anciens gardent 4 chiffres. **Dates** : utiliser `dayKey()`, jamais `toISOString().slice(0, 10)`.
- **Rôles** : `assertRoleCan(role, permission)` retombe sur le rôle de la session (`src/lib/actor.ts`, tenu à jour par `AuthProvider`) quand l'appelant n'en transmet pas ; sans session, l'application (`requireActor()` dans `main.tsx`) refuse ; les tests et scripts restent libres. Une opération ouverte à tous (changer son PIN : `changeOwnPin` ; premier compte : `createFirstAdmin`) ne passe pas par `users.manage`. **Commissions** : un mois terminé se fige (`freezeCommissionMonth`, ou au premier versement) dans `settings` sous `commission:frozen:AAAA-MM` ; CA et taux ne bougent plus. **Bénéfice réalisé** : premier entré, premier sorti (`purchaseLots`, `unpaidCostBetween` dans `results.ts`). **Modales** (`ui.tsx`) : focus piégé et restitué, confirmation de fermeture si un champ a été saisi (`guardClose`, champs `type=search` ignorés). **`Field`** relie son libellé au premier champ contenu. Aucune taille de texte sous 12 px ; texte secondaire = `slate-500` ou plus foncé (contraste ≥ 4,5:1).
- `computeReport` lit seulement la période demandée (index `date`, marge d'un jour) ; les consignes ne lisent que les ventes `with_bottle`.

---

## 9. Design system « carnet de dépôt »

Objectif : éviter le look « SaaS généré par IA », donner une identité éditoriale et
chaleureuse de carnet de comptoir.

- **Palette** (`src/index.css`) :
  - papier `#f1eee7`, surface ivoire `#fdfbf6`, encre `#1e252d` ;
  - gris chauds redéfinis (`slate-900 #24211c`, `slate-500 #82786a`…) ;
  - `brand-*` bleu pétrole (`brand-950 #16262a`, `brand-800 #2a4349`, `brand-700 #305158`) ;
  - `clay-*` ocre brûlé (`clay-500 #b9762e`, `clay-700 #81481f`) ;
  - rouge réservé au destructif.
- **Typographie** : titres, titres de cartes, modales, chiffres clés et `.figure` en
  **Newsreader** (serif) ; texte courant en **Instrument Sans** ; badges/micro-libellés
  en petites capitales espacées.
- **Détails** : grain de papier via `body::before` (SVG turbulence), rayons 4–6 px,
  ombres quasi nulles, overlays `bg-ink/55`, sidebar pleine encre, connexion sobre en une colonne centrée (sans accroche).
- **Composants porteurs** : `PageHeader`, `CardHeader`, `Stat` (case sobre d’un bandeau de totaux, classe `statBandCls`, sans icône),
  `Badge`, `EmptyState`, `Modal`, `Segmented`, `Button`.
- Totaux de Stock, Livraisons, Clients, Inventaire, Dépôts et tableau de bord en bandeaux
  `Stat` ; graphique 7 jours (jour courant en ocre).
- À éviter (effet « appli générée ») : cartes à filet coloré, pastilles d’icônes sur les totaux,
  écran de connexion en deux volets avec slogan.
- Captures desktop 1440×900 et mobile vérifiées ; 0 erreur console.

---

### Thèmes au choix (25 déc. 2026)

- Douze thèmes : Carnet (défaut), Nuit, Plein soleil, Lagune, Palmeraie, Latérite, Flamme, Néon, Aurore, Béton, Pagne, Hibiscus (Nuit, Flamme, Néon, Aurore sont sombres). Choix **par compte** (`User.theme`, sans changement de schéma) depuis « Apparence » (menu du compte ou Paramètres) ; l'appareil garde le dernier pour l'écran de connexion (`lib/theme.ts`).
- Couleurs : Carnet dans `index.css`, les autres dans `themes.css` (surcharge des variables `--color-*` via `data-theme`).
- **Règles pour tout nouvel écran** : pas de couleur en dur ni `bg-white` (utiliser `bg-surface`) ; un aplat foncé à texte blanc porte `tone-solid` (sinon illisible en Nuit, où les échelles sont inversées) ; un document imprimable porte `paper-doc` (toujours clair).
- Contrastes vérifiés par `tests/themes.test.ts`.

---

### Navigation et tactile (25 déc. 2026)

- **Retour du téléphone** : toute `Modal` se ferme avec « retour » (`src/lib/back-close.ts`, entrée « garde » dans l’historique), avec la confirmation de saisie. Ne pas mettre l’état ouvert d’une fenêtre dans l’adresse ; un lien direct (`?section=`) est lu puis effacé.
- **Au doigt** (`pointer: coarse`, `index.css`) : boutons, champs et listes font au moins 44 px ; un lien texte à toucher porte `pointer-coarse:min-h-11`.
- `.grid > *` a `min-width: 0` et `Segmented` passe à la ligne : aucune page ne doit glisser de côté à 360 px.


## 10. Vérifications déjà effectuées

- `npx.cmd tsc --noEmit` : OK.
- `npm.cmd run build` : OK, **74 entrées précachées** (~1,1 Mo) (23 déc. 2026).
- `npm.cmd test` : **180 tests** verts, 23 fichiers (23 déc. 2026).
- Smoke test des 11 routes : toutes s'affichent, **0 erreur console**.
- Design : captures desktop (connexion, tableau de bord, vente, stock, livraisons,
  clients, comptabilité, achats, inventaire, dépôts, équipe, paramètres) et mobile.
- Mises à jour PWA : test complet sur build de production (v1 → v2) : détection,
  bandeau, rechargement, version active, session et données conservées.
- Site GitHub Pages : page 200, manifeste PWA valide (**0 erreur d'installabilité**),
  service worker actif sur `/gazpro/`, **rechargement hors ligne OK**, 0 erreur console.
- Base de développement locale (navigateur de test uniquement, pas dans le dépôt) :
  v9, 129 ventes, un dépôt « Dépôt principal », inventaire `INV-2026-0001` clôturé.
  **Le PIN admin de ce navigateur de test n'est pas connu : ne pas se déconnecter de
  ce compte.** Tester les PIN sur un compte secondaire.
- Ne pas confondre ces données de test locales avec des données du dépôt Git : la base
  n'est jamais versionnée.

---

## 11. Prochaines étapes possibles

P2 (voir `ROADMAP.md`) :

- Synchronisation optionnelle multi-appareils (le local reste la référence).
- Intégrations mobile money (Orange Money, MTN MoMo, Wave) et rapprochement.
- Application livreur dédiée (hors ligne, synchronisation différée).
- Tableaux de bord avancés : rotation, marge par produit, saisonnalité.
- Gestion des bouteilles par numéro de série (traçabilité).

Finitions utiles : rappel de sauvegarde (dernière export), écran d’accueil
« première mise en service » encore plus guidé, vérification d’accessibilité clavier,
tests automatisés (Vitest/Playwright) si l’on veut sécuriser les règles métier.

---

## 12. Conventions de travail pour la suite

- Lire `README.md`, `ROADMAP.md` et ce fichier avant de coder.
- Français pour l'interface, les libellés, les messages et les commits.
- **Pas de co-auteur dans les commits** (demande explicite de l'utilisateur).
- Committer et pousser sur `main` déclenche le déploiement : vérifier le build avant.
- Ne pas committer `node_modules/`, `dist/`, ni de données locales/sauvegardes JSON.
- Ne jamais exposer de PIN, de données clients ou de secrets dans le dépôt.
- Toute modification de schéma doit être une migration réversible/preservante et mise à
  jour dans la sauvegarde.
- Mettre à jour `README.md` / `ROADMAP.md` quand un comportement ou une version change.
