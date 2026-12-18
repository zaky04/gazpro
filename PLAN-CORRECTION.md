# GazPro — Plan de correction et choix du modèle par phase

> Basé sur `AUDIT.md` (références B…, S…, M…). Objectif : corriger au meilleur coût en tokens.
> Règles du projet inchangées (`CLAUDE.md`) : français, `tsc` + `build` avant chaque push, jamais de co-auteur.

## Principe d'économie

1. **Une session neuve par phase** : ne pas traîner l'historique. Chaque brief ci-dessous est autonome.
2. **Ne lire que ce qui sert** : dire au modèle de lire la section d'`AUDIT.md` concernée et les fichiers listés, pas tout le dépôt.
3. **Tests d'abord** : un test qui échoue décrit le bug mieux que 2 000 mots, et évite les allers-retours.
4. **Le plus petit modèle capable** : Haiku pour le mécanique, Sonnet pour l'implémentation courante, Opus uniquement pour la conception et la relecture des zones à risque (argent, migration, sécurité).
5. **Un commit par phase**, build vert, puis push (déploiement automatique).

## Vue d'ensemble

| Phase | Contenu | Modèle | Pourquoi ce modèle |
| --- | --- | --- | --- |
| **P0** Filet de sécurité | Vitest + `fake-indexeddb`, transformer les 2 scripts de reproduction en tests rouges | **Sonnet 5.5** | Code de test directif, scripts déjà écrits. |
| **P1** Corrections rapides | B25 inventaire, B27 démo, B19/B32/B10 WhatsApp unifié, B26 reçu, B20 erreurs avalées, B21 dates, B24 import sans admin, S11 PIN triviaux, B35 | **Sonnet 5.5** | Logique métier localisée, tests déjà là. |
| **P1b** Mécanique | B30 dépendances, B33 icônes, B34 README, version, `.gitignore`, libellés B31 simples, Dependabot | **Haiku 5.5** | Petites éditions sans risque, vérifiées par `tsc`. |
| **P2** Conception intégrité | Schéma v10 : annulation tracée (`voidedAt/By/Reason`), journal d'audit, `createdById`, règle des suppressions | **Opus 5.5** | Décision structurante + migration qui ne doit rien casser. Sortie : un court document de conception, pas de code. |
| **P3** Mise en œuvre intégrité | B1, B2, B2b, B5, B6, B8, B9, B13, S9 selon la conception P2 | **Sonnet 5.5** | Exécution guidée par la conception et les tests. |
| **P4** Concurrence et droits | B3, B4 (transactions), S1/S13 (garde de rôle dans `db.ts`), B7 (écart livreur) | **Sonnet 5.5**, relecture **Opus 5.5** | Sujet subtil : relecture ciblée seulement du diff. |
| **P5** Durcissement local | S2 sauvegarde chiffrée, S4/S5 sauvegarde auto avant import/reset, S7 verrou d'inactivité, S6 CSP, S10 ErrorBoundary, S14 dialogues internes | **Sonnet 5.5** ; crypto relue par **Opus 5.5** | Le chiffrement est la seule partie à risque. |
| **P6** Métier Abidjan | M1–M13 selon vos réponses (§7 d'`AUDIT.md`) | **Sonnet 5.5** après décision de votre part | Dépend de vos réponses ; ne pas coder avant. |
| **P7** Multi-appareils | Architecture de synchronisation (M1) | **Opus 5.5** pour la conception, puis **Sonnet 5.5** | Chantier le plus coûteux : conception d'abord, décision, ensuite seulement le code. |
| **Gate** Relecture finale | `/code-review` sur chaque phase touchant l'argent (P1, P3, P4) | **Opus 5.5** | Une relecture ciblée coûte moins qu'un bug de caisse en production. |

Je n'ai pas affecté Fable 5.2 : je n'ai aucune mesure de son rapport coût/qualité sur ce projet, donc je ne le recommande pas sans test.

## Détail et critères de fin

### P0 — Filet de sécurité (Sonnet)
- Ajouter `vitest`, `fake-indexeddb` en dépendances de développement et un script `npm test`.
- Convertir les scénarios de `probe.mts` / `probe2.mts` (B1, B2, B2b, B6, B8, B9, B13, B25, B27, B3, B24) en tests **qui échouent aujourd'hui**.
- Ajouter `npm test` et `npm audit --omit=dev` à `deploy.yml`.
- Fin : `npm test` rouge uniquement sur les bugs connus, build vert.

### P1 — Corrections rapides (Sonnet)
Ordre : B25 → B27 → WhatsApp → B26 → B24 → S11 → B20/B21/B35.
- B25 : comptage vide par défaut, clôture refusée tant que tout n'est pas compté.
- B27 : démo uniquement sur base vide, sans toucher produits ni clients existants, sans caisse fictive, sans comptes.
- Fin : les tests correspondants passent, aucun test précédent ne casse.

### P1b — Mécanique (Haiku)
Brief type : « Corrige uniquement les points B30, B33, B34 d'AUDIT.md ; n'ouvre aucun autre fichier ; lance `tsc`. » Si Haiku hésite sur un point, le renvoyer à Sonnet plutôt que d'insister.

### P2 — Conception de l'intégrité (Opus)
Livrable court (une page) : modèle d'annulation (écriture inverse ou drapeau `voided*`), journal d'audit, impact sur export / import / purge / validation (règle n° 4), migration v10 qui conserve l'historique, comportement des rapports sur les écritures annulées. À valider par vous avant P3.

### P3 / P4 / P5 (Sonnet, relecture Opus)
Une session par bloc, tests d'abord. Demander à Opus de relire **seulement** `git diff` de la phase, avec la liste des bugs visés, et de répondre par « corrigé / non corrigé / régression » pour chacun.

### P6 et P7
Pas de code avant vos réponses aux six questions de la §7 d'`AUDIT.md`. Pour P7, commencer par une conception comparant au moins : (a) rester local avec export/import de journaux, (b) serveur de synchronisation léger. À trancher selon le nombre de téléphones et le réseau réel du dépôt.

## Ordre conseillé et durée indicative

P0 → P1 + P1b (en parallèle, fichiers différents) → P2 → P3 → P4 → P5 → Gate → (réponses métier) → P6 → P7.
Les phases P0 à P1b suffisent pour supprimer les risques les plus visibles (stock fantôme, démo destructrice, WhatsApp). Comptez quelques jours pour P0–P1b, environ une semaine pour P2–P3.

## Ce que je ne fais pas sans votre accord
Aucun commit ni push, aucune modification de schéma, aucun changement de droits, avant que vous ayez validé la phase concernée.
