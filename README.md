# NEXUS-CAD LAB

Plateforme modulaire d’ingénierie 2D/3D, CAO et agents IA. Le dépôt conserve le **shell CAD 2D de Phase 1** et ajoute un incrément déterministe d’ateliers Ingénierie. Le `docs/MASTER_PLAN.md` complet n’est pas déclaré terminé.

## Démarrage

```bash
corepack enable
corepack prepare pnpm@10.15.0 --activate
pnpm install
pnpm dev
```

- Web : `http://localhost:5173` (Vite, React 19, TypeScript strict).
- API locale : `http://localhost:3001` (Fastify).
- Atelier Ingénierie : `/studio/engineering`.
- Le navigateur utilise des URL relatives `/api/*` ; le proxy Vite contacte l’API côté serveur.

## Ce qui est présent

### Shell et modèle 2D

- Document vierge validé par Zod v4, sans géométrie de démonstration injectée.
- Six calques ISO, store Zustand + Immer, transactions, révisions et Undo/Redo.
- Dessin déterministe `LINE`, `POLYLINE`, `RECT`, `CIRCLE`, `ARC`, `POINT`, `TEXT`, sélection, `MOVE`, `ERASE`, pan et zoom.
- Index spatial, grille adaptative, Dynamic Input, menu OSNAP, console CLI et palette Ctrl+K.
- Ouverture JSON locale, sauvegarde locale et téléchargement JSON.

### Atelier Ingénierie et HITL

- Workspace réellement vide au chargement ; aucun exemple ou objet par défaut.
- Import manuel de blueprint JSON et génération IA optionnelle, tous deux validés par Zod v4.
- Diff structuré avec **Accepter / Rejeter / Inspecter JSON** avant toute mutation du modèle actif.
- Undo/Redo du blueprint actif et console d’erreurs explicite.
- Le blueprint accepté est persisté dans `CadDocument.engineeringBlueprint`, avec révisions et Undo/Redo partagés avec le document 2D.
- Rendu mécanique SVG déterministe depuis le JSON, avec symboles simplifiés et mention **Non vérifié ISO 3952**.

### CAD réel

- Nouveau package `@nexus-cad/cad-kernel`.
- Exécution de `main(params)` JSCAD dans un Web Worker avec timeout de 5 s et whitelist AST stricte (identifiants, appels, propriétés et syntaxes).
- Conversion des polygones JSCAD en `BufferGeometry` Three.js par Earcut.
- Rendu Three.js avec caméra ajustée aux bornes réelles, OrbitControls et libération des ressources.
- Exports STL ASCII, OBJ, GLB et JSCAD calculés depuis la géométrie exécutée.
- Les sources avec accès dynamique/réseau/DOM/nondéterministe sont refusées avant compilation ; des tests d’évasion couvrent les contournements. Une audit de sécurité indépendante reste nécessaire pour qualifier une frontière de sandbox système.

### Solveurs déterministes

- Électronique MNA DC et AC pour R/L/C, sources V/I et GND.
- Thévenin/Norton DC avec sources désactivées et test de charge.
- Transitoire R/L/C par intégration trapézoïdale, avec durée, pas et conditions initiales obligatoires ; raffinement interne par convergence pour les grands pas et validation analytique RC/RL.
- Puissances complexes P/Q/S et facteur de puissance.
- Cinématique par torseurs simples, transport de Varignon, rang QR et SVD, Grübler/Kutzbach.
- Les boucles, certaines liaisons ISO et les composants D/OPAMP/SWITCH sont refusés explicitement.

### API IA serveur

- Routes Fastify et Vercel : `POST /api/ai/generate-engineering`, `GET /api/ai/health`.
- `ARENA_API_KEY` est lue uniquement dans `process.env` côté serveur ; `ARENA_BASE_URL` et `ARENA_MODEL` sont optionnels.
- Contrats Zod stricts pour la requête, le blueprint et la réponse.
- Support multimodal Base64, timeout global de 5 s et au maximum trois corrections automatiques.
- Erreurs HTTP/Zod avec chemin, ligne et colonne lorsqu’elles sont disponibles ; aucun fallback de démonstration.
- `GET /api/version` expose les métadonnées de build réelles ou `Non vérifié`.

## Validation exécutée le 2026-12-29

```bash
pnpm typecheck       # 18 tâches Turbo + serverless : réussie
pnpm test            # 60 tests unitaires : réussis
pnpm lint            # 10 tâches Turbo + ESLint API/E2E : réussie
pnpm build           # 10 tâches Turbo : réussie
pnpm audit:dependencies
pnpm exec size-limit
pnpm test:e2e        # 35 parcours Playwright : réussis (dev et bundle production local)
```

Les E2E couvrent 1920, 1440, 1280, 768 et 390 px, le workspace vierge, le HITL synchronisé au document, le CAD/Three.js, les quatre exports, le transitoire RC analytique, le rendu mécanique SVD, la MNA DC et le refus d’une source dynamique sans fallback, avec zéro erreur console. Le Chromium de test a été fourni temporairement par `@sparticuz/chromium` via `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`, car le téléchargement Playwright standard avait échoué.

Mesures Size Limit : JavaScript initial **161,16 kB gzip** (limite 170), lazy sélectionné **33,41 kB**, CSS initial **9,1 kB**. Le build web produit aussi un chunk Atelier lazy et un worker JSCAD séparé (478,47 kB avec le parseur AST).

## Arborescence principale

```text
apps/web/src/features/engineering/  # Atelier, HITL, API client, CAD et analyses
packages/cad-kernel/               # JSCAD, worker, Three.js et exports
packages/domain-electronics/       # MNA, équivalents DC et transitoire
packages/domain-kinematics/        # Torseurs, QR/SVD et Grübler
packages/unified-kernel/           # Contrats Zod v4 partagés
services/api/src/ai/               # Routeur Arena côté serveur
api/ai/                            # Adaptateurs Vercel
```

## Sécurité et géométrie

- Aucune clé IA n’est exposée au client, dans une URL, dans Git ou dans les logs.
- Le LLM ne peut pas injecter de SVG/HTML brut : les sorties passent par JSON Zod et des moteurs déterministes.
- Les coordonnées et résultats sont saisis par l’utilisateur ou calculés par les solveurs ; aucun nombre de solver n’est inventé par le LLM.
- Les erreurs de validation et les fonctions indisponibles sont visibles ; aucun `try/catch` ne les masque.
- Le Worker combine isolement de thread, timeout et whitelist AST ; `new Function` reste utilisé seulement après cette validation, sans prétendre à une preuve formelle de sandbox système.

## Ce qui ne marche pas encore

- Aucun appel à un provider Arena réel n’a été fait : la clé n’est pas configurée et la connectivité fournisseur reste **Non vérifiée**.
- La conformité ISO 3952 complète, les 12 mécanismes de référence, les boucles cinématiques et la validation croisée QR/SVD restent à compléter.
- Thévenin/Norton AC, les composants nonlinear D/OPAMP/SWITCH et les exports CSV/Bode ne sont pas implémentés.
- OpenSCAD/transpileur, aérospatiale, SysML, SimLab, éditeur nodal, Terminal Bridge, collaboration et services GPU restent à développer.
- L’audit de sécurité indépendant du worker et de sa whitelist AST reste nécessaire ; il ne constitue pas encore une frontière de sandbox système formellement prouvée.
- LCP, INP, CLS, FPS et les budgets Lighthouse ne sont pas mesurés.
- La production Vercel `https://siagents.vercel.app` a été validée : build `READY/PROMOTED`, canari avec le SHA de production, route Atelier et rollback/restauration en moins de deux minutes. Les settings globaux du projet restent toutefois en Next.js (`update_project` refuse la modification) : les deployments manuels doivent fournir les settings Vite explicites.
- Le test Playwright du domaine Vercel et la vérification brute des en-têtes HTTP effectifs restent **Non vérifiés** ; le sandbox bloque `vercel.app` pour Chromium et l’outil web n’expose pas les en-têtes.
- Le package `motion` reste à intégrer au changement de thème.
