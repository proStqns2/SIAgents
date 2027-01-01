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

/** Catalogue partagé par les ateliers et la page Doom Solutions. */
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

export function engineById(id: EngineId): EngineDefinition {
  const engine = ENGINE_CATALOG.find((item) => item.id === id);
  if (!engine) throw new Error(`Moteur inconnu : ${id}`);
  return engine;
}
