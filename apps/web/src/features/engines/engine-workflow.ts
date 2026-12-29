import type { EngineId } from './catalog';

export type EngineWorkspaceView = 'project' | 'atelier' | 'guide';

export interface EngineWorkflowStep {
  id: string;
  label: string;
  title: string;
  description: string;
  local: string;
  runtime: string;
  target: 'project' | 'atelier';
}

export interface EngineWorkflow {
  videoUrl: string;
  videoTitle: string;
  videoDuration: string;
  steps: readonly EngineWorkflowStep[];
}

/** Same five-stage path in every workbench; never claims a native engine ran. */
export const ENGINE_WORKFLOWS: Record<EngineId, EngineWorkflow> = {
  blender: {
    videoUrl: 'https://www.youtube.com/watch?v=A_wKheJ1Dws',
    videoTitle: 'Blender 2.80 — Petite présentation et prise en main',
    videoDuration: '08:20',
    steps: [
      { id: 'project', label: 'Projet', title: 'Ouvrir un projet', description: 'Importez les sources du projet ou chargez l’exemple open source. Les fichiers restent dans l’arborescence locale.', local: 'Projet · import de fichiers et .nexus-project.json', runtime: 'Le .blend et les scripts Python exigent Blender natif.', target: 'project' },
      { id: 'edit', label: 'Scène & édition', title: 'Navigator et modéliser', description: 'Sélectionnez la scène, passez des modes Object à Edit et utilisez les transformations G, R et S. Pour le maillage Web, compilez le source JSCAD.', local: 'Outliner · modes · Transform · keyframes', runtime: 'Le worker JSCAD produit un maillage ; il ne reproduce pas tout Blender.', target: 'atelier' },
      { id: 'run', label: 'Exécution', title: 'Compiler puis inspecter', description: 'Lancez le source JSCAD dans le worker, puis observez le maillage et la timeline. Un stream Docker reste un service externe à configurer.', local: 'Atelier 3D · compilation JSCAD locale', runtime: 'Blender natif/Docker/WebRTC n’est pas lancé par cette page.', target: 'atelier' },
      { id: 'inspect', label: 'Inspection', title: 'Contrôler l’objet', description: 'Consultez Outliner, Properties, les triangles et la console. Vérifiez que le maillage affiché correspond bien au source compilé.', local: 'Scene Collection · Properties · console', runtime: 'Les modificateurs et la physique native ne sont pas simulés.', target: 'atelier' },
      { id: 'export', label: 'Export', title: 'Exporter le résultat', description: 'Téléchargez les exports OBJ, STL ou GLB du maillage courant, ou exportez le dossier du projet.', local: 'Exports du maillage · export du projet JSON', runtime: 'Un .blend doit être produit et ouvert dans Blender natif.', target: 'atelier' },
    ],
  },
  godot: {
    videoUrl: 'https://www.youtube.com/watch?v=TLG2yVpLDT8',
    videoTitle: 'The new ultimate introduction to Godot',
    videoDuration: '8:56:40',
    steps: [
      { id: 'project', label: 'Projet', title: 'Créer et ouvrir une scène', description: 'Importez un dossier Godot avec project.godot ou chargez l’exemple. La scène .tscn est lue dans SceneTree.', local: 'Projet · fichiers · import .tscn', runtime: 'Le projet doit être ouvert dans Godot 4 pour une édition native.', target: 'project' },
      { id: 'edit', label: 'Scène & édition', title: 'Composer les nœuds', description: 'Ajoutez des nœuds, réorganisez la hiérarchie locale et modifiez les propriétés de l’Inspector. Écrivez le GDScript dans l’éditeur prévu.', local: 'SceneTree · Inspector · Script GDScript', runtime: 'La scène et le script locaux ne sont pas envoyés à un export Godot.', target: 'atelier' },
      { id: 'run', label: 'Exécution', title: 'Lancer le vrai export', description: 'Configurez une URL d’export HTML5/WASM Godot 4 et chargez-la dans le viewport. Le chargement de l’iframe ne prouve pas l’exécution.', local: 'Bouton Vérifier / lancer l’export dans Projet', runtime: 'Godot Web/WASM nécessite un export réel, produit par Godot.', target: 'atelier' },
      { id: 'inspect', label: 'Inspection', title: 'Suivre la scène et la console', description: 'Inspectez les nœuds, les propriétés locales et les messages de chargement. Pour un diagnostic Godot complet, consultez la console de l’export.', local: 'Inspector · Script · Console locale', runtime: 'Aucun runtime Godot n’est simulé sans export HTML5/WASM.', target: 'atelier' },
      { id: 'export', label: 'Export', title: 'Exporter le projet', description: 'Exportez le dossier complet en JSON NEXUS pour le conserver, puis produisez le build Web avec Godot 4.', local: 'Exporter · projet .nexus-project.json', runtime: 'HTML5/WASM et les templates d’export sont externes à cette page.', target: 'project' },
    ],
  },
  unreal: {
    videoUrl: 'https://www.youtube.com/watch?v=DXDe-2BC4cE',
    videoTitle: 'Unreal in 100 Seconds',
    videoDuration: '02:52',
    steps: [
      { id: 'project', label: 'Projet', title: 'Ouvrir les sources', description: 'Importez un projet .uproject, des assets ou les sources Pixel Streaming MIT. Chargez l’exemple fourni pour découvrir l’arborescence.', local: 'Projet · Content Browser local', runtime: 'Unreal Engine est sous licence/EULA et n’est pas inclus.', target: 'project' },
      { id: 'edit', label: 'Scène & édition', title: 'Composer Actors et Blueprints', description: 'Ajoutez des Actors localement, importez des fichiers dans le Content Browser et éditez le graphe Blueprint pour comprendre le flux.', local: 'Outliner · Details · Blueprint Graph', runtime: 'Ces éléments locaux ne modifient pas un niveau Unreal Editor.', target: 'atelier' },
      { id: 'run', label: 'Exécution', title: 'Jouer avec un build réel', description: 'Utilisez Pixel Streaming avec un build Unreal licencié et un serveur WebRTC configuré. Aucun Play natif n’est simulé.', local: 'Atelier · Pixel Streaming', runtime: 'Unreal Editor et le serveur de signalisation sont externes.', target: 'atelier' },
      { id: 'inspect', label: 'Inspection', title: 'Vérifier l’état', description: 'Observez Outliner, Details, les fichiers Content Browser et l’état de connexion du stream. Les messages restent locaux.', local: 'Details · console · statut Pixel Streaming', runtime: 'Un stream chargé ne prouve pas une compilation Unreal.', target: 'atelier' },
      { id: 'export', label: 'Export', title: 'Exporter les sources', description: 'Exportez le projet NEXUS avec ses sources et assets. Les niveaux, assets et builds Unreal doivent être produits par Unreal Editor.', local: 'Exporter · projet .nexus-project.json', runtime: '.umap, .uasset et builds natifs restent dans Unreal licencié.', target: 'project' },
    ],
  },
};

export function engineWorkflow(id: EngineId): EngineWorkflow {
  return ENGINE_WORKFLOWS[id];
}
