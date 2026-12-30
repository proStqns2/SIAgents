export type EngineId = 'blender' | 'godot' | 'unreal';

export interface EngineDefinition {
  id: EngineId;
  name: string;
  eyebrow: string;
  description: string;
  repository: string;
  secondaryRepository?: string;
  license: string;
  licenseUrl: string;
  mode: string;
  sourceAccess: 'accessible' | 'auth-eula';
  sourceNote: string;
  route: `/engines/${EngineId}`;
}

/** Les dépôts restent des références externes : aucun code C++ n'entre dans le bundle. */
export const ENGINE_CATALOG: readonly EngineDefinition[] = [
  {
    id: 'blender',
    name: 'Blender',
    eyebrow: '3D / JSCAD + THREE.JS',
    description: 'Atelier de modélisation paramétrique avec maillage, gizmos et exports réels.',
    repository: 'https://github.com/blender/blender',
    license: 'GPLv3',
    licenseUrl: 'https://www.blender.org/about/license/',
    mode: 'JSCAD/Three.js local · Blender/Docker externe',
    sourceAccess: 'accessible',
    sourceNote: 'Clone shallow public vérifié le 29/12/2026.',
    route: '/engines/blender',
  },
  {
    id: 'godot',
    name: 'Godot',
    eyebrow: 'GODOT 4 / HTML5 + WASM',
    description: 'SceneTree, Inspector, Script et Console pour une scène Godot 4 exportée.',
    repository: 'https://github.com/godotengine/godot',
    secondaryRepository: 'https://github.com/godotengine/godot-demo-projects',
    license: 'MIT',
    licenseUrl: 'https://github.com/godotengine/godot/blob/master/LICENSE.txt',
    mode: 'SceneTree/GDScript local · export HTML5/WASM externe',
    sourceAccess: 'accessible',
    sourceNote: 'Moteur et projets de démonstration publics clonés en shallow.',
    route: '/engines/godot',
  },
  {
    id: 'unreal',
    name: 'Unreal Engine',
    eyebrow: 'UNREAL 5 / PIXEL STREAMING',
    description: 'Outliner, PBR, Blueprint Graph et lecteur WebRTC Pixel Streaming.',
    repository: 'https://github.com/EpicGames/UnrealEngine',
    secondaryRepository: 'https://github.com/EpicGames/PixelStreamingInfrastructure',
    license: 'EULA Epic Games · infrastructure MIT',
    licenseUrl: 'https://github.com/EpicGames/PixelStreamingInfrastructure/blob/master/LICENSE.md',
    mode: 'Éditeur local · Unreal/Pixel Streaming externe',
    sourceAccess: 'auth-eula',
    sourceNote: 'Dépôt UnrealEngine non accessible sans accès licencié/EULA ; specs Pixel Streaming publiques.',
    route: '/engines/unreal',
  },
] as const;

export const BLENDER_STREAM_URL = (import.meta.env.NEXT_PUBLIC_BLENDER_URL ?? '').trim();
export const GODOT_WEB_URL = (import.meta.env.NEXT_PUBLIC_GODOT_WEB_URL ?? '').trim();
export const UNREAL_SIGNALING_URL = (import.meta.env.NEXT_PUBLIC_UNREAL_SIGNALING_URL ?? '').trim();

export const BLENDER_CLONE_COMMAND = 'GIT_LFS_SKIP_SMUDGE=1 git clone --depth 1 https://github.com/blender/blender.git';
export const GODOT_CLONE_COMMAND = 'git clone --depth 1 https://github.com/godotengine/godot.git';
export const GODOT_DEMOS_CLONE_COMMAND = 'git clone --depth 1 https://github.com/godotengine/godot-demo-projects.git';
export const PIXEL_STREAMING_CLONE_COMMAND = 'git clone --depth 1 https://github.com/EpicGames/PixelStreamingInfrastructure.git';

export const BLENDER_DOCKER_COMMAND = `docker pull lscr.io/linuxserver/blender:latest
docker run --rm -it \\
  --shm-size=1gb \\
  -p 3001:3001 \\
  lscr.io/linuxserver/blender:latest bash`;

export const BLENDER_SOURCE_BUILD_COMMAND = `cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build --target blender -j$(nproc)`;

export const GODOT_BUILD_COMMAND = `scons platform=linuxbsd target=editor dev_build=yes -j$(nproc)
# Binaire produit sur x86_64 ; adapter le suffixe d’architecture si nécessaire.
./bin/godot.linuxbsd.editor.dev.x86_64 --headless --path /chemin/vers/projet --export-release "Web" /chemin/vers/export/index.html`;

export const PIXEL_STREAMING_START_COMMAND = `git clone --depth 1 https://github.com/EpicGames/PixelStreamingInfrastructure.git
cd PixelStreamingInfrastructure
./SignallingWebServer/platform_scripts/bash/start.sh`;

export function engineById(id: EngineId): EngineDefinition {
  const engine = ENGINE_CATALOG.find((item) => item.id === id);
  if (!engine) throw new Error(`Moteur inconnu : ${id}`);
  return engine;
}

/** Les URL du navigateur sont relatives ou publiques ; localhost n'est pas utilisé côté client. */
export function browserWebUrl(value: string): string | null {
  const candidate = value.trim();
  if (!candidate) return null;
  if (candidate.startsWith('/')) {
    // A protocol-relative URL is remote, not a same-origin path; also reject
    // backslash variants that browsers can normalize into a different host.
    if (candidate.startsWith('//') || candidate.includes('\\')) return null;
    return candidate;
  }
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '::1') return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function browserSignalingUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'wss:' && url.protocol !== 'ws:') return null;
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '::1') return null;
    return url.toString();
  } catch {
    return null;
  }
}
