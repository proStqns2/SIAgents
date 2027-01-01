# CADAM · RYAD INDUSTRIES

Application principale **CADAM / Adam.new** sur `/` : prompt IA → OpenSCAD → aperçu 3D → paramètres → exports STL/SCAD/DXF. Le routeur historique reste actif pour les ateliers d’ingénierie, de simulation et les routes Doom ; l’ancien Hub est disponible sur `/hub`.

## Démarrage

```bash
corepack enable
corepack prepare pnpm@10.15.0 --activate
pnpm install
pnpm dev
```

- Web : `http://localhost:5173` (Vite, React 19, TypeScript strict).
- API locale : `http://localhost:3001` (Fastify).
- Le navigateur utilise des URL relatives `/api/*` ; le proxy Vite contacte l’API côté serveur.
- Copier `.env.example` vers `.env` pour la configuration locale. Ne jamais committer de valeur secrète.

## Routes principales

| Route | Contenu |
| --- | --- |
| `/` | **CADAM / Adam.new**, génération texte → OpenSCAD → 3D → exports |
| `/hub` | Ancien Hub RYAD INDUSTRIES et navigation historique |
| `/robotics`, `/doom-solutions` | Routes Doom historiques conservées dans le code source |
| `/studio/cad-2d` | Shell CAD 2D déterministe |
| `/studio/engineering` | Génération IA, aperçu 3D, HITL, maillage et exports |
| `/studio/robot-builder` | Atelier robotique, Arduino et simulation physique |
| `/workflow` | Workflow DAG vérifiable |
| `/engines` | Catalogue Blender, Godot et Unreal |
| `/auth` | Sign in / Sign up e-mail et mot de passe avec Supabase |
| `/settings` | Compte, workspace, synchronisation, thème et test Arena |

## Médias et intros

Les films sont des fichiers locaux optimisés, sans dépendance au lecteur Drive au moment de l’exécution :

- `apps/web/public/home/doom-solutions-2222.mp4` : 480×534, 42,41 s, 24 fps, AAC stéréo, environ 3,5 Mo.
- `apps/web/public/robotics/dr-doom-fast.mp4` : teaser 1280×720, 24 fps, AAC stéréo, environ 635 Ko.
- `apps/web/public/robotics/sssss-intro-fast.mp4` : intro 1280×720, 15,21 s, AAC stéréo, environ 3 Mo ; la source 4K de 18,97 s est conservée.
- Les posters WebP et le logo `apps/web/public/home/ryad-industries.webp` sont servis depuis le site.

La lecture démarre en mode muet lorsque le navigateur l’exige. Les commandes natives et les boutons externes restent synchronisés pour activer la musique.

## Authentification Supabase et persistance

`AuthProvider` charge `@supabase/supabase-js` à la demande. La configuration publique requiert :

```bash
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<publishable-or-anon-key>
```

Les variables serveur `SUPABASE_URL` et `SUPABASE_ANON_KEY` restent réservées à l’adaptateur de synchronisation existant ; elles ne sont pas nécessaires pour l’authentification du navigateur :

```bash
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_ANON_KEY=<publishable-or-anon-key>
```

- La clé `SERVICE_ROLE_KEY` ne doit jamais être exposée au client Vite.
- Le trigger Supabase `on_auth_user_created` du projet cible est responsable de la création du profil, de l’espace personnel et du membership `owner`. Le client ne recrée pas ces ressources ; leur absence signale une configuration incomplète.
- Les documents sont conservés **localement dans IndexedDB**. Cette version n’active pas la synchronisation distante et ne requiert aucune variable `VITE_SUPABASE_SYNC_ENABLED` ou `VITE_SUPABASE_PROJECT_ID`.
- `supabase/migrations/20261229000000_obsidian_core.sql` documente un socle de sync/RLS pour une future migration. Il n’est pas appliqué automatiquement au build et ne doit pas être exécuté sans revue du schéma cible.

## CADAM / Adam.new

La page principale utilise le prompt paramétrique et le contrat `build_parametric_model` de CADAM. Elle ne dépend pas de l’authentification Supabase ni du billing CADAM : les clés IA sont configurées côté serveur et la compilation OpenSCAD reste locale. Voir [`docs/cadam.md`](docs/cadam.md) pour les variables, l’API et les limites. Le code dérivé de Adam-CAD/CADAM est sous GPLv3 ; sa licence est conservée dans `apps/web/src/cadam/LICENSE`.

## Atelier 3D et API IA

Dans `/studio/engineering`, Make Agents (Gemini Orchestrator) est le fournisseur par défaut ; Arena AI et Hugging Face restent sélectionnables. Le parcours Arena est : prompt → API Arena → blueprint strict Zod → inspection/diff → acceptation ou rejet HITL → exécution JSCAD dans un Web Worker → géométrie Three.js → exports STL/OBJ/GLB/JSCAD.

Configuration serveur :

```bash
ARENA_API_KEY=<secret-server-side>
ARENA_BASE_URL=https://api.arena.ai/v1
ARENA_MODEL=arena-auto
```

`auto` reste accepté comme alias historique et est converti en `arena-auto` côté serveur. Le client appelle directement `POST /v1/chat/completions`, sans choisir arbitrairement le premier modèle de `/v1/models`. Chaque requête utilise `max_tokens` pour borner la sortie ; le même timeout couvre la réception et la lecture du corps de réponse. Le nom historique `Arena_API` reste accepté en fallback pour le projet Vercel existant. Aucun secret Arena n’est lu par le navigateur. La génération Engineering utilise un délai global de 25 secondes et au maximum trois réparations automatiques. Une génération réelle nécessite une clé valide ; aucun fallback de démonstration n’est injecté.

Le worker combine isolement, timeout et whitelist AST. `new Function` n’est utilisé qu’après validation ; cela ne constitue pas une frontière de sandbox système formellement prouvée.

## CAD, solveurs et moteurs

- CAD 2D : six calques ISO, transactions, Undo/Redo, sélection, pan/zoom, OSNAP et import/export JSON.
- CAD 3D : worker JSCAD, Earcut, Three.js, OrbitControls et exports STL ASCII, OBJ, GLB et JSCAD.
- Solveurs : électronique MNA DC/AC, Thévenin/Norton DC, transitoire, torseurs cinématiques, QR/SVD et Grübler/Kutzbach.
- Blender : l’atelier Web utilise JSCAD/Three.js. Les manifests et exemples Python officiels nécessitent Blender natif pour être exécutés ; le worker Web n’exécute pas Python.
- Unreal : les sources Pixel Streaming Infrastructure publiques sous MIT sont documentées. Le moteur Unreal Engine reste soumis à l’EULA Epic Games et nécessite un runtime licencié externe.

Les manifests se trouvent dans `apps/web/public/engines/{blender,unreal}/example.nexus-project.json`, avec leurs notices de licence.

## Validation

```bash
pnpm --filter=@nexus-cad/web typecheck
pnpm --filter=@nexus-cad/web test
pnpm --filter=@nexus-cad/web lint
pnpm --filter=@nexus-cad/web build
pnpm --filter=@nexus-cad/api typecheck
pnpm --filter=@nexus-cad/api test
pnpm typecheck:serverless
pnpm exec size-limit
```

Le SDK Supabase étant chargé dynamiquement, les budgets JS initial et CSS initial restent séparés des chunks lazy. Les routes principales sont également vérifiées dans Chromium avec captures et suivi des erreurs console. La commande `pnpm run ci` exécute la validation complète, y compris les tests E2E Playwright.

Pour un deployment Vercel manuel, fournir explicitement les settings Vite si le preset global du projet est ancien :

```text
Framework: vite
Install: pnpm install --frozen-lockfile
Build: pnpm build
Output: apps/web/dist
```

## Sécurité et limites

- Aucune clé IA ou service Supabase dans le client, Git, une URL ou les logs.
- Les sorties IA passent par Zod et des moteurs déterministes ; aucun SVG/HTML brut n’est injecté.
- La conformité ISO 3952 complète, certains mécanismes et composants nonlinear restent à développer.
- La génération Arena réelle et l’inscription Supabase de production restent à valider dans l’environnement cible avec les identifiants configurés. La synchronisation distante n’est pas activée ; sa migration et ses politiques RLS feront l’objet d’une validation séparée.
- L’audit de sécurité indépendant du worker reste nécessaire.
- Les mesures Lighthouse LCP, INP, CLS et FPS ne sont pas encore mesurées.
