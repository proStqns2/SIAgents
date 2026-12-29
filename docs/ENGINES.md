# Ateliers Blender, Godot et Unreal Engine

## Périmètre

Les routes `/engines`, `/engines/blender`, `/engines/godot` et `/engines/unreal` sont des ateliers React paresseux. Les dépôts C++ restent hors du dépôt et du bundle Vercel. Les vues qui n’ont pas de runtime configuré le disent explicitement.

## Workbench open source

Les trois pages ouvrent par défaut l’onglet **Projet open source**. Le workbench commun permet de :

- importer un dossier ou plusieurs fichiers, puis naviguer dans l’arborescence ;
- éditer les fichiers texte et conserver les assets binaires en Base64 ;
- sauvegarder localement le projet dans `localStorage` et exporter un JSON NEXUS ;
- importer à nouveau un fichier `.nexus-project.json` et recharger les exemples publics.

Les chemins sont normalisés par rapport à la racine du projet importé. Les dossiers `.git` et `node_modules` sont exclus. Les exemples et leurs notices de licence sont fournis dans `apps/web/public/engines/{blender,godot,unreal}/example.nexus-project.json`, avec leur dépôt et leur revision dans les métadonnées. L’export JSON conserve les sources et les licences ; il ne contient pas de moteur natif.

## Références clônées le 29/12/2026

Les clones shallow ont été faits hors Git, dans `/tmp/siagents-engine-references` :

| Dépôt | Accès | HEAD shallow |
|---|---|---|
| `blender/blender` | Accessible | `dbd83865b3a3fb69d382a1c37dbde521e6517ac1` |
| `godotengine/godot` | Accessible | `b729a56c899680fdc5093270d727c5c8f31479a9` |
| `godotengine/godot-demo-projects` | Accessible | `64e8cd6dd1495acf1dfa1461d632b9b18abeab0e` |
| `EpicGames/PixelStreamingInfrastructure` | Accessible | `ab1e7d67ec016800ca5bc451e30de09e145d1b0f` |
| `EpicGames/UnrealEngine` | Bloqué par accès privé/EULA (`repository not found`) | — |

Licences lues dans les sources : Blender GPLv3, Godot MIT, PixelStreamingInfrastructure MIT. Unreal Engine reste soumis à l’EULA Epic Games ; aucun contournement n’est prévu.

## Commandes exactes

### Blender

```bash
GIT_LFS_SKIP_SMUDGE=1 git clone --depth 1 https://github.com/blender/blender.git
docker pull lscr.io/linuxserver/blender:latest
docker run --rm -it \
  --shm-size=1gb \
  -p 3001:3001 \
  lscr.io/linuxserver/blender:latest bash
```

Le stream Docker est en HTTPS sur le port 3001 selon la documentation LinuxServer. La compilation native des sources, non exécutée ici, est :

```bash
cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build --target blender -j$(nproc)
```

Le bouton **Exécuter le projet** choisit un source `.js`/`.jscad` compatible avec `main(params)` et le compile réellement dans le worker JSCAD. Le maillage Three.js et les exports OBJ, STL et GLB proviennent de ce calcul. Les scripts Python `.py` sont importés, navigués et exportés, mais **ne sont pas exécutés** : ils exigent Blender natif, par exemple `blender --background --python <script.py>`. Le viewport Web ne prétend pas être Blender natif.

### Godot

```bash
git clone --depth 1 https://github.com/godotengine/godot.git
git clone --depth 1 https://github.com/godotengine/godot-demo-projects.git
scons platform=linuxbsd target=editor dev_build=yes -j$(nproc)
# Binaire produit sur x86_64 ; adapter le suffixe d’architecture si nécessaire.
./bin/godot.linuxbsd.editor.dev.x86_64 --headless --path /chemin/vers/projet --export-release "Web" /chemin/vers/export/index.html
```

Le bouton du workbench fait des contrôles statiques du projet importé (présence de `project.godot`, scène et structure des fichiers). Il ne lance pas Godot. L’export Web nécessite les templates d’export Godot 4 et un preset `Web` dans le projet. Pour activer l’iframe locale, placez un vrai export Godot 4 HTML5/WASM dans `apps/web/public/engines/godot`, puis passez `manifest.json` à `available: true`. Sinon, définissez `NEXT_PUBLIC_GODOT_WEB_URL` avec une URL HTTP(S) publique. Aucun export WASM n’est inclus actuellement. Le chargement d’une iframe ne constitue pas une preuve d’exécution Godot.

### Unreal Engine / Pixel Streaming

```bash
git clone --depth 1 https://github.com/EpicGames/PixelStreamingInfrastructure.git
cd PixelStreamingInfrastructure
./SignallingWebServer/platform_scripts/bash/start.sh
```

Le projet Unreal licencié se lance avec son executable et son `.uproject`, par exemple :

```bash
<chemin-vers-executable-du-jeu> -PixelStreamingSignallingURL="ws://<hote-signaling>:8888"
```

Pour Unreal 5.8 / Pixel Streaming 2, le flag est `-PixelStreamingSignallingURL` (l’ancien `-PixelStreamingURL` concerne les versions antérieures). Le port `8888` est celui du **streamer** ; le navigateur/player utilise par défaut le port `80` du serveur de signalisation, ou son port HTTPS configuré.

Le workbench importe et vérifie statiquement les sources TypeScript Pixel Streaming publiques ; il ne compile pas Unreal et ne lance pas Unreal Editor. Le serveur, le build Unreal et le stream ne sont pas démarrés par le site. `NEXT_PUBLIC_UNREAL_SIGNALING_URL` doit contenir l’URL WebSocket du **player** publique ou passer par un proxy ; le statut reste `Déconnecté` jusqu’aux événements WebRTC réels. Le point d’entrée `pixelStreamingCommonBrowser.js` réexporte les modules ES du paquet Epic Games sans son adaptateur Node `ws`, afin de ne pas embarquer ce dernier dans le chunk navigateur.

## Préparation automatisée

```bash
scripts/setup-engines.sh
# Options explicites, non activées par défaut :
START_BLENDER_DOCKER=1 scripts/setup-engines.sh
START_PIXEL_STREAMING=1 scripts/setup-engines.sh
```

Le script utilise `ENGINES_REF_ROOT` pour changer le dossier hors Git. Il ne copie aucun C++ natif dans `apps/web`.

## Ce qui ne marche pas encore

- Godot : aucun export HTML5/WASM Godot 4 n’est inclus ; le viewport attend donc un export réel ou une URL configurée. Les contrôles du workbench sont statiques.
- Unreal : le dépôt officiel n’est pas accessible sans accès licencié/EULA ; aucun build Unreal, lancement d’Unreal Editor ou stream WebRTC n’a été testé.
- Blender : les scripts Python ne sont pas exécutés sans Blender natif. Docker/LinuxServer n’a pas été lancé et le stream `NEXT_PUBLIC_BLENDER_URL` n’est pas configuré dans ce lot. Edit et Sculpt déforment bien les sommets Three.js, mais ne sont pas le sculpting natif Blender ; la physique native n’est pas simulée.
- Les runtimes natifs Blender, Godot et Unreal ne sont pas embarqués dans le bundle Web.

## Validation de ce lot

- `pnpm --filter @nexus-cad/web typecheck` : exit 0.
- `pnpm --filter @nexus-cad/web test` : 6 fichiers de tests, 23 tests réussis.
- ESLint ciblé sur le workbench et les trois pages : exit 0.
- Test Playwright local : les trois routes, l’exécution JSCAD, les exports OBJ/STL/GLB, la validation Godot/Unreal, l’édition et la persistance après rechargement passent sans erreur navigateur.
- `pnpm build` : exit 0, 11 tâches réussies sur 11.
- `scripts/setup-engines.sh` : exit 0 ; les quatre références publiques sont présentes et UnrealEngine est rapporté bloqué par auth/EULA.
- Le lint global conserve des erreurs préexistantes hors de ce workbench (Robot Builder) ; elles ne sont pas attribuées à cette intégration.
