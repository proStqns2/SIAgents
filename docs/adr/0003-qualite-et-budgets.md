# ADR 0003 — Audits bloquants du Lot 0

## Contexte

Les budgets et les frontières doivent être vérifiés par des outils, pas par des assertions de rapport.

## Décision

- `size-limit` mesure les chunks JS/CSS produits par Vite avec gzip.
- `dependency-cruiser` refuse les cycles, les imports UI dans le noyau et les imports entre features.
- Playwright exécute le même parcours aux largeurs 1920, 1440, 1280, 768 et 390 px.

## Conséquences

Les audits sont ajoutés aux scripts racine et à la CI. Si un navigateur ou un service n’est pas disponible, le rapport doit le mentionner comme Non vérifié plutôt que de déclarer R1 respecté.
