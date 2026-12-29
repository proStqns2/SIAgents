# Registre unique des frameworks

| Besoin | Outil retenu | Chargement | Statut vérifié |
|---|---|---|---|
| Frontend | React 19 + Vite 6 + TypeScript strict | Chunk initial | Actif ; typecheck/build passent |
| Routage | TanStack Router | Route racine typée ; viewport et palette lazy | Actif pour le shell `/` ; ateliers à ajouter |
| Data serveur | TanStack Query | Provider initial ; appels API à brancher progressivement | Provider actif ; migration des requêtes en cours |
| Style | Tailwind CSS v4 + tokens W3C | CSS initial | Actif ; variables et `@theme` branchés |
| Primitives UI | Radix UI + react-resizable-panels | Palette lazy ; primitives exportées | Button/Badge/Resizable disponibles ; docking à finaliser |
| Palette | cmdk + Radix Dialog | Chunk `CommandPalette`, monté à l’ouverture | Actif ; Ctrl+K branché |
| Icônes | Lucide React | Tree-shakable | Actif dans le rail |
| Motion | Utilitaires de mouvement atomique | Package séparé | Disponible ; intégration au thème à finaliser |
| État | Zustand + Immer + Zod v4 | Noyau/web partagé | Actif ; Zundo non implémenté |
| Graphe nodal | @xyflow/react + elkjs Worker | Lazy | Non implémenté — **bientôt** |
| Physique | @dimforge/rapier3d-compat Worker | Lazy | Non implémenté — **bientôt** |
| Courbes | uPlot | Lazy | Non implémenté — **bientôt** |
| Éditeur | Monaco + workers Vite locaux | Lazy | Non implémenté — **bientôt** |
| 3D | Three.js / R3F | Chunk lazy unique | Non implémenté — **bientôt** |
| CSG | @jscad/modeling Worker | Lazy | Non implémenté — **bientôt** |
| Qualité | Vitest, Playwright, dependency-cruiser, size-limit | CI | Vitest/lint/audits actifs ; Playwright configuré mais non exécuté |

Aucun framework n’est déclaré utilisé si son package ou son parcours n’est pas présent dans le code. Les statuts « Non implémenté » ne sont pas des démonstrations.
