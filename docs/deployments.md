# Déploiement et rollback

## Vercel

- Le projet `siagents` est lié à `proStqns2/SIAgents` et utilise l’alias public `https://siagents.vercel.app`.
- `vercel.json` fixe `pnpm install --frozen-lockfile`, `pnpm build` et `apps/web/dist` comme sortie.
- Une réécriture SPA renvoie les routes applicatives vers `/index.html`, en excluant `/api` et `/assets`. Elle corrige le chargement direct de `/studio/engineering`.
- Région préférée : `cdg1`, avec `fra1` en alternative documentée.
- Les fonctions IA ont `maxDuration: 60` et `memory: 1024` dans la configuration.
- Les variables IA, Supabase et GPU restent côté serveur.
- Les en-têtes CSP, HSTS, nosniff, anti-framing, Referrer-Policy, Permissions-Policy et noindex sont configurés dans `vercel.json`.

## Validation Vercel du 2026-12-29

- Le preview `dpl_9KAhXSnozB2XY3y722obvXj3LG5q` et les deployments de production ont été construits avec les settings Vite explicites `framework: vite`, `buildCommand: pnpm build`, `installCommand: pnpm install --frozen-lockfile` et `outputDirectory: apps/web/dist`.
- La production corrigée `eed89eef12a8cf43bfd4f7bd698acdd9ea780453` a été validée avec `READY/PROMOTED`. Le canari `GET https://siagents.vercel.app/api/version` retourne ce SHA, la branche `arena/e3b42c8c-siagents` et `env:"production"` ; la date reste explicitement `Non vérifié`.
- `GET https://siagents.vercel.app/studio/engineering` sert l’Atelier avec le workspace vierge et `Document lié · révision 0`, sans géométrie de démonstration.
- Le bundle de production local a passé **35/35** parcours Playwright aux cinq largeurs. Le domaine Vercel lui-même n’a pas pu être testé avec Chromium depuis ce sandbox.

### Rollback mesuré

- Rollback de `eed89ee` vers le deployment précédent `ac0af78` : `dpl_76dCiLkA4dQwbGguWT9YV1GYtRKV`, `READY/PROMOTED`, build **47,45 s**, alias attribué après **49,13 s** depuis la création. Le canari public est alors revenu à `ac0af78428e42988bcde1c0dec344de32761fff9`.
- Restauration de `eed89ee` : `dpl_5WABdk2TaZKhaif5EdcBFNBSgMT7`, `READY/PROMOTED`, build **48,08 s**, alias attribué après **49,50 s** depuis la création. Le canari et `/studio/engineering` ont été revérifiés sur cette version corrigée.
- Ces mesures sont inférieures à deux minutes pour la bascule du deployment et de son alias. Elles ne constituent pas un test de charge ou de disponibilité continue.

## Refonte Obsidian — validation locale du 2026-12-29

La refonte Obsidian Rim-Light est validée localement (typecheck, tests, lint, build, contrastes, Size Limit et **35/35 E2E**), mais **aucun nouveau deployment de production n’a été appelé** à la date de cette note. La dernière production connue reste `dpl_6vGiL7iLxX2mADJZkRmTQqrCiuK1` (`cd6153b`). Après commit/push de la branche active, le deployment autorisé doit être reconstruit depuis le SHA validé puis revérifié sur l’alias public. Voir `docs/adr/0006-obsidian-rim-light-et-validation-locale.md` pour les mesures et les limites.

## Limites et actions restantes

- Les settings globaux du projet Vercel restent configurés en Next.js. La mise à jour via le connecteur a été refusée (`409`) ; les deployments manuels ci-dessus ont donc dû fournir les settings Vite explicitement. Les futurs deployments Git automatiques doivent être revérifiés après correction dans le dashboard Vercel.
- Un premier redeploy de production a échoué avec `NEXT_NO_VERSION` avant ce contournement ; il n’a pas été promu. Le deployment Vite suivant a réussi.
- Le test Playwright du domaine Vercel est **Non vérifié** : Chromium du sandbox ne peut pas joindre `vercel.app` (`ERR_CONNECTION_CLOSED`), tandis que l’outil web a permis de lire le canari et la route Atelier.
- Les en-têtes HTTP bruts effectifs sur la production sont **Non vérifiés** avec les outils disponibles ; leur configuration dans les routes Vercel est présente, mais non assimilée à une mesure HTTP.
- Les URLs de deployment individuelles peuvent demander une connexion Vercel (SSO). L’alias public `siagents.vercel.app` a été utilisé pour les lectures web.
- Aucun appel à un provider IA réel n’a été fait. Services Python/GPU, Supabase et collaboration restent non configurés ou à développer.

## Canari local

`/api/version` expose le SHA, la branche, la date et l’environnement. Les valeurs inconnues sont marquées `Non vérifié`, jamais inventées. Le pied de page affiche le même identifiant de build.

Un redémarrage local a validé `GET /api/version` en HTTP 200, directement sur Fastify et via le proxy Vite. Un canari en mode production local a également été vérifié, directement et via le proxy, avec refus d’une origine arbitraire.
