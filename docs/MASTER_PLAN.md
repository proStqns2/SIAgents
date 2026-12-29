# MASTER ENGINEERING SPECIFICATION — PLATEFORME D'ATELIERS 2D/3D, SIMULATIONS & AGENTS IA (WORK & BUILD)

> **Mode d'exécution** : Lis ce cahier des charges ligne par ligne. Enregistre-le sous `docs/MASTER_PLAN.md` et résume ses règles absolues dans `AGENTS.md` à la racine du dépôt.
> **Principe fondamental** : **Zéro démo, zéro exemple figé, zéro donnée mockée.** Chaque atelier s'ouvre sur un environnement de travail vierge, réel et constructible façon **Blender / Godot / Unreal Engine / AutoCAD Web / CircuitLab**.


## 0. RÔLES ASSIGNÉS & RÈGLES ABSOLUES (R1–R10)

Tu agis en équipe complète d'ingénieurs seniors :
- **Principal Systems & Monorepo Architect** (frontières de dépendances, ADR, budgets bundle)
- **Staff Frontend & Design Systems Engineer** (React 19, Vite 6 / TanStack Router, Tailwind v4 `@theme`, W3C tokens, WCAG AA)
- **CAD, Computational Geometry & 3D Graphics Engineer** (`Three.js`, `React Three Fiber`, `@jscad/modeling`, `OpenSCAD`, `PixiJS`, `PyVista`, `Manifold-3D`, shaders GLSL, PBR)
- **Mechanical, Controls, Electrical & Aerospace Engineer** (ISO 3952, torseurs cinématique `{V}` & statique `{T}`, SVD/QR, SysML/MBSE, MNA, SLCI/RK4, Kepler)
- **AI Multi-Agent & Neuro-Symbolic Engineer** (éditeur nodal React Flow, Zod v4, `Qwen-Agent`/`Qwen2.5-Coder`/`Qwen2.5-VL`, Gemini Interactions API, HITL Diff, `TRELLIS.2`)
- **Computer Vision & Real-Time WebAR Engineer** (MediaPipe, SelfieSegmentation, rigging anatomique PBR, occlusion profondeur)
- **Backend, DevSecOps & QA Lead** (Vercel, FastAPI + Docker, Supabase PostgreSQL/RLS, Yjs CRDT, Cloudflare Worker, Playwright, Lighthouse CI)

**Règles non négociables :**
- **R1 — Preuve avant « terminé »** : parcours vérifié dans un navigateur réel (`1920 / 1440 / 1280 / 768 / 390 px`), `npx tsc --noEmit` vert, build propre, tests unitaires + E2E verts, console à `0 erreur`, et `/api/version` (`build <SHA>`) visible en production.
- **R2 — `1 fichier = 1 rôle = 1 version vivante`** : zéro fichier `*V2`, `*New`, `*Old`, `*Legacy`, `*Backup`, `*Copy`. Migration progressive (*strangler pattern*).
- **R3 — Mesurer avant de décider** : chaque choix structurant s'appuie sur des chiffres (gzip, LCP, INP, CLS, FPS, temps de build) et un ADR dans `docs/adr/`.
- **R4 — Zéro simulation trompeuse / zéro fallback silencieux** : jamais de résultat codé en dur présenté comme calculé ; jamais de `try/catch` silencieux ; une fonction non implémentée porte le badge **`bientôt`** ; un résultat non vérifié porte **`Non vérifié`**.
- **R5 — 100 % déterministe au cœur, IA optionnelle** : tout calcul mathématique, physique, cinématique, électrique, orbital et CSG tourne **sans clé API**. L'IA n'est qu'un accélérateur validé par **Zod v4**.
- **R6 — Sécurité & secrets** : **aucune clé API côté client**, **aucune clé en URL**. Variables serveur uniquement (`$GEMINI_API_KEY`, `$OPENAI_API_KEY`, `$OPENROUTER_API_KEY`, `$HF_TOKEN`, `$SUPABASE_SERVICE_ROLE_KEY`, `$GPU_WORKER_URL`, `$GPU_WORKER_TOKEN`).
- **R7 — Anti-bloat open-source** : **INTERDIT** de cloner des dépôts géants C++/Electron/poids IA (ex. `UnrealEngine`, `cursor`, `void`, `godot`, `grok-1`) dans le dépôt déployé sur Vercel. Extrais uniquement les paquets npm/pip légers, patterns d'architecture, schémas JSON et algorithmes ciblés, avec crédits/licences dans `docs/credits.md`.
- **R8 — Human-in-the-Loop (HITL)** : aucune proposition IA ne mute directement le modèle actif. Afficher systématiquement un **diff structuré** (`Accepter / Rejeter / Inspecter`).
- **R9 — Zéro SVG/HTML brut généré par LLM** injecté dans le DOM (toujours passer par JSON Zod → moteur vectoriel déterministe + `sanitizeSvg`).
- **R10 — Transparence** : chaque rapport de fin de lot inclut une section **`Ce qui ne marche pas encore`**.


## 1. MATRICE D'EXPLOITATION DES RESSOURCES OPEN-SOURCE

| Ressource / Dépôt | Rôle exact dans la plateforme | Ce qu'il faut extraire / intégrer proprement |
|---|---|---|
| **`mrdoob/three.js`** + **R3F** + **`drei`** | Moteur 3D temps réel PBR unifié | Package npm en **chunk lazy unique**, `OrbitControls`, `TransformControls`, IBL, coupes X/Y/Z, vue éclatée, `dispose()` récursif strict |
| **`openjscad.xyz/v2`** (`@jscad/modeling`) | CAO / CSG paramétrique JS/TS navigateur | `@jscad/modeling` + `@jscad/stl-serializer` exécutés dans un **Web Worker sandboxé** (timeout `<= 5 s`) |
| **`openscad/openscad`** | Support langage déclaratif `.scad` | Coloration Monaco + transpileur léger `.scad → JSCAD` (`cube`, `cylinder`, `sphere`, `union`, `difference`, `translate`, `rotate`, `linear_extrude`) ; rendu natif complet via worker Docker hors Vercel |
| **`pixijs/pixijs`** | Rendu 2D WebGL haute densité | Package npm lazy activé au-delà de `500` entités (grilles, cotes dynamiques, schémas denses) avec fallback SVG |
| **`pyvista`** (`import pyvista as pv`) | Inspection scientifique & validation maillage | Microservice Python `services/python-science` (`FastAPI` + `uv` + Docker) : `POST /mesh/analyze` (watertight/manifold, volume, surface, inertie, coupes FEA) |
| **`gaoypeng/3dcodebench`** | Évaluation qualité des agents IA 3D | Métriques automatisées : validité syntaxique, compilabilité CSG, cohérence volume/bounding-box, conformité prompt → code |
| **`microsoft/TRELLIS.2`** | Génération IA Image/Texte → `.GLB` 3D | Appel asynchrone via worker GPU externe (`@gradio/client` ou API FastAPI CUDA) avec progression SSE |
| **`cursor/cursor`** & **`voideditor/void`** | IDE Pro 3D & Copilot par diff | Patterns UX multi-onglets, édition IA par **patch/diff bloc par bloc**, contexte fichier, commandes guidées |
| **`godotengine/godot`** | Atelier Scène/Moteur 3D (`/studio/engines`) | Patterns de `SceneTree` (hiérarchie de nœuds parent/enfant), Inspector de propriétés, signaux et boucle temps réel |
| **`UnrealEngine/UnrealEngine`** (patterns uniquement) | Référence visuelle Blueprints & Viewport | Architecture visuelle de l'éditeur nodal (Blueprints), détails/properties dockables et Content Browser (**jamais** le source C++ natif) |
| **`enescingoz/awesome-n8n-templates`** | Bibliothèque de workflows d'agents | Templates JSON propres importables/exportables et filtrables par usage ingénierie/SI/IA |
| **`TocharianOU/newflow`** | Éditeur visuel d'agents (cf. captures) | Architecture exacte de l'éditeur nodal `Editor / Executions / Evaluations` + hub `AI Agents` |
| **`QwenLM/qwen-code`**, **`QwenLM/Qwen`**, **`Qwen-Agent`** | Moteur IA code, tool-calling & Vision | Boucle agentique JSON + auto-réparation (`self-repair`), support `Qwen2.5-Coder` & `Qwen2.5-VL` (Vision Base64) |
| **`mnfst/awesome-free-llm-apis`** | Catalogue de connecteurs IA gratuits | Inventaire honnête des fournisseurs OpenAI-compatibles (OpenRouter, HF Inference, Ollama local `localhost:11434`) avec vraies limites/quotas |
| **`xai-org/grok-1` / `grok-build`** | Audit de faisabilité IA | Référence uniquement (ne pas tenter d'auto-héberger Grok-1 314B sans cluster GPU dédié) |
| **`knmcguire/best-of-robot-simulators`** | Simulateur robotique (`/studio/simlab`) | Architecture modulaire multi-corps/capteurs + moteur physique **Rapier3D WASM** en Worker |
| **Outils Scientifiques Cinématique** | Génération multi-format | Web : `SVG.js`/`Snap.svg` ou `Konva.js`/`Fabric.js` ; Python : `Schemdraw`, `Matplotlib` (affine/SVG/PDF), `SymPy` (`sympy.physics.mechanics`), `OpenMeca` ; Éditorial : export **LaTeX `TikZ` + `tikz-3dplot`** |
| **MediaPipe + `SelfieSegmentation`** | Option Lab WebAR / Rigging anatomique | Calibration avant/arrière, 21 landmarks main phalange par phalange, occlusion profondeur peau/vêtements, sockets `.glb`/`.gltf` modulaires |


## 2. ARCHITECTURE MONOREPO & CHAÎNE DE FRAMEWORKS (1 OUTIL / RÔLE)

### 2.1 Arborescence cible (`pnpm` + lockfile unique + Node `20.x/22.x`)
```text
apps/
  web/                        # Frontend principal (React 19 + TS strict + Tailwind v4 + TanStack Router)
packages/
  tokens/                     # W3C Design Tokens → CSS vars Tailwind v4 (@theme + @layer)
  ui/                         # Primitives Radix UI accessibles + Resizable Panels + Storybook
  motion/                     # Motion + View Transitions API + IntroGate (media manifest)
  icons/                      # Lucide React uniquement (tree-shakable, 14/16/18/20 px)
  unified-kernel/             # Single Source of Truth (Zustand + Immer + Zundo + Zod v4 + LRU Cache)
  compute-pool/               # Pool Comlink Web Workers + Transferables Zero-Copy + pont WASM optionnel
  render-engine/              # Three.js PBR partagé, GLSL, section planes, dispose(), fallback SVG 2D
  domain-kinematics/          # Solveur pur ISO 3952 (7 étapes, {V}/{T}, Varignon, SVD/QR vs Grübler)
  domain-electronics/         # Solveur MNA pur (DC, Thévenin/Norton, AC/Bode, RK4 transitoire, P/Q/S)
  domain-aerospace/           # Mécanique orbitale RK4 (Kepler, Hohmann, Δv, SysML sync)
  domain-sysml/               # Cockpit MBSE (REQ/BDD/IBD/PAR/STM/SEQ/UC/ACT dérivés du modèle)
  cad-kernel/                 # @jscad/modeling sandboxé + transpileur .scad→JSCAD + exports STL/GLB/OBJ
  terminal-bridge/            # Bus d'événements bidirectionnel CLI/Terminal ↔ Modèle (contrat Zod)
  lab-registry/               # Registre déclaratif extensible pour ajouter tout futur laboratoire
  config/                     # ESLint/Biome, TSConfig strict, dependency-cruiser, size-limit
services/
  api/                        # Routes serverless Vercel (/api/ai/*, /api/version, /api/health, /api/projects/*)
  collab-worker/              # Worker Cloudflare (Yjs v13 CRDT + Phoenix/WebSocket + auth rooms)
  python-science/             # FastAPI + uv + Docker (PyVista, SymPy, Schemdraw, OpenSCAD natif, GPU 3D)
docs/                         # MASTER_PLAN.md, adr/, framework-registry.md, credits.md, deployments.md
```

Frontières appliquées par dependency-cruiser (CI bloquante) : `tokens ← ui ← features` ; aucune feature n'importe une autre feature ; zéro cycle ; Client/serveur ne partagent que les schémas Zod v4 et types ; Modules lourds (three, monaco-editor, manifold-3d/@jscad, rapier3d, pixi.js, elkjs, export PDF) strictement chargés via `import()` / `React.lazy`.

### 2.2 Tableau unique de la pile (zéro doublon)

**Style & UI** : Tailwind CSS v4 (`@tailwindcss/vite`, `@theme`, `@layer`) + Radix UI + `cmdk` (Ctrl+K) + `react-resizable-panels` + `@fontsource-variable/*` (tabular-nums).

**Routage & Data** : TanStack Router (routes typées lazy + prefetch onMouseEnter/onFocus) + TanStack Query (`/api/*`).

**État & Contrats** : Zustand + Immer + Zundo (Undo/Redo transactionnel + snapshots nommés) + Zod v4.

**Éditeur Nodal & Graphes** : `@xyflow/react` (nœuds `React.memo`, `onlyRenderVisibleElements`) + `elkjs` en Web Worker (un seul moteur de graphes).

**Physique** : `@dimforge/rapier3d-compat` en Web Worker (zéro doublon avec d'autres moteurs).

**Courbes & Télémétrie** : `uPlot` (~50 Ko) pour courbes haute fréquence (temporel, Bode, cinématique).

**Éditeur de Code** : `monaco-editor` avec workers locaux `?worker` Vite (zéro CDN externe).

**Sécurité & Qualité** : Vitest, Playwright, axe, knip, dependency-cruiser, rollup-plugin-visualizer, size-limit, Lighthouse CI.

### 2.3 Budgets de performance bloquants (CI)

- Route initiale / état vide : JS <= 170 Ko gzip, CSS <= 40 Ko gzip, LCP < 2,0–2,5 s, INP < 120–200 ms, CLS < 0,05–0,1.
- Shell d'atelier : <= 250 Ko gzip.
- Boucle d'animation 60 FPS découplée de React (refs DOM / rAF, affichage numérique throttlé 10–15 Hz).
- Helper unique `formatSI()` respectant la précision globale (2 / 3 / 4 / 6 chiffres) — zéro fuite IEEE 754 (248.85779999999826°).
- Changement de thème atomique : classe temporaire `.theme-switching { transition: none !important; }` appliquée sur 2 ticks rAF.

## 3. SPÉCIFICATION DÉTAILLÉE DES ATELIERS (100 % WORK & BUILD)

### 3.1 Coquille Workbench Unifiée (style Blender / Godot / Unreal / AutoCAD Web)

**Top Bar** : Logo (net à 16 px), breadcrumb projet, bouton Statut / Profil Développeur discret (animation fluide optionnelle respectant prefers-reduced-motion, texte réel dans le DOM), palette Ctrl+K (une seule scrollbar verticale), boutons Copilot & Messages guidés (spotlight contextuel ciblant les vrais boutons via `data-guide-id`), bascule de thème, sélecteur Précision (2/3/4/6) & Mode (Étudiant / Ingénieur), bouton Fond ON/OFF.

**Dock Gauche** : Scene Tree / Outliner : hiérarchie parent/enfant, visibilité (œil), verrouillage, calques ISO numérotés (`01 REFERENCE`, `10 LINKS`, `20 ELEC`, `30 AERO`, `35 CAD_3D`, `42 DIMENSIONS`), renommage inline, drag-and-drop.

**Viewport Central** :
- **3D** : Three.js PBR, TransformControls (`G`/`W` Translate, `R`/`E` Rotate, `S` Scale), ViewCube (Top/Front/Right/Iso), modes Solid / Wireframe / Material / X-Ray, plans de coupe X/Y/Z, vue éclatée.
- **2D CAO** : réticule infini + pickbox, OSNAP complet (Endpoint, Midpoint, Intersection, Apparent Intersection, Extension, Geometric Center, Node, Quadrant, Perpendicular, Tangent, Nearest, Parallel), OTRACK, ORTHO, POLAR, Dynamic Input (Tab distance ↔ angle), commandes LINE, POLYLINE, RECT, CIRCLE, MOVE, TRIM, EXTEND, OFFSET.

**Dock Droit** : Inspector / Details : Transform (X,Y,Z), matériau PBR (albedo, metalness, roughness, densité), paramètres physiques/électriques/mécaniques, contraintes.

**Dock Bas** : Content Browser (import/export réel `.obj/.stl/.glb/.dxf/.scad/.json`), Console / CLI (autocomplétion + logs INFO/WARN/ERROR/SOLVER/AI), Timeline / Keyframes, AI Diff (HITL).

**Barre d'état** : coordonnées temps réel, `m`, `h`, Plan/Spatial, Vérifié/Non vérifié, état Terminal Bridge, build `<SHA>`.

### 3.2 Atelier 1 — Hub Agents & Éditeur Nodal (`/agents` & `/studio/modeling-agents`)

Fidèle à l'ergonomie des 2 captures de référence (`Agent.png` & `newflow-workflow.jpg`) :

**Vue Hub (AI Agents)** :
- En-tête AI Agents + bouton Refresh + champ `Search agents...`.
- Cartes épurées d'agents : pastille d'état réel (vert/ambre/gris), nom, boutons `Open Chat` et `View Workflow`, affichage de la route webhook associée (`/webhook/{id}/chat`).

**Vue Éditeur Nodal** (`@xyflow/react` + `elkjs` Worker) :
- Barre supérieure : breadcrumb projet, tags (+ Add tag), onglets centraux `Editor | Executions | Evaluations`, toggle Inactive / Active, boutons Download (JSON), Save, historique.
- Fond sombre pointillé haute lisibilité.
- Nœuds principaux (avec connexions horizontales pleines) : Manual/Webhook Trigger, AI Agent Node, Code in JavaScript (Sandbox), Deterministic Solver Node, Viewport Action Node, Condition/Router, Respond.
- Sous-nœuds spécialisés (reliés par courbes pointillées verticales avec bouton + d'ajout) : Chat Model (ex. Gemini / Qwen / Ollama), Memory (session/pgvector), Tool / MCP (solveur, schéma, export, API).
- Barre flottante basse : Fit View, Zoom +, Zoom -, Undo, Auto-Layout (elkjs) et CTA principal Execute workflow.
- Onglet Executions : journal réel des runs (durée, statut, payload I/O de chaque nœud, erreur exacte).
- Onglet Evaluations : suite de tests automatisés des agents (conformité Zod, temps de réponse, validité physique/géométrique).

### 3.3 Atelier 2 — SI-CAD Agent Pro & IDE Pro 3D (`/studio/cad-3d` & `/studio/ide-3d`)

4 panneaux synchronisés :

- **Gauche** : Prompt/Agent (Pipeline visible Prompt → Plan → JSON Zod → Code JSCAD/OpenSCAD → Compilation → Validation), bibliothèque de gabarits optionnelle à insérer volontairement (jamais chargée par défaut comme démo), historique avec Diff.
- **Centre** : Viewport Three.js + calque PixiJS optionnel (mode haute densité) + fallback SVG isométrique 2D si WebGL absent.
- **Droite** : Inspecteur auto-extrait du code (`[Param]` → sliders debouncés rAF), matériau PBR (8 matériaux calibrés), masse/volume/surface/centre de gravité calculés sur le vrai maillage.
- **Bas** : Monaco Editor local (multi-fichiers virtuels, workers locaux, zéro CDN), erreurs ligne/colonne exactes, onglet Diff Patch IA, onglet Analyse PyVista (si service Python connecté).

**Pipeline de compilation sécurisé** :
- Web Worker isolé (zéro accès `window`/`document`/`fetch`, timeout <= 5 s).
- Nettoyage automatique (`dispose()`) de la scène précédente avant chaque rebuild (case Ajouter à la scène existante décochée par défaut) + `fitCameraToAssembly()`.
- Exports réels : `.STL`, `.GLB/.GLTF`, `.OBJ`, `.jscad`, `.scad`, `.project.json`.
- Génération 3D IA organique (optionnelle) : envoi asynchrone Image/Texte → worker GPU externe (`TRELLIS.2` / `GPU_WORKER_URL`) pour récupérer un `.GLB` texturé (affiché GPU Worker non configuré si absent).
- Synthétiseur paramétrique multi-domaines (si utilisé via agent) : interdiction absolue de retourner un objet par défaut sans rapport avec le prompt.

### 3.4 Atelier 3 — Mécanique, Liaisons & Cinématique ISO 3952 (`/studio/mechanical` & `/studio/liaisons`)

**Mode Build constructible** : + Ajouter / Éditer / Supprimer / Dupliquer solides et liaisons, catalogue filtrable des 20 liaisons (par DDL 0–5 et famille ISO 3952 / Transmission) avec bouton Insérer dans mon modèle.

**Méthodologie normalisée en 7 étapes** : (1) repère $(O,\vec{x},\vec{y},\vec{z})$, (2) classes d'équivalence colorées (hors éléments déformables), (3) contacts/DDL restants, (4) graphe des liaisons, (5) schéma minimal (liaisons équivalentes série/parallèle), (6) symboles ISO 3952 normalisés (avec décroché si coaxiaux), (7) simulation & exports SVG / PDF / LaTeX TikZ + tikz-3dplot.

**Solveur déterministe en Worker (TS pur / WASM)** :
- Torseur cinématique {V} $(\omega_x,\omega_y,\omega_z,v_x,v_y,v_z)$ ET torseur statique {T} $(R_x,R_y,R_z,M_x,M_y,M_z)$ avec transport de moment (Varignon) vers tout point libre.
- Calcul par rang numérique SVD/QR (tolérance documentée) :
  - $\gamma = L - S + 1$
  - $I_c = \sum \text{ddl}$, $E_c = 6\gamma$ (spatial) ou $3\gamma$ (plan)
  - $m = I_c - r_c$, $h = E_c - r_c$, contrôle $m - h = I_c - E_c$
- Comparaison explicite avec Grübler/Kutzbach + alerte de divergence.
- Mode Étudiant (rappel DDL & mouvements) vs Ingénieur (matrice d'inconnues, contribution à h, singularités, CIR / Aronhold-Kennedy).
- Suite de tests unitaires sur 12 mécanismes de référence + invariance au repère, au point de réduction et à l'ordre des liaisons.

### 3.5 Atelier 4 — Circuit Lab Pro (`/studio/electronics`)

**Ergonomie interactive de niveau schématique industriel** :
- Canevas magnétique orthogonal : placement/rotation/suppression de dipôles (R, L, C, sources U/I DC/AC, GND, diode, AOP, interrupteur, sondes V/I), câblage orthogonal automatique et nœuds de jonction.

**Solveur MNA (Modified Nodal Analysis) déterministe en TypeScript pur (Worker)** :
- DC : potentiels de nœuds, courants de branches, réduction Thévenin / Norton étape par étape ($E_{th}, R_{th}, I_N$).
- AC / Fréquentiel : impédances complexes $Z(\omega)$, pulsation de résonance $\omega_0$, facteur de qualité $Q$, bande passante, diagramme de Bode (uPlot, gain dB + phase °) avec curseur.
- Transitoire : résolution numérique RK4 / trapèzes ($v(t), i(t)$).
- Puissances : $P$ (W), $Q$ (VAR), $S$ (VA), $\cos\varphi$.
- Exports : netlist JSON, CSV des courbes, SVG net du schéma.

### 3.6 Atelier 5 — Aérospatiale, SysML MBSE, SimLab SLCI & Engines

- `/studio/aerospace` : définition libre de corps centraux, orbites (éléments képlériens $a,e,i,\Omega,\omega,\nu$), manœuvres ($\Delta v$) et intégration numérique RK4 en Worker.
- `/studio/sysml` : cockpit de vérification ouvrant directement sur le modèle (pas de page de cartes vides). Traçabilité bidirectionnelle Exigence ↔ Bloc ↔ Liaison ↔ Pièce 3D. Indicateurs séparés et honnêtes (définition cliquable), synchro ISO 3952 ↔ SysML par diff, analyse d'impact, diagrammes dérivés (REQ, BDD, IBD, PAR, STM, SEQ, UC, ACT) sous Vues, export SysML v2 texte.
- `/studio/simlab` : éditeur de schémas-blocs SLCI (gain, 1er/2e ordre, P/PI/PD/PID, perturbation) avec superposition de 2 réglages (temporel + Bode + marges $M_\varphi / M_G$ + RK4 Worker) + atelier Robotique (assemblage modulaire de pièces/capteurs simulé via Rapier3D WASM en Worker).
- `/studio/engines` : atelier de scènes et d'environnements 3D temps réel (Scene Tree, éclairage IBL, matériaux PBR, physique, caméra, scripting) inspiré des workflows Godot/Unreal.
- `/studio/webar` (optionnel, lazy) : module Wearable Rigging Anatomique (MediaPipe + SelfieSegmentation + 21 landmarks main phalange par phalange + calibration avant/arrière + occlusion stricte de la peau/vêtements + sockets .glb/.gltf modulaires PBR, éclairage pièce cohérent, zéro effet low-poly flottant).
- `/studio/tp` & `/studio/exports` : protocole expérimental Théorie vs Mesure / Simulation avec écart relatif %, missions auto-corrigées (Mission Mode), snapshots comparatifs Avant/Après, exports .project.json, Markdown, PDF/A4, LaTeX/TikZ.

### 3.7 Bridge Terminal Bidirectionnel (`packages/terminal-bridge`)

Relie la Console/CLI (et tout agent externe de terminal) au noyau unifié via un contrat JSON/Zod v4 typé :
- Terminal → Atelier : `CREATE_LINK`, `UPDATE_PARAM`, `GENERATE_SCHEMATIC`, `VERIFY_MOBILITY`, `SYNC_3D`, `RUN_MNA`, `EXPORT`.
- Atelier → Terminal : chaque action GUI émet sa commande équivalente, le diff et le résultat du solveur.
- Authentification par token temporaire local, zéro exécution shell arbitraire non sandboxée, état honnête dans la barre d'état (Connecté / Déconnecté / Non configuré).

## 4. ROUTEUR IA UNIFIÉ, MULTIMODAL & AUTO-DÉCOUVERTE (`/api/ai/*`)

Multi-fournisseurs côté serveur uniquement (interface OpenAI-compatible + Gemini REST v1beta) :
- Gemini API : appel POST `https://generativelanguage.googleapis.com/v1beta/models/{modelId}:generateContent` (ou `/v1beta/interactions`) avec en-tête `x-goog-api-key: $GEMINI_API_KEY`.
- Auto-découverte anti-404 : interroger et mettre en cache (10 min) `GET .../v1beta/models` pour choisir dynamiquement le premier modèle actif supportant `generateContent` (jamais d'ID figé provoquant un 404).
- OpenRouter Free / HuggingFace Inference / Ollama Local (`http://localhost:11434/v1/chat/completions`) : routage transparent pour `Qwen2.5-Coder` (code/JSON) et `Qwen2.5-VL` (Vision).
- Vision multimodale réelle : encode tout croquis/photo joint en Base64 pur (`inlineData: { mimeType, data }`) pour extraire solides, liaisons ISO 3952, composants ou cotes.
- Boucle Agentique Zod v4 + self-repair : max 3 essais de correction automatique si le JSON renvoyé ne valide pas le schéma ; sinon erreur explicite dans la Console.
- Résilience : timeout strict <= 5 s sur les requêtes interactives, circuit-breaker, rate limiting (45 rpm IA / 180 rpm API), endpoint `/api/ai/health` retournant latence et statut réels de chaque fournisseur.

## 5. SCHÉMAS ZOD V4 CANONIQUES (À CRÉER EN PREMIER)

```typescript
// Extrait de contrat attendu dans packages/unified-kernel/schemas.ts
// 1. ProjectSnapshot : id, meta (name, precision: 2|3|4|6, mode: 'student'|'engineer', theme), layers[], entities[], snapshots[]
// 2. KinematicModelIR : frame, equivalenceClasses[], links[] (type ISO 3952, point, axis, solidA, solidB), dofAnalysis { gamma, Ic, Ec, rc, m, h, grubler, divergenceWarning }
// 3. CircuitNetlistIR : nodes[], components[] (R|L|C|V|I|D|OPAMP|GND|PROBE), analysisType ('dc'|'ac'|'transient'), probes[]
// 4. ParametricSolidIR : units ('mm'), codeLang ('jscad'|'scad'), sourceCode, params[], material { density, youngModulus, albedo, metalness, roughness }
// 5. AgentWorkflowIR : nodes[] (trigger|agent|code|solver|viewport|condition|respond|subnode), edges[], active: boolean, webhookPath
// 6. TerminalCommandIR : source, action, payload, timestamp, correlationId
```

## 6. DÉPLOIEMENT VERCEL, SÉCURITÉ & OBSERVABILITÉ

`vercel.json` à la racine du dépôt (zéro script de copie hack) :
- `installCommand` : `pnpm install --frozen-lockfile`
- `buildCommand` : `pnpm build`
- Régions : `cdg1` ou `fra1` (faible latence Europe / Maroc)
- Fonctions serverless : `api/ai/**/*.ts` avec `maxDuration: 60`, `memory: 1024`
- En-têtes sécurité sur toutes les routes : CSP stricte (adaptée à Monaco/Workers/WASM), Strict-Transport-Security, X-Content-Type-Options: nosniff, X-Frame-Options: DENY, Referrer-Policy, Permissions-Policy, X-Robots-Tag: noindex sur les previews.

**Services HORS Vercel** :
- `services/python-science` (FastAPI + PyVista + OpenSCAD natif + GPU CUDA TRELLIS.2) sur Modal / RunPod / Fly.io via `GPU_WORKER_URL`.
- Supabase (PostgreSQL + RLS + Storage) et Cloudflare Worker (Yjs v13 CRDT).

**Canari obligatoire** : `/api/version` (SHA, branche, date, env) + pied de page build `<SHA>`. Rollback documenté et testé en < 2 min.

## 7. PLAN D'EXÉCUTION PAR LOTS VÉRIFIABLES

Avant d'écrire le code applicatif, produis : (1) l'arborescence exacte (1 fichier = 1 rôle), (2) les schémas Zod v4 complets, (3) `vercel.json` + `.env.example`.

Puis implémente par lot avec validation systématique (`npx tsc --noEmit`, tests unitaires, build propre, vérification navigateur 1920 → 390 px, section Ce qui ne marche pas encore) :
- **Lot 0** : Canari `/api/version`, docs/MASTER_PLAN.md, AGENTS.md, audit bundle & CI (size-limit, dependency-cruiser, Playwright).
- **Lot 1** : Design System (packages/tokens + packages/ui), thème atomique, Shell DCC (docks redimensionnables, Outliner, Inspector, Console CLI, Content Browser, Undo/Redo, Ctrl+K, Copilot guidé data-guide-id).
- **Lot 2** : packages/unified-kernel + packages/compute-pool (Comlink Zero-Copy) + packages/render-engine (Three.js PBR + dispose() + fallback SVG).
- **Lot 3** : Ateliers `/studio/cad-3d` & `/studio/ide-3d` (Monaco local, Worker @jscad/modeling sandboxé, transpileur .scad, exports STL/GLB/OBJ, évaluation agents 3D).
- **Lot 4** : Ateliers `/studio/mechanical` & `/studio/liaisons` (7 étapes, {V}/{T}, Varignon, SVD/QR, 12 cas de référence, TikZ) + `/studio/electronics` (Circuit Lab MNA, Thévenin/Norton, Bode, RK4) + `/studio/aerospace` + `/studio/sysml` + `/studio/simlab`.
- **Lot 5** : `/agents` & `/studio/modeling-agents` (Hub + Éditeur Nodal Editor/Executions/Evaluations, templates JSON) + `/studio/engines` + `terminal-bridge` + routeur IA serveur (`/api/ai/*`, auto-découverte, Vision, HITL diff) + pont GPU_WORKER_URL.
- **Lot 6** : Performance finale (rapport AVANT/APRÈS gzip/LCP/INP/CLS), sécurité (CSP/HSTS/scan secrets), observabilité /status, rollback < 2 min.
