# Ateliers Blender, Godot et Unreal Engine

## Périmètre

Les routes `/engines`, `/engines/blender`, `/engines/godot` et `/engines/unreal` sont des ateliers React paresseux. Les dépôts C++ restent hors du dépôt et du bundle Vercel. Les vues qui n’ont pas de runtime configuré le disent explicitement.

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

Le viewport Web de la page utilise le worker JSCAD et Three.js ; il ne prétend pas être Blender natif.

### Godot

```bash
git clone --depth 1 https://github.com/godotengine/godot.git
git clone --depth 1 https://github.com/godotengine/godot-demo-projects.git
scons platform=linuxbsd target=editor dev_build=yes -j$(nproc)
# Binaire produit sur x86_64 ; adapter le suffixe d’architecture si nécessaire.
./bin/godot.linuxbsd.editor.dev.x86_64 --headless --path /chemin/vers/projet --export-release "Web" /chemin/vers/export/index.html
```

L’export Web nécessite les templates d’export Godot 4 et un preset `Web` dans le projet. Pour activer l’iframe locale, placez un vrai export Godot 4 HTML5/WASM dans `apps/web/public/engines/godot`, puis passez `manifest.json` à `available: true`. Sinon, définissez `NEXT_PUBLIC_GODOT_WEB_URL` avec une URL HTTP(S) publique. Aucun export WASM n’est inclus actuellement.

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

Le serveur, le build Unreal et le stream ne sont pas démarrés par le site. `NEXT_PUBLIC_UNREAL_SIGNALING_URL` doit contenir l’URL WebSocket du **player** publique ou passer par un proxy ; le statut reste `Déconnecté` jusqu’aux événements WebRTC réels. Le point d’entrée `pixelStreamingCommonBrowser.js` réexporte les modules ES du paquet Epic Games sans son adaptateur Node `ws`, afin de ne pas embarquer ce dernier dans le chunk navigateur.

## Préparation automatisée

```bash
scripts/setup-engines.sh
# Options explicites, non activées par défaut :
START_BLENDER_DOCKER=1 scripts/setup-engines.sh
START_PIXEL_STREAMING=1 scripts/setup-engines.sh
```

Le script utilise `ENGINES_REF_ROOT` pour changer le dossier hors Git. Il ne copie aucun C++ natif dans `apps/web`.

## Ce qui ne marche pas encore

- Godot : aucun export HTML5/WASM Godot 4 n’est inclus ; le viewport attend donc un export réel ou une URL configurée.
- Unreal : le dépôt officiel n’est pas accessible sans accès licencié/EULA ; aucun build Unreal ou stream WebRTC n’a été testé.
- Blender : Docker/LinuxServer n’a pas été lancé et le stream `NEXT_PUBLIC_BLENDER_URL` n’est pas configuré dans ce lot. Edit et Sculpt déforment bien les sommets Three.js, mais ne sont pas le sculpting natif Blender ; la physique native n’est pas simulée.
- Validation navigateur, responsive et E2E non exécutée pour ce lot.

## Validation de ce lot

- `cd apps/web && npx tsc --noEmit` : exit 0.
- `npm run build` : exit 0, 11 tâches réussies sur 11.
- `scripts/setup-engines.sh` : exit 0 ; les quatre références publiques sont présentes et UnrealEngine est rapporté bloqué par auth/EULA.
- Contrôles statiques complémentaires : lint frontend, audit des dépendances et Size Limit verts.
