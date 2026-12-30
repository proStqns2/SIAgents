import { useCallback, useRef, useState } from 'react';
import { AlertCircle, FolderOpen, Layers, Monitor, Plus, Upload } from '@nexus-cad/icons';
import { PlatformShell } from '../../components/PlatformShell';
import { PIXEL_STREAMING_CLONE_COMMAND, PIXEL_STREAMING_START_COMMAND, engineById } from './catalog';
import { CommandBlock, EnginePageHeader, EngineStatus, EngineSourceMeta } from './EngineChrome';
import { EngineReferenceGuide, EngineWorkspaceTabs } from './EngineWorkflow';
import type { EngineWorkspaceView } from './engine-workflow';
import { PbrViewport } from './PbrViewport';
import { PixelStream } from './PixelStream';
import { BlueprintGraph } from './BlueprintGraph';
import { ProjectWorkspace } from './ProjectWorkspace';
import { EngineHeaderTools } from './EngineHeaderTools';
import { useEngineRuntimeUrl } from './use-engine-runtime';
import { validateEngineProject, type EngineProject, type ProjectExecutionResult } from './project-model';
import {
  LocalEngineViewport,
  type LocalEngineAsset,
  type LocalEngineObject,
  type LocalEngineShape,
  type LocalEngineTool,
} from './LocalEngineViewport';

const engine = engineById('unreal');
type UnrealItemKind = 'World' | 'Actor' | 'Mesh' | 'Light' | 'Camera';
interface UnrealItem { id: string; name: string; kind: UnrealItemKind; parentId: string | null }
interface ContentFile { id: string; name: string; size: number; modified: number }
interface UnrealLog { id: number; text: string; kind: 'info' | 'error' | 'success' }

const worldItem = (): UnrealItem => ({ id: 'world', name: 'World', kind: 'World', parentId: null });

export function Unreal() {
  const [workspaceTab, setWorkspaceTab] = useState<EngineWorkspaceView>('project');
  const [items, setItems] = useState<UnrealItem[]>(() => [worldItem()]);
  const [objects, setObjects] = useState<LocalEngineObject[]>(() => [{ id: 'unreal-ground', name: 'Sol local', shape: 'cube', position: [0, -0.55, 0], rotation: [0, 0, 0], scale: [4, 0.1, 4], color: '#293743', visible: true }]);
  const [objectSelectedId, setObjectSelectedId] = useState<string | null>(null);
  const [objectTool, setObjectTool] = useState<LocalEngineTool>('move');
  const [selectedId, setSelectedId] = useState('world');
  const [viewportTab, setViewportTab] = useState<'pbr' | 'stream'>('pbr');
  const [contentFiles, setContentFiles] = useState<ContentFile[]>([]);
  const [selectedContentId, setSelectedContentId] = useState<string | null>(null);
  const [logs, setLogs] = useState<UnrealLog[]>([]);
  const logSequence = useRef(0);
  const signalingUrl = useEngineRuntimeUrl('unreal');
  const selectedItem = items.find((item) => item.id === selectedId) ?? items[0] ?? null;
  const selectedContent = contentFiles.find((file) => file.id === selectedContentId) ?? null;

  const log = useCallback((text: string, kind: UnrealLog['kind'] = 'info') => {
    logSequence.current += 1;
    setLogs((current) => [...current.slice(-39), { id: logSequence.current, text, kind }]);
  }, []);

  const addObject = (shape: LocalEngineShape, asset?: LocalEngineAsset) => {
    const id = crypto.randomUUID();
    const object: LocalEngineObject = { id, name: asset ? `Import ${asset.format.toUpperCase()}` : `Objet ${shape}`, shape, position: [0, 0.5, 0], rotation: [0, 0, 0], scale: [1, 1, 1], color: '#9bd3ff', visible: true, asset };
    setObjects((current) => [...current, object]);
    setObjectSelectedId(id);
    log(`${asset ? 'Modèle importé' : `Primitive ${shape}`} ajouté à la scène locale. Unreal Editor non exécuté.`, 'success');
  };
  const updateObject = (id: string, patch: Partial<LocalEngineObject>) => setObjects((current) => current.map((object) => object.id === id ? { ...object, ...patch } : object));

  const addItem = (kind: Exclude<UnrealItemKind, 'World'>) => {
    const item: UnrealItem = { id: crypto.randomUUID(), name: kind, kind, parentId: 'world' };
    setItems((current) => [...current, item]);
    setSelectedId(item.id);
    log(`${kind} ajouté à l’Outliner local. Aucun acteur Unreal n’a été créé.`, 'info');
  };

  const selectContent = (files: FileList | null) => {
    if (!files?.length) return;
    const next = Array.from(files).map((file) => ({ id: crypto.randomUUID(), name: file.name, size: file.size, modified: file.lastModified }));
    setContentFiles((current) => [...current, ...next]);
    setSelectedContentId(next[0]?.id ?? null);
    log(`${next.length} fichier(s) local(aux) ajouté(s) au Content Browser. Aucun import Unreal effectué.`, 'success');
  };

  const runProject = async (project: EngineProject): Promise<ProjectExecutionResult> => {
    const check = validateEngineProject(project);
    const diagnostics = check.diagnostics.map((item) => `${item.severity.toUpperCase()}${item.path ? ` ${item.path}` : ''}: ${item.message}`).join('\n');
    if (!check.valid) return { kind: 'error', message: 'Le projet Unreal contient des erreurs bloquantes.', output: diagnostics };
    return {
      kind: 'warning',
      message: 'Sources open source importées et vérifiées. Unreal Editor natif n’est pas inclus dans ce bundle.',
      output: `${diagnostics || 'Structure des sources lisible.'}\nUn .uproject et Unreal Editor licencié sont requis pour compiler ou lancer un projet Unreal.\nPixel Streaming reste disponible dans l’onglet Atelier avec une URL WebRTC publique configurée.`,
    };
  };

  return <PlatformShell active="engines" className="engines-shell unreal-shell">
    <main className="engines-page engine-workspace-page">
      <EnginePageHeader engine={engine}><EngineHeaderTools engine={engine} /><EngineStatus tone={signalingUrl ? 'warning' : 'neutral'}>{signalingUrl ? 'WebRTC à connecter' : 'Déconnecté'}</EngineStatus></EnginePageHeader>
      <EngineSourceMeta engine={engine} />
      <div className="unreal-eula-note" role="note"><AlertCircle size={17} /><div><strong>Accès UnrealEngine bloqué par auth/EULA</strong><p>Le dépôt officiel n’a pas pu être cloné sans accès licencié. Les specs publiques PixelStreamingInfrastructure (MIT) sont utilisées ; aucun contournement de licence n’est effectué.</p><a href={engine.secondaryRepository} target="_blank" rel="noreferrer">PixelStreamingInfrastructure sur GitHub</a></div></div>

      <EngineWorkspaceTabs engine="unreal" active={workspaceTab} onChange={setWorkspaceTab} />
      {workspaceTab === 'project' ? (
        <ProjectWorkspace engine="unreal" exampleUrl="/engines/unreal/example.nexus-project.json" repositoryUrl={engine.secondaryRepository ?? engine.repository} runtimeNote="Les sources Pixel Streaming MIT sont importables et vérifiables. Unreal Engine reste sous EULA : aucun compile ou lancement natif n’est simulé. Le stream WebRTC nécessite un serveur et un build Unreal externes." executeLabel="Vérifier les sources" onExecute={runProject} onOpenAtelier={() => setWorkspaceTab('atelier')} onOpenGuide={() => setWorkspaceTab('guide')} />
      ) : workspaceTab === 'guide' ? (
        <EngineReferenceGuide engine="unreal" onOpenProject={() => setWorkspaceTab('project')} onOpenAtelier={() => setWorkspaceTab('atelier')} />
      ) : (
        <>
      <section className="engine-panel local-engine-panel" aria-label="Atelier 3D local Unreal">
        <div className="engine-panel-heading"><div><p className="eyebrow">SCÈNE PRO · THREE.JS LOCAL</p><h2>Primitives, import et export GLB</h2></div><span>Aucun runtime Unreal simulé</span></div>
        <LocalEngineViewport label="Unreal" objects={objects} selectedId={objectSelectedId} tool={objectTool} onToolChange={setObjectTool} onSelect={setObjectSelectedId} onAdd={addObject} onUpdate={updateObject} onLog={log} />
      </section>
      <details className="local-engine-scene-note"><summary>Limites Unreal Engine</summary><p>Cet atelier 3D fonctionne dans le navigateur. Compilation, Blueprint et Pixel Streaming exigent un projet Unreal licencié et des serveurs externes ; ils restent distincts et ne sont pas simulés.</p></details>

      <div className="unreal-workspace-grid">
        <aside className="engine-panel unreal-outliner"><div className="engine-panel-heading"><div><p className="eyebrow">OUTLINER / LOCAL</p><h2>Acteurs de la scène</h2></div><Layers size={16} /></div><ul className="engine-tree">{items.filter((item) => !item.parentId).map((item) => <li key={item.id} className={selectedId === item.id ? 'tree-selected' : ''}><button type="button" className="tree-node-button" onClick={() => setSelectedId(item.id)}>▾ {item.name} · {item.kind}</button><ul>{items.filter((child) => child.parentId === item.id).map((child) => <li key={child.id} className={selectedId === child.id ? 'tree-selected' : ''}><button type="button" className="tree-node-button" onClick={() => setSelectedId(child.id)}>◇ {child.name} · {child.kind}</button></li>)}</ul></li>)}</ul><div className="unreal-add-actors"><span>Ajouter local</span>{(['Actor', 'Mesh', 'Light', 'Camera'] as const).map((kind) => <button type="button" key={kind} onClick={() => addItem(kind)}><Plus size={12} />{kind}</button>)}</div><p className="engine-help">Outliner éditable localement · non synchronisé avec Unreal Editor.</p></aside>

        <section className="unreal-center-column"><div className="unreal-viewport-tabs" role="tablist"><button role="tab" aria-selected={viewportTab === 'pbr'} onClick={() => setViewportTab('pbr')}><Monitor size={13} />Viewport PBR</button><button role="tab" aria-selected={viewportTab === 'stream'} onClick={() => setViewportTab('stream')}><span className="live-dot" />Pixel Streaming</button></div>{viewportTab === 'pbr' ? <div className="unreal-external-viewport-note"><PbrViewport onLog={log} /><p>Le viewport PBR ci-dessous est un aperçu local séparé. La scène interactive ci-dessus permet les transformations et l’export GLB.</p></div> : <PixelStream onLog={log} />}</section>

        <aside className="engine-panel unreal-details"><div className="engine-panel-heading"><div><p className="eyebrow">DETAILS PANEL</p><h2>{selectedItem?.name ?? 'Aucune sélection'}</h2></div><span>{selectedItem?.kind}</span></div>{selectedItem ? <div className="unreal-details-content"><label className="engine-field"><span>Nom local</span><input value={selectedItem.name} onChange={(event) => setItems((current) => current.map((item) => item.id === selectedItem.id ? { ...item, name: event.target.value } : item))} /></label><label className="engine-field"><span>Type</span><input value={selectedItem.kind} readOnly /></label><div className="unreal-detail-row"><span>Parent</span><strong>{items.find((item) => item.id === selectedItem.parentId)?.name ?? '—'}</strong></div><div className="unreal-detail-row"><span>Synchronisation</span><strong>Non connectée</strong></div><p className="engine-help">Les propriétés sont locales à cette page. Elles ne modifient pas un niveau Unreal.</p></div> : <p className="engine-muted">Sélectionnez un élément de l’Outliner.</p>}{selectedContent && <div className="unreal-content-details"><p className="eyebrow">CONTENT SELECTION</p><strong>{selectedContent.name}</strong><span>{selectedContent.size.toLocaleString('fr-FR')} octets</span><span>Modification locale : {new Date(selectedContent.modified).toLocaleString('fr-FR')}</span></div>}</aside>
      </div>

      <section className="engine-panel unreal-content-browser"><div className="engine-panel-heading"><div><p className="eyebrow">CONTENT BROWSER / LOCAL</p><h2>Fichiers sélectionnés</h2></div><label className="engine-button engine-button-secondary"><Upload size={13} />Ajouter des fichiers<input className="sr-only" type="file" multiple accept=".uasset,.umap,.glb,.gltf,.obj,.stl" onChange={(event) => selectContent(event.target.files)} /></label></div>{contentFiles.length ? <div className="unreal-content-grid">{contentFiles.map((file) => <button type="button" key={file.id} className={selectedContentId === file.id ? 'selected' : ''} onClick={() => setSelectedContentId(file.id)}><FolderOpen size={16} /><span><strong>{file.name}</strong><small>{file.size.toLocaleString('fr-FR')} octets</small></span></button>)}</div> : <div className="unreal-content-empty"><FolderOpen size={22} /><p>Aucun fichier local sélectionné. Ajoutez des fichiers pour les inspecter ici ; ils ne sont pas importés dans Unreal.</p></div>}</section>

      <section className="engine-panel unreal-blueprint-section"><div className="engine-panel-heading"><div><p className="eyebrow">NODE / BLUEPRINT GRAPH</p><h2>Graphe connecté · @xyflow/react</h2></div><span>Local · non compilé</span></div><BlueprintGraph /></section>

      <details className="engine-setup-details"><summary>Commandes Pixel Streaming / Unreal externe</summary><div className="engine-setup-grid"><CommandBlock command={PIXEL_STREAMING_CLONE_COMMAND} label="Infrastructure publique · clone shallow" /><CommandBlock command={PIXEL_STREAMING_START_COMMAND} label="Serveur de signalisation (non lancé ici)" /><CommandBlock command={'<chemin-vers-executable-du-jeu> -PixelStreamingSignallingURL="ws://<hote-signaling>:8888"'} label="Streamer Unreal 5.8 · port streamer 8888" /></div><p className="engine-help">Un build Unreal Engine licencié, un projet avec Pixel Streaming et un serveur compatible avec la version UE sont requis. Le serveur et le stream ne sont pas démarrés par ce site.</p></details>
        </>
      )}
      {workspaceTab !== 'project' && <section className="unreal-console engine-console"><div className="engine-console-heading"><span>CONSOLE UNREAL / LOCAL</span><span>{logs.length} événements</span></div><div role="log" aria-live="polite">{logs.length ? logs.map((entry) => <p key={entry.id} className={`log-${entry.kind}`}>{entry.text}</p>) : <p className="engine-muted">Aucune connexion ni compilation Unreal effectuée.</p>}</div></section>}
      <footer className="engine-workspace-footer"><span>Unreal EULA Epic Games · PixelStreamingInfrastructure MIT</span><span>{signalingUrl ? 'URL WebRTC configurée · connexion manuelle' : 'NEXT_PUBLIC_UNREAL_SIGNALING_URL non renseigné'}</span></footer>
    </main>
  </PlatformShell>;
}
