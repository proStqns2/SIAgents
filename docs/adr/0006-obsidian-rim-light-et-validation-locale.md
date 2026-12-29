# ADR 0006 — Obsidian Rim-Light et validation locale finale

Date : 2026-12-29  
Statut : implémenté et validé localement ; déploiement de production non encore réalisé

## Décision

La refonte utilise les tokens Obsidian et Blueprint, Tailwind v4, Radix/cmdk, Motion lazy et des routes séparées pour Hub, Atelier et Workflow. Le workbench existant est conservé. React Flow reste en `12.9.2` ; Three.js et les workers restent lazy. Les assets sont servis localement, sans dépendance à Canva pour un asset non créé. Supabase reste `local_only`.

## Mesures du 2026-12-29

- Typecheck : **20/20** tâches Turbo, plus le typecheck serverless.
- Tests unitaires : **16/16 tâches Turbo**, **71 tests** au total. Sync : **5/5** ; API : **8/8**.
- Lint : **11/11** tâches Turbo ; ESLint complémentaire sur `api`, `playwright.config.ts` et `e2e`.
- Build : **11/11** tâches Turbo. Vite transforme **2 600 modules**.
- Size Limit : JavaScript initial **158,76 kB gzip** (budget 170), lazy **33,41 kB** (80), CSS initial **20,41 kB** (40).
- Contraste automatisé : les paires Obsidian et Blueprint testées passent au minimum AA.
- Playwright final sur le code validé : **35/35**, un worker, aux largeurs 1920, 1440, 1280, 768 et 390 px.
- Captures Chromium : rapport `.cache/final-verification.json`. LCP **1 084 ms** ; coalescing **60 opérations en 3 001,6 ms, 60,63 FPS**, avec une opération non coalescée ; cinq opérations restaurées depuis IndexedDB après redémarrage ; rollback distinct (`pendingAfterRollback: 6`) ; mouvement réduit respecté ; aucun débordement horizontal sur Hub, Atelier et Workflow ; `errors: []`.
- DAG : quatre nœuds et trois liens, exécution locale réussie, `area: 5000 mm²`, viewport recadré, sans erreur console. Le solide Atelier est généré depuis le code JSCAD importé et validé ; il ne s’agit pas d’une géométrie de démonstration.

Les scripts et captures sont locaux dans `.cache/`. Ils ne sont pas commités. Le rapport mesure une session Chromium/SwiftShader, pas un test de charge ou une certification WebGL multi-appareils.

## Ce qui ne marche pas encore

- La migration `supabase/migrations/20261229000000_obsidian_core.sql`, le Storage privé et la RPC transactionnelle n’ont pas été appliqués à un projet Supabase distant. Les tests RLS A/B ne peuvent donc pas être validés contre Supabase tant que ce service n’est pas initialisé avec une base de test.
- Les providers IA et agents distants ne sont pas configurés. Les parcours IA validés sont des imports et commandes locaux ; aucune réussite d’agent distant n’est affirmée.
- Le worker JSCAD `new Function` reste une frontière de sécurité à faire auditer, pas une sandbox système certifiée.
- Canva n’a été utilisé pour aucun design ou export. Aucun visuel n’est attribué à Canva.
- La production Vercel n’a pas encore été remplacée par cette refonte. Le déploiement de `dpl_6vGiL7iLxX2mADJZkRmTQqrCiuK1` reste la dernière production connue, avant commit et déploiement de cette validation.

## Déploiement

Après ce commit et son push sur `arena/e3b42c8c-siagents`, le déploiement de production autorisé doit être construit depuis ce SHA validé. Le canari public `/api/version`, les routes Hub/Atelier/Workflow et les captures du build déployé doivent être revérifiés avant de déclarer la refonte déployée. Un rollback vers `dpl_6vGiL7iLxX2mADJZkRmTQqrCiuK1` reste disponible.
