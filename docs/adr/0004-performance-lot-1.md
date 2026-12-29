# ADR 0004 — Mesure du bundle et chargement différé du Lot 1

- Date : 2026-12-29
- Statut : décision technique prise sur mesures gzip/build ; preuves navigateur et production non closes.

## Contexte

L’intégration de TanStack Router/Query, de la palette `cmdk`/Radix et du design system a fait passer le build de production au-dessus du budget initial. Le glob Size Limit initial incluait également le chunk `Viewport`, pourtant chargé paresseusement. Les mesures doivent donc distinguer l’entrée initiale des chunks différés avant toute décision structurelle.

## Mesures

Environnement : Node 22, pnpm 10.15.0, Vite 6. Les valeurs ci-dessous sont des mesures locales, pas des résultats de production.

| Mesure | Avant séparation | Après séparation |
|---|---:|---:|
| JavaScript initial, somme gzip des entrées `index` + `react` | 181,74 kB | **158,21 kB** |
| Chunks différés `Viewport` + `CommandPalette`, somme gzip | 33,49 kB | **33,41 kB** |
| Size Limit avec l’ancien glob incluant tous les JS | **191,05 kB** — échec à 170 kB | — |
| CSS initial | 7,46 kB | **7,46 kB** |
| Build Vite web | 6,39 s | **6,09 s** |
| Build Turbo forcé, 7 tâches sans cache | — | **20,94 s** |

La première mesure de 191,05 kB était donc un faux dépassement pour l’entrée initiale, mais la véritable entrée initiale dépassait aussi le budget avant le chargement différé de la palette. Aucun budget n’a été augmenté pour masquer ce résultat.

## Décision

- `Viewport` est chargé avec `React.lazy` ; la palette `cmdk`/Radix est importée dynamiquement via `@nexus-cad/ui/command-palette` et montée seulement lorsque `commandPaletteOpen` est vrai.
- Size Limit mesure les entrées `index-*.js` et `react-*.js` séparément des chunks `Viewport-*.js` et `CommandPalette-*.js`.
- Les budgets restent **170 kB gzip pour l’initial JS**, **80 kB gzip pour les chunks différés actuels**, et **40 kB gzip pour le CSS**. Le shell complet devra être mesuré séparément avant le Lot 2.
- Les imports lourds futurs (Three.js, JSCAD, Monaco, Rapier, PixiJS, elkjs, PDF) resteront derrière `import()`/`React.lazy`.

## Preuves et limites

- Build Turbo forcé : 7/7 tâches réussies, 0 cache.
- Typecheck : 12/12 tâches ; tests unitaires : 17/17 tests ; lint : 7/7 tâches.
- Audit de dépendances : aucune violation, 64 modules et 108 dépendances cruisés.
- Size Limit après build forcé : initial JS **158,21 kB**, chunks lazy **33,41 kB**, CSS **7,46 kB**.
- LCP, INP, CLS, FPS et zéro erreur console : **Non vérifié**, Chromium n’a pas pu être installé (`ECONNRESET` vers `cdn.playwright.dev`).
- `/api/version` local et proxy Vite : HTTP 200 ; production Vercel : **Non vérifié**.
- Rollback de moins de deux minutes : **Non vérifié**.

## Ce qui ne marche pas encore

- Aucun parcours réel aux largeurs 1920/1440/1280/768/390 px n’a été exécuté.
- Les métriques LCP/INP/CLS/FPS et la console navigateur ne sont pas mesurées.
- Le canari et le rollback ne sont pas validés en production Vercel.
- Les ateliers 3D, solveurs domain-spécifiques, agents IA et exports industriels restent non implémentés.
