# ADR 0005 — Worker JSCAD/Three.js et HITL

Date : 2026-12-29
Statut : implémenté, validé localement et déployé en production Vercel ; limites de vérification documentées

## Contexte

Le MASTER_PLAN impose une exécution CAD réelle sans démo, un calcul déterministe sans clé API et une mutation du modèle uniquement après validation humaine. Les modules JSCAD et Three.js sont lourds et ne doivent pas être chargés dans le bundle initial.

## Décision

- Exécuter `main(params)` dans un Web Worker JSCAD avec timeout maximal de 5 s.
- Valider la source avec une whitelist AST avant `new Function` : uniquement les fonctions JSCAD injectées, `params`, les déclarations locales et un sous-ensemble de `Math`. Refuser les constructeurs, imports, `this`, accès calculés, réseau/DOM et nondéterminisme.
- Créer les paramètres avec un prototype nul et ne jamais réexécuter la source dans le thread principal.
- Transférer le maillage réel (positions, normales, indices) au renderer Three.js.
- Charger l’Atelier et Three.js en lazy ; conserver le shell 2D initial.
- Valider toute proposition IA ou import JSON par Zod v4, puis afficher un diff structuré avant **Accepter**.
- Persister le blueprint accepté dans `CadDocument.engineeringBlueprint` ; les revisions et Undo/Redo HITL partagent l’historique du document canonical.
- Produire STL/OBJ/GLB/JSCAD depuis la même exécution JSCAD, sans géométrie de fallback.

## Mesures et validation du 2026-12-29

- Typecheck : 18 tâches Turbo + serverless ; lint/build : 10 tâches.
- Tests unitaires : **60/60** (CAD 6, noyau 13, cinématique 9, électronique 13, API 7, web 12).
- Playwright : **35/35** aux largeurs 1920, 1440, 1280, 768 et 390 px, en développement et sur le bundle de production local.
- Build web : 2 116 modules ; chunk initial 493,92 kB (156,99 kB gzip Vite), Atelier 535,10 kB (137,63 kB gzip), worker 478,47 kB avec le parseur AST.
- Size Limit : initial **161,16 kB gzip** (< 170), lazy sélectionné **33,41 kB** (< 80), CSS initial **9,1 kB** (< 40).
- Tests analytiques RC/RL, conditions initiales non nulles, grands pas et dernier pas partiel ; tests d’évasion AST et refus sans géométrie de fallback.
- Canari local en mode production : `/api/version` retourne le SHA Git et `env:"production"`, directement et via le proxy ; une origine arbitraire est refusée.
- Production Vercel antérieure à la refonte Obsidian : build `READY/PROMOTED`, canari avec le SHA déployé, route SPA `/studio/engineering` et rollback/restauration en moins de deux minutes vérifiés. Les identifiants et durées sont consignés dans `docs/deployments.md`.

## Limites et risques

La whitelist AST et l’isolement du Worker réduisent fortement l’exposition, mais `new Function` ne constitue pas une preuve formelle de sandbox système. Une revue de sécurité indépendante et des tests d’évasion supplémentaires sont encore requis avant de qualifier le worker de sandbox sécurisé.

Les mesures LCP/INP/CLS/FPS, la validation ISO 3952 complète et les 12 mécanismes de référence restent à faire. Le provider IA réel reste non validé. Le test Playwright du domaine Vercel et la vérification brute des en-têtes HTTP effectifs restent **Non vérifiés** ; les settings globaux Vercel doivent aussi être corrigés pour fiabiliser les futurs deployments Git automatiques.
