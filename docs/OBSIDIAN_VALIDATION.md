# Vérification Obsidian Rim-Light — 2026-12-29

> Ce rapport documente l’application déployée sur `21980c3`. Les captures et ce rapport sont ajoutés dans un commit documentation postérieur, sans changement applicatif.

## État final

- Branche : `arena/e3b42c8c-siagents`.
- Application validée localement puis déployée : `21980c3a26ff97d32a444f2b16237684206f9bd5` (`21980c3`).
- Deployment Vercel final : `dpl_B4Soqh3MxKNJsZjMVSzbaK6GmstU`, projet `siagents`, cible `production`, `READY/PROMOTED`, alias `siagents.vercel.app` attribué.
- Le premier deployment de refonte `dpl_D9iBCybExkVYnWuvTh3Kzr3En8dg` a révélé `TS2339` sur `SupabaseAuthClient.getUser` dans la vérification serverless Vercel. Le type structural a été corrigé, les validations locales ont été relancées, puis le deployment final ci-dessus a été construit. L’erreur n’apparaît pas dans la fenêtre de vérification serverless du deployment final.

## Canari et routes publiques lus

`GET https://siagents.vercel.app/api/version` a retourné :

```json
{"build":"21980c3a26ff97d32a444f2b16237684206f9bd5","sha":"21980c3a26ff97d32a444f2b16237684206f9bd5","branch":"21980c3a26ff97d32a444f2b16237684206f9bd5","date":"Non vérifié","env":"production"}
```

Le champ `branch` contient le SHA parce que le deployment a été demandé par commit SHA. Les routes `/`, `/workflow` et `/studio/engineering` ont été relues sur l’alias public et affichent respectivement le Hub Obsidian, l’éditeur Workflow et l’Atelier vierge sans géométrie de démonstration.

## Validation locale du commit final

- Typecheck Turbo **20/20**, typecheck serverless vert.
- Tests unitaires **71/71** ; Sync **5/5**, API **8/8**.
- Lint Turbo **11/11**, ESLint complémentaire vert.
- Build Turbo **11/11**, Vite **2 600 modules**.
- Size Limit : initial **158,76 kB gzip**, lazy **33,41 kB**, CSS initial **20,41 kB**.
- Contrastes Obsidian et Blueprint : paires testées AA.
- Playwright final : **35/35** à 1920, 1440, 1280, 768 et 390 px.
- DAG local : 4 nœuds, 3 liens, exécution réussie, `area: 5000 mm²`, `errors: []`.
- Mesure Chromium : LCP **1 084 ms** ; coalescing **60 opérations / 3 001,6 ms / 60,63 FPS** ; 5 opérations restaurées depuis IndexedDB ; rollback distinct ; mouvement réduit respecté ; aucun débordement horizontal ; `errors: []` dans `.cache/final-verification.json`.

Captures locales livrables : `docs/captures/obsidian/hub.png`, `docs/captures/obsidian/atelier-3d.png`, `docs/captures/obsidian/workflow-dag.png` et `docs/captures/obsidian/workflow-execution.png`. Les captures responsive et le rapport machine restent dans `.cache/`.

## Ce qui ne marche pas encore / non vérifié

- Supabase reste `local_only`. La migration, le Storage privé et la RPC transactionnelle n’ont pas été appliqués à un projet distant ; les tests RLS A/B contre Supabase ne sont donc pas validés.
- Les providers IA et agents distants ne sont pas configurés. Canva n’a produit aucun design ou export.
- Le worker JSCAD `new Function` nécessite encore une revue de sécurité indépendante ; ce n’est pas une sandbox système certifiée.
- Chromium du sandbox ne peut pas joindre `siagents.vercel.app` (`ERR_CONNECTION_CLOSED`). Les captures sont donc locales, pas des captures du domaine de production.
- L’outil web lit le HTML et le JavaScript de production, mais ses lectures des URLs WebP/SVG renvoient HTTP 500 et le sandbox ne permet pas de relever les en-têtes HTTP bruts. Les assets sont bien présents dans `apps/web/dist/assets/theme/` ; leur statut HTTP public reste à vérifier dans un navigateur réseau.
- Aucun test de charge, aucune certification WebGL multi-appareils et aucun rollback de production n’ont été exécutés pendant cette validation.
