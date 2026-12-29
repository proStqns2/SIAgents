# Architecture NEXUS-CAD LAB

## Arborescence vivante

```text
apps/
  web/
    src/
      components/                 # Shell DCC et viewport React
      engine/                     # Moteur Canvas 2D déterministe
      lib/                        # Commandes, fabriques et persistance
      store/                      # État UI et document Zustand + Immer
      features/engineering/       # Atelier, HITL, CAD et analyses déterministes
      App.tsx, main.tsx, styles.css
    index.html
    package.json, tsconfig.json, vite.config.ts
packages/
  tokens/                         # Tokens W3C → variables CSS/Tailwind
  ui/                             # Button, Badge, Resizable, CommandPalette
  motion/                         # Transitions atomiques et reduced motion
  icons/                          # Icônes Lucide tree-shakables
  unified-kernel/                 # Schémas Zod v4, document et géométrie partagés
  compute-pool/                   # Cible : Workers Comlink et transferables
  render-engine/                  # Cible : rendu 3D/2D et nettoyage des ressources
  domain-kinematics/              # Torseurs simples, QR/SVD et Grübler (partiel)
  domain-electronics/             # MNA DC/AC, Thévenin/Norton DC et transitoire
  domain-aerospace/               # Cible : solveur orbital pur
  domain-sysml/                   # Cible : modèle et traçabilité MBSE
  cad-kernel/                     # JSCAD Worker, maillage Three.js et exports
  terminal-bridge/                # Cible : contrat CLI bidirectionnel
  lab-registry/                   # Cible : registre déclaratif des ateliers
  config/                         # Cible : configurations de qualité partagées
services/
  api/                            # Fastify local + adaptateur serverless
  collab-worker/                  # Cible : Worker de collaboration
  python-science/                 # Service FastAPI scientifique hors Vercel
api/
  version.ts                      # Adaptateur Vercel du canari
docs/
  MASTER_PLAN.md, architecture.md, framework-registry.md
  credits.md, deployments.md, adr/
vercel.json
.env.example
pnpm-workspace.yaml
pnpm-lock.yaml
turbo.json
```

Les entrées marquées « Cible » ne sont pas des modules implémentés. Elles ne doivent pas être présentées comme des fonctionnalités disponibles.

## Migrations en cours, sans doublon

| Ancien emplacement | Emplacement vivant | Raison |
|---|---|---|
| `packages/core` | `packages/unified-kernel` | Le noyau devient l’unique source des contrats Zod v4 et du modèle de document. |
| `apps/api` | `services/api` | L’API appartient aux services serveur, pas aux applications frontend. |
| `services/compute-gpu` | `services/python-science` | Le service Python scientifique a un rôle unique hors Vercel. |

Les imports sont migrés dans la même passe. Aucun dossier `core`, `apps/api` ou `compute-gpu` actif ne doit subsister après la migration.

## Modèle de document

Le document vierge utilise `meta` et `snapshots`, avec les six calques canoniques : `01 REFERENCE`, `10 LINKS`, `20 ELEC`, `30 AERO`, `35 CAD_3D`, `42 DIMENSIONS`. Les contrats partagés sont des schémas Zod v4 ; aucune donnée de démonstration n’est injectée par la fabrique.

## Frontières de dépendances

- `tokens` ne dépend d’aucun package métier.
- `ui` peut dépendre de `tokens`, `motion` et `icons`.
- `unified-kernel` ne dépend d’aucun package UI ou feature.
- Les features dépendront du noyau et des packages techniques nécessaires, jamais d’une autre feature.
- Les modules lourds sont chargés paresseusement ; aucune importation statique ne doit les inclure dans le chunk initial.
- Le client et le serveur partagent uniquement les contrats Zod v4 et leurs types.

## Décisions à mesurer

- Le passage à Zod v4 est validé par les tests de contrat et le build avant migration des ateliers.
- Les budgets bundle sont mesurés après chaque lot avec size-limit ; aucun budget n’est déclaré respecté sans mesure. Voir `adr/0004-performance-lot-1.md`.
- Les parcours E2E et les métriques navigateur sont des prérequis de clôture R1, pas une affirmation implicite.
