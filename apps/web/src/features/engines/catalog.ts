export { ENGINE_CATALOG, engineById } from '../../lib/engine-catalog';
export type { EngineDefinition, EngineId } from '../../lib/engine-catalog';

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
