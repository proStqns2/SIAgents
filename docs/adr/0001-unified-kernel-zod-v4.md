# ADR 0001 — Noyau unifié et Zod v4

## Contexte

Le dépôt contenait un package `core` avec des contrats Zod v3 et une API sous `apps/api`. La spécification impose une source de vérité unique, Zod v4 et une séparation client/serveur.

## Décision

Migrer le package existant vers `packages/unified-kernel` et l’API vers `services/api`, sans copie concurrente. Les six contrats canoniques sont définis dans `packages/unified-kernel/src/schemas.ts`; les contrats existants sont réexportés depuis ce module.

## Conséquences

- Tous les imports sont migrés dans la même passe.
- Les tests de schéma et le typecheck doivent passer avant d’ajouter de nouvelles features.
- Les modules lourds restent hors du chunk initial.

## Mesure requise

Comparer le nombre de packages, le chunk gzip initial et les tests de contrat avant/après. Les valeurs sont à mesurer au Lot 0 ; aucune valeur n’est inventée.
