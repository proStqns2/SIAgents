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

## MechAgent — OpenSCAD et bibliothèques

- **OpenSCAD WASM 2025.03.25.wasm24456** : binaires non modifiés repris des assets CADAM, avec le wrapper Emscripten associé. Licence GNU GPLv2 ou ultérieure ; le travail combiné MechAgent est distribué sous **GPLv3**. Le texte complet est conservé dans `apps/web/src/vendor/openscad-wasm/LICENSE` et l’offre de source d’origine dans `apps/web/src/vendor/openscad-wasm/SOURCE-OFFER.txt`. Sources amont : https://github.com/openscad/openscad et https://github.com/openscad/openscad-wasm.
- **CADAM / Adam-CAD** : assets de bibliothèques et référence d’architecture, sans reprise de l’interface CADAM. CADAM est sous GPLv3 ; sa licence est conservée dans `apps/web/src/vendor/openscad-wasm/LICENSE`. Projet : https://github.com/Adam-CAD/CADAM.
- **BOSL et BOSL2** : BSD 2-Clause, licences dans `apps/web/public/libraries/licenses/BOSL-LICENSE.txt` et `BOSL2-LICENSE.txt`. Sources : https://github.com/revarbat/BOSL et https://github.com/BelfrySCAD/BOSL2.
- **MCAD** : LGPL 2.1 pour les fichiers concernés, licence et notice dans `apps/web/public/libraries/licenses/MCAD-LGPL-2.1.txt` et `MCAD-README.markdown`. Source : https://github.com/openscad/MCAD.
- **fflate 0.8.4** : décompression locale des archives de bibliothèques, licence MIT dans le paquet npm.

Les assets OpenSCAD sont chargées depuis les assets du site et mis en cache IndexedDB ; aucune clé ou aucun service distant n’est nécessaire pour compiler un modèle.
