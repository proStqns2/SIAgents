# AGENTS.md — Règles de travail NEXUS-CAD LAB

La source de vérité du produit est `docs/MASTER_PLAN.md`. Toute modification doit respecter les règles R1–R10 ci-dessous.

## Règles absolues

- **R1 — Preuve avant « terminé »** : ne pas déclarer un lot terminé sans parcours vérifié dans un navigateur réel aux largeurs 1920, 1440, 1280, 768 et 390 px, `tsc --noEmit` vert, build propre, tests unitaires et E2E verts, console sans erreur, et `/api/version` visible avec le SHA de build en production.
- **R2 — Une version vivante** : `1 fichier = 1 rôle = 1 version vivante`. Ne jamais créer de fichier `*V2`, `*New`, `*Old`, `*Legacy`, `*Backup` ou `*Copy`. Migrer les fichiers existants au lieu de les dupliquer.
- **R3 — Mesurer avant de décider** : tout choix structurant doit être mesuré (gzip, LCP, INP, CLS, FPS, durée de build) et documenté dans un ADR sous `docs/adr/`.
- **R4 — Aucune simulation trompeuse** : aucun résultat codé en dur présenté comme calculé, aucun `try/catch` silencieux. Une fonction non implémentée porte le badge **`bientôt`** ; un résultat non vérifié porte **`Non vérifié`**.
- **R5 — Déterminisme avant IA** : les calculs géométriques, physiques, cinématiques, électriques, orbitaux et CSG fonctionnent sans clé API. L’IA est optionnelle et ses sorties sont validées par Zod v4.
- **R6 — Secrets serveur uniquement** : aucune clé API côté client et aucune clé dans une URL, dans Git ou dans les logs. `ARENA_API_KEY` est lue uniquement dans `process.env.ARENA_API_KEY` côté serveur ; les autres secrets sont limités aux variables serveur : `GEMINI_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `HF_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY`, `GPU_WORKER_URL`, `GPU_WORKER_TOKEN`.
- **R7 — Anti-bloat** : ne pas cloner de dépôts géants C++/Electron/poids IA dans le dépôt déployé. Ne conserver que des paquets npm/pip légers, des patterns d’architecture, des schémas JSON et des algorithmes ciblés, avec crédits et licences dans `docs/credits.md`.
- **R8 — Human-in-the-Loop** : aucune proposition IA ne modifie directement le modèle actif. Toujours afficher un diff structuré avec les actions **Accepter / Rejeter / Inspecter**.
- **R9 — SVG/HTML non injecté brut** : ne jamais injecter du SVG ou HTML généré par un LLM dans le DOM sans passer par JSON Zod, un moteur vectoriel déterministe et `sanitizeSvg`.
- **R10 — Transparence** : chaque rapport de fin de lot contient une section **« Ce qui ne marche pas encore »**.

## Contraintes du monorepo

- Travail uniquement sur la branche active fournie par la session ; ne pas changer de branche.
- Conserver un lockfile pnpm unique et Node 20/22 ; utiliser `pnpm` pour les scripts du monorepo.
- Les imports entre features sont interdits ; les frontières sont appliquées par dependency-cruiser.
- Les modules lourds (`three`, Monaco, JSCAD/Manifold, Rapier, PixiJS, elkjs, export PDF) sont chargés paresseusement avec `import()` ou `React.lazy`.
- Le client et le serveur partagent uniquement les schémas Zod v4 et leurs types.
- Les ateliers s’ouvrent sur un environnement vierge réel et constructible ; aucune démo, aucun exemple figé et aucune donnée mockée.
- Les interfaces et les messages utilisateur sont en français, sauf les noms techniques imposés par la spécification.

## Commandes de validation

```bash
pnpm typecheck
pnpm test
pnpm lint
pnpm build
pnpm test:e2e
```

Pour un Chromium fourni hors du cache Playwright, définir `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` ; ne jamais enregistrer de binaire ou de secret dans le dépôt.

Les tests E2E Playwright et les mesures de performance doivent être ajoutés au pipeline avant de revendiquer la conformité R1/R3. Toute limitation de vérification doit être explicitée, jamais masquée.
