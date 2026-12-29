#!/usr/bin/env bash
# Prépare les références externes sans les copier dans le bundle frontend.
# Usage : scripts/setup-engines.sh
# Options : START_BLENDER_DOCKER=1, START_PIXEL_STREAMING=1
set -Eeuo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd)"
REF_ROOT="${ENGINES_REF_ROOT:-${TMPDIR:-/tmp}/siagents-engine-references}"
REPORT="${REF_ROOT}/setup-report.txt"
FAILURES=0
mkdir -p "${REF_ROOT}"
: > "${REPORT}"

log() { printf '%s\n' "$*" | tee -a "${REPORT}"; }

clone_shallow() {
  local name="$1"
  local url="$2"
  local lfs="${3:-false}"
  local destination="${REF_ROOT}/${name}"
  log ""
  log "== ${name} =="
  log "Source : ${url}"
  if [[ -d "${destination}/.git" ]]; then
    log "Déjà présent : ${destination} (aucun nouveau clone)"
    git -C "${destination}" rev-parse HEAD | tee -a "${REPORT}"
    return 0
  fi
  if [[ -e "${destination}" ]]; then
    log "BLOQUÉ : ${destination} existe mais n’est pas un dépôt Git."
    FAILURES=$((FAILURES + 1))
    return 0
  fi
  if [[ "${lfs}" == "true" ]]; then
    if ! GIT_LFS_SKIP_SMUDGE=1 GIT_TERMINAL_PROMPT=0 git clone --depth 1 "${url}.git" "${destination}"; then
      log "BLOQUÉ : clone shallow impossible."
      FAILURES=$((FAILURES + 1))
      return 0
    fi
  else
    if ! GIT_TERMINAL_PROMPT=0 git clone --depth 1 "${url}.git" "${destination}"; then
      log "BLOQUÉ : clone shallow impossible."
      FAILURES=$((FAILURES + 1))
      return 0
    fi
  fi
  log "Clone shallow : $(git -C "${destination}" rev-parse HEAD)"
}

log "Préparation des moteurs — références hors Git : ${REF_ROOT}"
clone_shallow blender https://github.com/blender/blender true
clone_shallow godot https://github.com/godotengine/godot
clone_shallow godot-demo-projects https://github.com/godotengine/godot-demo-projects
clone_shallow pixel-streaming-infrastructure https://github.com/EpicGames/PixelStreamingInfrastructure

log ""
log "== unreal-engine =="
log "Source : https://github.com/EpicGames/UnrealEngine"
if [[ -d "${REF_ROOT}/unreal-engine/.git" ]]; then
  log "Déjà présent : ${REF_ROOT}/unreal-engine"
else
  # Ne jamais demander de identifiants ni contourner l’EULA.
  if ! GIT_TERMINAL_PROMPT=0 git clone --depth 1 https://github.com/EpicGames/UnrealEngine.git "${REF_ROOT}/unreal-engine"; then
    log "BLOQUÉ par accès privé/EULA : specs publiques PixelStreamingInfrastructure utilisées."
  else
    log "Clone shallow UnrealEngine accessible ; EULA et licence restent applicables."
  fi
fi

log ""
log "== Godot HTML5/WASM =="
GODOT_PUBLIC="${REPO_ROOT}/apps/web/public/engines/godot"
if [[ -f "${GODOT_PUBLIC}/index.html" ]] && find "${GODOT_PUBLIC}" -maxdepth 1 -type f -name '*.wasm' -print -quit | grep -q .; then
  cat > "${GODOT_PUBLIC}/manifest.json" <<'JSON'
{
  "available": true,
  "entry": "/engines/godot/index.html"
}
JSON
  log "Export local détecté ; manifest Godot activé."
else
  log "Aucun export HTML5/WASM Godot 4 détecté ; manifest reste inactif."
  log "Définissez NEXT_PUBLIC_GODOT_WEB_URL ou suivez apps/web/public/engines/godot/README.md."
fi

if [[ "${START_BLENDER_DOCKER:-0}" == "1" ]]; then
  log ""
  log "== Blender Docker optionnel =="
  if ! command -v docker >/dev/null 2>&1; then
    log "BLOQUÉ : Docker n’est pas disponible."
    FAILURES=$((FAILURES + 1))
  else
    docker pull lscr.io/linuxserver/blender:latest
    docker run -d --name siagents-blender --shm-size=1gb -p 3001:3001 lscr.io/linuxserver/blender:latest
    log "Blender Docker démarré. Stream HTTPS sur le port 3001 ; NON VÉRIFIÉ par ce script."
  fi
fi

if [[ "${START_PIXEL_STREAMING:-0}" == "1" ]]; then
  log ""
  log "== Pixel Streaming optionnel =="
  if [[ ! -d "${REF_ROOT}/pixel-streaming-infrastructure" ]]; then
    log "BLOQUÉ : infrastructure Pixel Streaming absente."
    FAILURES=$((FAILURES + 1))
  else
    "${REF_ROOT}/pixel-streaming-infrastructure/SignallingWebServer/platform_scripts/bash/start.sh"
    log "Script Pixel Streaming exécuté ; connexion WebRTC NON VÉRIFIÉE."
  fi
fi

log ""
log "== Commandes de démarrage =="
log "Blender Web : atelier /engines/blender (JSCAD/Three.js, pas Blender natif)."
log "Blender Docker : docker run --rm -it --shm-size=1gb -p 3001:3001 lscr.io/linuxserver/blender:latest bash"
log "Godot : exporter un projet Godot 4 en HTML5/WASM puis configurer NEXT_PUBLIC_GODOT_WEB_URL."
log "Unreal : ./SignallingWebServer/platform_scripts/bash/start.sh depuis PixelStreamingInfrastructure ; build Unreal licencié requis."
log ""
if [[ ${FAILURES} -gt 0 ]]; then
  log "Des préparations publiques sont bloquées (${FAILURES}). Consultez les lignes BLOQUÉ."
  exit 1
fi
log "Préparation terminée. Aucun C++ natif copié dans le frontend."
