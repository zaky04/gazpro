# GazPro — Conception de l'intégrité (phase P2 du plan de correction)

> Livrable de la phase P2 de `PLAN-CORRECTION.md`. **Aucun code, aucune migration écrite.**
> À valider par vous avant la phase P3. Bugs visés : B1, B2, B2b, B5, B6, B8, B9, B13, S9.
> Sources : `AUDIT.md` et lecture des fonctions de suppression de `src/db/db.ts`.

## 1. Principe

**On n'efface plus jamais une écriture financière : on l'annule.** Une annulation ajoute des
écritures inverses, marque le document d'origine et laisse une ligne dans un journal d'audit.
La somme des mouvements (caisse, crédit, stock) reste juste sans aucun filtre, et l'historique
complet est conservé.

## 2. Modèle d'annulation

**Choix recommandé : drapeau + écritures inverses** (plutôt que drapeau seul ou écriture inverse seule).

- Documents annulables : `sales`, `purchases`, `expenses`, `emptyReturns`, `commissionPayments`,
  `supplierPayments`, et les règlements de crédit (`creditMovements` de type règlement).
- Trois champs optionnels sur ces documents : `voidedAt`, `voidedBy`, `voidReason`.
  Absent = non annulé, donc les données existantes restent valides sans réécriture.
- À l'annulation, dans **une seule transaction** : on ajoute les mouvements inverses
  (`cashMovements`, `creditMovements`, `stockMovements`) avec la référence `void:<ref d'origine>`
  et la **date du jour de l'annulation**, puis on pose le drapeau et on écrit le journal d'audit.
- Un document annulé ne peut plus être modifié ni annulé une seconde fois (opération idempotente).
- Les écritures d'origine ne sont jamais supprimées ni modifiées.

**Pourquoi dater l'annulation du jour même** : une journée clôturée reste figée et son comptage de
caisse reste vrai. L'annulation d'une vente d'hier apparaît comme une sortie de caisse d'aujourd'hui.
Cela évite d'avoir à rouvrir des journées.

## 3. Règles de cohérence (B2, B2b, B6, B13)

| Cas | Règle |
| --- | --- |
| Annuler une vente à crédit qui a des règlements | **Refusé** : annuler d'abord les règlements (message explicite). |
| Annuler un approvisionnement dont les pleines sont déjà vendues | **Refusé** si le stock du dépôt deviendrait négatif. Même contrôle pour les vides. |
| Annuler une vente en échange | **Refusé** si le stock de vides deviendrait négatif. |
| Règlement de crédit ou de fournisseur | Plafonné au solde dû (pas de surpaiement). Montants arrondis (`Math.round`). |
| Reprise de vide avec remboursement | Quantité ≤ bouteilles détenues par le client ; remboursement ≤ consigne détenue (S9, B13). |
| Écart de caisse livreur (B7, phase P4) | Hors périmètre ici. |

## 4. Journal d'audit

Nouveau store `auditLog`, **en ajout seul** (aucune fonction de modification ni de suppression) :
`id`, `at`, `userId`, `userName`, `action` (`void`, `reopen_day`, `import`, `reset`, `user_change`…),
`entity`, `entityId`, `ref`, `reason`, `summary` (texte court, pas d'instantané complet).
Écrit **dans la même transaction** que l'opération. Lisible par administrateur et propriétaire.
Les journées rouvertes (`deleteDayClosure`) exigent un motif et sont journalisées.

## 5. Auteur par identifiant (B5)

Ajout de `createdById` (optionnel) sur `sales`, `cashMovements`, `creditMovements`, `stockMovements`,
`emptyReturns`. `createdBy` (nom) reste pour l'affichage. Les commissions et objectifs utilisent
`createdById` s'il existe, sinon le nom (anciennes données). Renommer un compte ne casse plus rien.

## 6. Chiffre d'affaires et frais de livraison (B8, B9)

- **CA et marge = `gasTotal` partout** (`salesStatsFor` et `report.ts` n'ont plus qu'une définition).
  La consigne n'est jamais un revenu.
- **Frais de livraison** : ligne séparée « Frais de livraison » dans les rapports, comptée dans le
  résultat net, **hors marge gaz** et hors commissions (voir question 2).
- Les documents annulés sont exclus du CA, de la marge et des commissions. Les rapports de caisse,
  eux, lisent les mouvements (original + inverse) et restent corrects. Une ligne « Annulations »
  informe quand une journée affichée contient des ventes annulées plus tard.

## 7. Règle des suppressions

| Reste supprimable (pas d'impact financier) | Devient « annuler » seulement |
| --- | --- |
| Relances, prix négociés, inventaire brouillon, client ou dépôt ou produit sans historique | Ventes, achats, dépenses, règlements (client, fournisseur), commissions, reprises de vide, entrées de caisse |

`deleteCashEntry` devient une annulation. Les transferts restent supprimables le jour même
(mouvements de stock seulement, déjà le cas), avec ligne d'audit.

## 8. Schéma v10 et migration

- Nouveau store `auditLog` (`++id, at, action, entity`). Les autres changements sont des champs
  optionnels : **aucune donnée à réécrire**, l'historique reste identique.
- Migration : rattachement de `createdById` en rapprochant `createdBy` d'un utilisateur au nom
  unique (insensible à la casse) ; sinon on laisse vide et le nom sert de repli.
- Règle n° 4 : `auditLog` ajouté à l'export, l'import, la purge et la validation de sauvegarde ;
  version de sauvegarde 10, les fichiers v9 restent importables. La remise à zéro est journalisée
  puis efface le journal en dernier, après l'export automatique prévu en phase P5 (S5).
- Retour arrière : les nouveaux champs sont ignorés par l'ancien code ; pas de rétrogradation Dexie,
  donc la sauvegarde v9 exportée avant la mise à jour sert de filet.

## 9. Tests à écrire d'abord (phase P3)

Annuler une vente comptant, puis crédit, avec règlement (refusée) ; achat dont les pleines sont
vendues (refusé) ; journée clôturée (écritures inverses au jour courant, journée d'origine intacte) ;
double annulation ; règlement supérieur au solde ; remboursement supérieur à la consigne ;
renommage de compte sans perte de commission ; aller-retour de sauvegarde v10 ; migration v9→v10 sur
une base peuplée.

## 10. Décisions qui vous reviennent

1. **Qui peut annuler, et quand ?** Proposition : vendeur jamais ; gérant le jour même ; propriétaire
   et administrateur à tout moment ; motif toujours obligatoire.
2. **Commissions** : sur le gaz seul (proposition), ou aussi sur les frais de livraison ?
3. **Vente à crédit avec règlements** : refuser l'annulation (proposition, plus sûr) ou annuler en
   cascade règlements compris ?
4. **Date des annulations** : jour de l'annulation (proposition) ou date d'origine, ce qui obligerait
   à rouvrir la journée clôturée ?
5. **Journal d'audit** : visible par administrateur et propriétaire seulement (proposition) ?
