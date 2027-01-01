# Crédits et licences

Les dépendances sont déclarées dans les manifestes pnpm et leurs licences officielles sont conservées dans leurs paquets npm. Aucun dépôt géant n’est copié dans ce monorepo.

| Ressource | Usage actuel ou prévu | Licence / condition |
|---|---|---|
| React, TanStack Router, TanStack Query | Shell, routage et data | MIT |
| Tailwind CSS v4 | Styles et tokens `@theme` | MIT |
| Radix UI Dialog/Tooltip | Dialogs et primitives accessibles | MIT |
| cmdk | Palette de commandes Ctrl+K | MIT |
| react-resizable-panels | Primitives de panneaux redimensionnables | MIT |
| Lucide React | Icônes tree-shakables | ISC |
| Inter Variable via Fontsource | Police locale, sans CDN | SIL OFL-1.1 |
| Three.js | Rendu 3D PBR et export GLB du maillage JSCAD | MIT ; chargé paresseusement dans l’Atelier |
| Mermaid (`@mermaid-js/mermaid-base`, `@mermaid-js/diagram-class`) | Rendu lazy des diagrammes SysML et Workflow, SVG assaini | MIT |
| jsdom | Environnement DOM des tests unitaires | MIT ; dépendance de développement |
| @jscad/modeling et serializers STL/OBJ | CSG et exports réels dans le Worker | MIT ; politique restrictive et audit de sandbox restant à faire |
| Earcut | Triangulation des polygones JSCAD | BSD-2-Clause |
| PixiJS | Rendu 2D haute densité prévu | MIT ; lazy au-delà de 500 entités |
| Rapier3D | Physique temps réel prévue | Apache-2.0 ; Worker WASM |
| Monaco Editor | Éditeur de code local prévu | MIT ; workers locaux, zéro CDN |
| MediaPipe | WebAR optionnel | Apache-2.0 ; module lazy optionnel |
| PyVista, SymPy, Schemdraw | Service Python scientifique | Licences de leurs paquets Python ; service hors Vercel |
| `@epicgames-ps/lib-pixelstreamingfrontend-ue5.8` et `@epicgames-ps/lib-pixelstreamingcommon-ue5.8` | Lecteur WebRTC Pixel Streaming chargé à la demande ; entry navigateur sans l’adaptateur Node `ws` | MIT ; paquets npm officiels Epic Games |
| Blender, Godot, Unreal Engine | Références externes et ateliers, sans code natif copié | Blender GPLv3 ; Godot MIT ; Unreal EULA Epic Games |
| PixelStreamingInfrastructure | Specs publiques et serveur de signalisation externe | MIT |

Les patterns d’architecture Cursor, Void, Godot et Unreal sont documentés comme références UX uniquement. Leur code source n’est pas copié.
