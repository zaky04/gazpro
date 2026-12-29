# GazPro — Gestion de dépôt de gaz

Application de gestion pour un dépôt de bouteilles de gaz butane (Côte d'Ivoire) :
stock de bouteilles **pleines et vides**, **échanges avec consigne**, **livraisons
fournisseurs**, **ventes à crédit**, **marges** et **comptabilité**.

Pensée pour le terrain : **fonctionne hors ligne**, sur **téléphone et PC**, sans
serveur. Chaque membre de l'équipe se connecte avec **son propre code PIN** et
dispose des droits correspondant à son rôle. Toutes les données restent sur
l'appareil.

> **Reprise du projet** : voir `CLAUDE.md` (état, architecture, déploiement,
> décisions et règles à préserver).

---

## Sommaire

- [Fonctionnalités](#fonctionnalités)
- [Comptes, rôles et droits](#comptes-rôles-et-droits)
- [Démarrage rapide](#démarrage-rapide)
- [Installer l'application (PWA)](#installer-lapplication-pwa)
- [Utilisation au quotidien](#utilisation-au-quotidien)
- [Données et sauvegarde](#données-et-sauvegarde)
- [Stack technique](#stack-technique)
- [Structure du projet](#structure-du-projet)
- [Scripts](#scripts)

---

## Fonctionnalités

### Recherche générale

**Rechercher** (menu sur PC, loupe en haut sur téléphone, ou Ctrl+K) retrouve les ventes, clients, produits, livraisons, règlements, achats, dépenses, mouvements de caisse, dettes, reprises, transferts et inventaires : par numéro, nom, téléphone, produit, montant ou date (25/12/2026). Chacun ne voit que ce que ses droits autorisent.

### Stock

- Suivi séparé des **bouteilles pleines** et **vides**, par fournisseur
  (PETROCI, PETRO IVOIRE…) et par modèle (6 kg, 12,5 kg, 25 kg…).
- Stock calculé à partir d'un **journal de mouvements** : chaque vente,
  livraison, reprise ou ajustement laisse une trace consultable.
- **Seuil d'alerte** par produit et alertes sur le tableau de bord.
- **Ajustements d'inventaire** motivés (casse, perte, erreur de comptage…).
- **Reprise de bouteilles vides** chez un client, avec remboursement de consigne.

### Ventes

- Deux modes de vente :
  - **Échange** : le client rapporte une bouteille vide, il repart avec une pleine
    (pas de consigne à payer).
  - **Avec consigne** : le client garde la bouteille, la consigne est encaissée.
- Panier multi-produits, quantités, remise, client facultatif.
- Paiement **comptant** ou **à crédit** : dans ce dernier cas, le client est
  obligatoire et sa dette augmente du montant de la vente.
- **Reçu imprimable** après chaque vente, avec la mention du crédit et du reste dû.
- **Annulation tracée** d'une vente : remise en stock et écriture inverse en caisse (rien n'est
  effacé), motif obligatoire, journal d'audit. Refusée si elle laisserait un solde négatif (crédit
  déjà réglé en partie, bouteilles déjà vendues).

### Clients & crédit

- Fiches clients avec téléphone, notes et historique complet des opérations.
- Suivi des **créances** : total dû, nombre de débiteurs, fiche détaillée par
  client avec les ventes à crédit et les règlements.
- **Encaissement partiel ou total** d'une dette : le règlement est crédité en
  caisse et la créance diminue automatiquement.
- Une **reprise de bouteilles vides** pour un client endetté est d'abord imputée
  sur sa dette ; seul le solde éventuel est remboursé en espèces.
- Suppression d'un règlement possible avec correction de la caisse et de la dette.

### Approvisionnement

- Livraison par fournisseur : bouteilles pleines reçues, bouteilles vides
  rendues, prix d'achat unitaire.
- Le **prix d'achat du produit est mis à jour** automatiquement.
- Suppression d'une livraison avec **annulation du stock et de la caisse**.

### Comptabilité

- Chiffre d'affaires, coût des marchandises, **marge brute**, dépenses,
  **résultat net** et trésorerie.
- Filtres de période : aujourd'hui, 7 jours, 30 jours, mois en cours, tout.
- **Journal des opérations** (ventes, livraisons, dépenses, consignes,
  règlements de crédit, mouvements de caisse manuels) : chaque ligne indique
  **qui a réalisé l'opération** — et **export CSV**.
- Suivi des **dépenses par poste**, des **créances clients** et des **consignes
  en circulation**.
- Graphiques : ventes des 7 derniers jours, évolution des ventes, performance
  par produit.

### Trésorerie, banque et résultats

- **Trésorerie** (Comptabilité → onglet *Trésorerie*) : l'argent réellement présent. Vous choisissez la durée d'une
  période comptable (semaine, quinzaine, mois ou nombre de jours, dans *Paramètres*). En fin de période, on
  verse les espèces en banque, on compte la caisse et on clôture : le comptage est reporté sur la période suivante
  et l'écart est tracé. Une période clôturée est verrouillée ; l'administrateur ou le propriétaire peut la rouvrir
  (motif obligatoire, inscrit au journal d'audit).
- **Banque** : chaque versement (ou retrait) sort les espèces de la caisse et alimente le solde bancaire. On ne peut
  pas verser plus que les espèces en caisse. Un versement se corrige par une annulation, jamais par suppression.
- **Résultats** (menu *Résultats*) : le dépôt gagne-t-il de l'argent ? Compte de résultat (chiffre d'affaires, coût
  d'achat, marge brute, charges par catégorie, commissions, résultat net), comparaison avec la période précédente,
  six derniers mois, seuil de rentabilité, et situation à ce jour (caisse, banque, stock, créances, dettes).
  Cette page est distincte de la trésorerie : une vente à crédit compte dans le résultat mais pas dans la caisse.
- **Choisir une date** : la comptabilité (résumé, journal, exports), l'historique des approvisionnements et le journal d'audit proposent un sélecteur *Date…* : un jour ou une plage quelconque, avec des flèches pour passer au jour précédent ou suivant. Le journal affiche « Le point » (une ligne par type d'opération), les actions tracées de la période et un filtre par type (ventes, achats, dépenses…).
- **Liquidité** : une sortie d'argent est refusée si le portefeuille ne contient pas assez : la caisse ne peut jamais être négative. Sans argent disponible, on enregistre un apport ou on passe à crédit.
- **Dettes & créances** (Comptabilité → onglet *Dettes & créances*) : ce qu'on vous doit (clients à crédit, avances) et ce que vous devez (fournisseurs, salaires, loyer, factures, emprunts), chaque ligne avec son motif et l'action qui l'a engendrée. Rien ne touche la trésorerie avant un règlement, qui entre ou sort par le portefeuille choisi.
- **Bénéfice réalisé** : deux chiffres sont affichés, le résultat calculé à la vente et le bénéfice réalisé. Une
  marchandise prise à crédit fournisseur ne dégage un bénéfice effectif qu'une fois le fournisseur remboursé.
- **Portefeuilles** : un approvisionnement, un règlement fournisseur ou une dépense peut se payer en espèces ou par
  mobile money. Le **transfert entre portefeuilles** (caisse ⇄ Wave, etc.) déplace l'argent sans toucher aux ventes ni
  aux dépenses ; les frais éventuels sont comptés en dépense.

### Paramètres

La page affiche une case par rubrique ; chacune s'ouvre en sous-fenêtre (le bouton « retour » du téléphone la ferme).

- Informations du dépôt (nom, gérant, téléphone, adresse) affichées sur les reçus.
- Gestion des **fournisseurs** et des **produits** (prix d'achat, prix de vente,
  consigne, seuil d'alerte, activation/désactivation).
- **Utilisateurs et droits** : création des comptes, choix du rôle, activation ou
  désactivation, réinitialisation du PIN (selon les droits).
- **Mon compte** : chaque utilisateur peut changer son propre code PIN.
- **Sauvegarde JSON** (export / import) et **jeu de données de démonstration**.
- Installation de l'application (PWA) depuis le navigateur.

---

## Comptes, rôles et droits

Au **premier lancement**, l'application demande de créer le compte
administrateur (nom + code PIN de 4 à 8 chiffres). Ce compte sert ensuite à
ouvrir l'application et à créer les autres utilisateurs.

| Rôle | Accès |
| --- | --- |
| **Administrateur** | Accès complet : opérations, comptabilité, paramètres, utilisateurs, sauvegardes, remise à zéro et démonstration. |
| **Propriétaire** | Tout le dépôt (opérations, comptabilité, paramètres, personnel) sauf la remise à zéro et le chargement de la démonstration. Ne peut pas modifier un compte administrateur. |
| **Gérant** | Ventes, stock, reprises, achats, clients et crédit, comptabilité, catalogue et paramètres du dépôt. Pas d'accès aux comptes utilisateurs, aux sauvegardes ni à la remise à zéro. |
| **Vendeur** | Tableau de bord, ventes, stock, reprises, clients et règlements de crédit. Pas d'accès aux achats, à la comptabilité ni aux paramètres. |
| **Livreur** | Uniquement ses livraisons du jour : itinéraire, appels, encaissement et confirmation de remise. Pas d'accès au stock, aux achats, à la comptabilité ni aux fiches clients. |

- Chaque personne possède **son propre PIN** : les opérations enregistrent le nom
  de l'utilisateur qui les a réalisées.
- Les PIN sont **hachés localement** en **PBKDF2-SHA256** (sel aléatoire,
  210 000 itérations) : ils ne sont jamais stockés en clair ni envoyés sur
  internet. Cinq codes erronés verrouillent la connexion 60 secondes.
- La session expire automatiquement après **12 heures** ou à la **déconnexion**
  (menu du compte, en haut à droite sur PC, dans le menu latéral sur mobile).
- Un administrateur actif est toujours conservé : impossible de supprimer ou de
  désactiver le dernier compte administrateur.

---

### Droits sur mesure et profils

Ces niveaux sont des réglages de départ. Dans **Paramètres → Utilisateurs & droits → Droits et profils** :

- **modifier les droits d'un niveau** (par exemple ce que peuvent faire tous les vendeurs), puis
  « Rétablir » pour revenir aux droits d'origine ;
- **créer un profil** (« Vendeur de confiance »…) qui fonctionne comme un gérant, un vendeur ou un
  livreur, et l'attribuer sur la fiche d'un utilisateur ;
- **ajuster une seule personne** : sur sa fiche, « Droits de cette personne… » ajoute ou retire des
  droits (le vendeur A peut, pas le vendeur B).

Garde-fous : l'administrateur garde toujours tout ; personne ne modifie ses propres droits ; on ne
donne pas un droit que l'on n'a pas, et l'on ne gère pas (PIN, suppression) un compte qui en a plus
que soi ; seul un administrateur modifie le niveau Propriétaire.

## Démarrage rapide

Prérequis : [Node.js](https://nodejs.org) 20 ou plus récent.

```bash
npm install
npm run dev
```

L'application s'ouvre sur <http://localhost:5173>.

Pour produire et tester la version optimisée :

```bash
npm run build
npm run preview
```

> Sous Windows/PowerShell, si `npm` est bloqué par la politique d'exécution,
> utilisez `npm.cmd` (`npm.cmd install`, `npm.cmd run dev`…).

---

## Installer l'application (PWA)

L'application se comporte comme une application native une fois installée et
fonctionne ensuite **sans connexion internet**.

### Android (Chrome)

1. Ouvrir l'application dans Chrome.
2. Menu **⋮** → **Installer l'application** (ou **Ajouter à l'écran d'accueil**).
3. Confirmer.

### iPhone / iPad (Safari)

1. Ouvrir l'application dans Safari.
2. Bouton **Partager** → **Sur l'écran d'accueil**.
3. Confirmer.

### PC (Chrome / Edge)

1. Ouvrir l'application.
2. Icône **Installer** dans la barre d'adresse, ou menu → **Installer GazPro**.
3. L'application s'ouvre dans sa propre fenêtre.

### Mises à jour

L'application vérifie automatiquement les mises à jour au démarrage et à chaque
retour sur l'écran (si l'appareil est en ligne). Quand une nouvelle version a
été téléchargée en arrière-plan, un bandeau **« Nouvelle version prête »**
propose de **Recharger** — rien n'est jamais rechargé automatiquement pendant
une opération. La vérification peut aussi être lancée à la main depuis
**Paramètres → Application → Vérifier les mises à jour**. Les données locales
(IndexedDB) sont conservées lors de la mise à jour.

Pour héberger la version de production, servez le dossier `dist/` depuis
n'importe quel hébergement statique (GitHub Pages, Netlify, serveur local…).
Le routeur utilise des URL en `#` : aucune configuration de réécriture n'est
nécessaire.

---

## Utilisation au quotidien

1. **Premier lancement** : créer le compte administrateur, puis **Paramètres →
   Utilisateurs & droits** pour ajouter le propriétaire, le gérant et les
   vendeurs avec leurs codes PIN.
2. **Paramètres → Informations du dépôt** : renseigner le nom du dépôt.
3. **Paramètres → Produits & prix** : ajuster les prix d'achat, de vente et de
   consigne de chaque modèle (les valeurs fournies sont des exemples).
4. **Approvisionnement** : enregistrer la livraison du fournisseur (pleines
   reçues, vides rendues).
5. **Nouvelle vente** : choisir le mode (**échange** ou **avec consigne**), le
   paiement (**espèces** ou **crédit**), ajouter les produits au panier,
   encaisser, imprimer le reçu si besoin.
6. **Clients & crédit** : créer les fiches clients, suivre les dettes et
   enregistrer les règlements (partiels ou totaux).
7. **Comptabilité** : suivre la marge, les dépenses, les créances et la caisse ;
   saisir les dépenses et les mouvements de caisse.
8. **Paramètres → Sauvegarde** : exporter régulièrement le fichier JSON.

> Les prix livrés au premier lancement sont des **valeurs d'exemple** : pensez à
> les remplacer par vos tarifs réels avant d'utiliser l'application en production.

---

## Apparence

Chaque compte choisit son thème dans **Apparence** (menu du compte, ou Paramètres) : Carnet (par défaut), Nuit, Plein soleil, Lagune, Palmeraie, Latérite, Flamme, Néon, Aurore, Béton, Pagne ou Hibiscus. Le choix suit la personne à chaque connexion sur l'appareil. Les reçus et les documents imprimés restent clairs.

## Données et sauvegarde

- Toutes les données sont stockées **localement** dans le navigateur
  (**IndexedDB**, base `gazpro-db`). Aucune donnée n’est envoyée sur internet, sauf la copie Google Drive chiffrée que vous demandez (voir ci-dessous).
- La sauvegarde JSON **version 9** inclut toutes les données : clients,
  mouvements de crédit, utilisateurs (noms, rôles et PIN hachés), livraisons,
  tournées, remises de caisse, relances, commissions, prix négociés,
  inventaires, dépôts et transferts. L'import est validé avant écriture et
  remplace toutes les données existantes. Si la personne qui importe n'est pas
  administrateur, les comptes, codes PIN et droits de l'appareil sont conservés ;
  les comptes présents seulement dans le fichier sont ajoutés désactivés.
- La copie de sécurité faite avant une mise à jour n'est téléchargée que pour un
  compte autorisé à sauvegarder.
- Le **journal d'audit** (Comptabilité) note aussi les changements de prix, de
  comptes, de droits et de codes PIN, ainsi que les sauvegardes et exports.
- Les données sont liées à **l'appareil et au navigateur** : elles ne sont pas
  synchronisées entre le téléphone et le PC.
- **Limite de sécurité** : la base IndexedDB n'est pas chiffrée au repos. Le PIN
  protège l'accès à l'interface, pas les fichiers du navigateur. Utilisez un
  compte système protégé et exportez régulièrement une sauvegarde.
- **Effacer les données du navigateur supprime la base.** Exportez une
  sauvegarde JSON depuis **Paramètres → Exporter la sauvegarde**.
- Sur iPhone, les données d'une application ajoutée à l'écran d'accueil peuvent
  être supprimées si l'icône est retirée : gardez une sauvegarde à jour.

---

### Google Drive (facultatif)

**Paramètres → Google Drive → Activer**, puis **Envoyer sur Drive** ou **Restaurer depuis Drive**.
Chacun choisit son compte Google ; la carte affiche l’adresse connectée et permet d’en changer.
Plusieurs appareils peuvent partager un compte : avant un envoi, GazPro avertit si un autre appareil
a envoyé une copie plus récente. Une restauration remplace les données, sans fusion.
La copie est toujours chiffrée avec un mot de passe (irrécupérable s’il est perdu). Les 10 dernières de
chaque appareil sont gardées, les plus anciennes vont à la corbeille. L’application ne voit que les fichiers qu’elle a
créés. L’envoi est manuel : sans serveur, Google ne permet pas de sauvegarde automatique fiable.

Réglage unique dans Google Cloud (projet du client OAuth) : activer **Google Drive API**, ajouter la
portée `drive.file` à l’écran de consentement, et déclarer l’adresse du site dans les « origines
JavaScript autorisées ». Un autre client peut être fourni à la compilation (`VITE_GOOGLE_CLIENT_ID`).

### Protection contre l’effacement

Effacer l’historique et importer (ou restaurer) une sauvegarde sont réservés à l’administrateur, avec son PIN,
un **mot de passe de suppression** distinct et le mot `EFFACER` ou `REMPLACER`. Définissez ce mot de passe dès la
mise en service (**Sauvegarde & données**) et notez-le : il ne peut pas être récupéré. Cette protection ne couvre
pas l’effacement des données du site depuis les réglages du navigateur ou du téléphone.

## Stack technique

| Outil | Rôle |
| --- | --- |
| React 19 + TypeScript | Interface |
| Vite 8 | Build et serveur de développement |
| Tailwind CSS 4 | Styles |
| Dexie 4 (IndexedDB) | Base de données locale |
| React Router 7 (`HashRouter`) | Navigation |
| vite-plugin-pwa (Workbox) | Application installable et hors ligne |
| lucide-react | Icônes |

---

## Structure du projet

```text
src/
  db/
    types.ts      Types des entités (produits, ventes, mouvements…)
    db.ts         Base Dexie + opérations métier (stock, caisse, ventes…)
    seed.ts       Données initiales (fournisseurs, produits)
    demo.ts       Jeu de données de démonstration
  lib/
    format.ts     Formats FCFA, dates, pourcentages
    dates.ts      Utilitaires de dates et périodes
    report.ts     Calculs comptables et créances
    hooks.ts      Hooks (stock, caisse, paramètres, rapport, clients…)
    backup.ts     Export / import JSON, remise à zéro
    install.ts    Invite d'installation PWA
    auth.ts       Hachage des PIN et session locale
    auth-context.tsx  Contexte d'authentification (AuthProvider/useAuth)
    permissions.ts    Rôles et matrice des droits
  components/     Interface partagée (boutons, cartes, modales, reçu, auth…)
  pages/          Tableau de bord, Vente, Livraisons, Clients, Stock, Dépôts, Inventaire,
                  Achats, Comptabilité, Équipe, Paramètres
  App.tsx         Routes
  main.tsx        Point d'entrée et initialisation de la base
public/           Icônes et favicon
tests/            Tests Vitest de la logique métier (base IndexedDB simulée)
```

---

## Scripts

| Commande | Description |
| --- | --- |
| `npm run dev` | Serveur de développement |
| `npm run build` | Vérification TypeScript + build de production dans `dist/` |
| `npm run preview` | Prévisualisation du build de production |
| `npm test` | Tests de non-régression (Vitest + `fake-indexeddb`) |

---

## Remarques

- Application **mono-appareil** : la synchronisation multi-appareils n'est pas
  incluse. Les comptes et les données sont propres à chaque appareil.
- Le stock et la caisse sont **recalculés** à partir des mouvements. Les opérations
  financières ne se suppriment plus : elles s'**annulent** (écriture inverse du jour,
  motif obligatoire, journal d'audit visible dans Comptabilité). Gérant : le jour même ;
  propriétaire et administrateur : à tout moment ; vendeur et livreur : jamais.
- Version `0.3.0`.

## Mode simple

Pour les personnes qui lisent peu : **Paramètres → Options du magasin → Mode simple**. L'accueil montre quatre grandes tuiles (vendre, réception de gaz, encaisser une dette, fermer la journée), les montants se saisissent billet par billet avec la monnaie à rendre en grand, et la fermeture répond « La caisse est juste » ou « Il manque … ». L'option **Lire les montants à voix haute** utilise la voix française du téléphone.

Un vendeur ne peut plus ouvrir seul un crédit ni donner le tarif de gros à un nouveau client.

### Démarrer un magasin

Sur un magasin sans produit, l'accueil propose **Préparer mon magasin** (aussi dans **Paramètres → Options du magasin**) : une question par écran (nom, fournisseur, marques et leur couleur, tailles, prix, bouteilles présentes, argent en caisse). On peut le relancer pour ajouter une marque ou une taille : ce qui existe n'est ni doublé ni réécrit.

### Reconnaître les marques

Dans **Paramètres → Marques**, touchez le carré à côté d'une marque pour choisir sa couleur ou une photo de la bouteille. Ce repère apparaît sur les boutons de vente et de réception.

### Vides à rendre

**Stock → Vides à rendre** prépare un bon par marque, à imprimer ou à envoyer par WhatsApp. Il ne change pas le stock : les vides sortent à l'enregistrement du gaz reçu.

### Messages vocaux dans votre langue

Avec la lecture à voix haute activée, **Paramètres → Messages dans votre langue** permet d'enregistrer chaque phrase (dioula ou autre) avec sa propre voix. Les montants restent dits en français.

### Envoyer une copie

Quand le téléphone le permet, le rappel de sauvegarde et la fermeture de journée du mode simple proposent **Envoyer une copie** (WhatsApp, Drive…), pour les comptes administrateur et propriétaire. Il n'y a pas de sauvegarde automatique ni de partage des données entre téléphones : cela demanderait un serveur.
