import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Download, FolderOpen, Monitor, Plus, Trash2, Upload } from '@nexus-cad/icons';
import { PlatformShell } from '../../components/PlatformShell';
import {
  GODOT_BUILD_COMMAND,
  GODOT_CLONE_COMMAND,
  GODOT_DEMOS_CLONE_COMMAND,
  GODOT_WEB_URL,
  browserWebUrl,
  engineById,
} from './catalog';
import { CommandBlock, EnginePageHeader, EngineStatus, EngineSourceMeta } from './EngineChrome';
import { EngineReferenceGuide, EngineWorkspaceTabs } from './EngineWorkflow';
import type { EngineWorkspaceView } from './engine-workflow';
import { ProjectWorkspace } from './ProjectWorkspace';
import { EngineHeaderTools } from './EngineHeaderTools';
import { useEngineRuntimeUrl } from './use-engine-runtime';
import { saveEngineRuntime } from './engine-runtime';
import { validateEngineProject, type EngineProject, type ProjectExecutionResult } from './project-model';
import {
  LocalEngineViewport,
  type LocalEngineAsset,
  type LocalEngineObject,
  type LocalEngineShape,
  type LocalEngineTool,
} from './LocalEngineViewport';

const engine = engineById('godot');
const NODE_TYPES = ['Node3D', 'MeshInstance3D', 'DirectionalLight3D', 'Camera3D', 'RigidBody3D'] as const;
type GodotNodeType = typeof NODE_TYPES[number];
interface GodotSceneNode {
  id: string;
  name: string;
  type: GodotNodeType;
  parentId: string | null;
  position: [number, number, number];
  visible: boolean;
  meshPath: string;
  mass: number;
  energy: number;
  fov: number;
}
interface ConsoleEntry { id: number; text: string; kind: 'info' | 'error' | 'success' }
interface GodotManifest { available?: unknown; entry?: unknown; reason?: unknown }

const rootNode = (): GodotSceneNode => ({
  id: 'scene-root', name: 'Scene', type: 'Node3D', parentId: null,
  position: [0, 0, 0], visible: true, meshPath: '', mass: 1, energy: 1, fov: 75,
});

function nodeLabel(node: GodotSceneNode): string {
  return `${node.name} · ${node.type}`;
}

function highlightLine(line: string): ReactNode[] {
  const parts = line.split(/(\s+|\b(?:extends|class_name|func|var|const|if|elif|else|for|while|return|pass|true|false|null|and|or|not|self|super|void|float|int|String|Node3D|MeshInstance3D|DirectionalLight3D|Camera3D|RigidBody3D)\b|"(?:[^"\\]|\\.)*"|#.*$)/g);
  return parts.filter((part) => part !== '').map((part, index) => {
    let className = '';
    if (part.startsWith('#')) className = 'token-comment';
    else if (/^"/.test(part)) className = 'token-string';
    else if (/^(extends|class_name|func|var|const|if|elif|else|for|while|return|pass|and|or|not|self|super|void)$/.test(part)) className = 'token-keyword';
    else if (/^(true|false|null)$/.test(part)) className = 'token-literal';
    else if (NODE_TYPES.includes(part as GodotNodeType)) className = 'token-type';
    else if (/^\d+(?:\.\d+)?$/.test(part)) className = 'token-number';
    return <span className={className} key={`${index}-${part}`}>{part}</span>;
  });
}

function ScriptEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <div className="godot-script-editor"><div><label htmlFor="godot-script">Script GDScript local</label><textarea id="godot-script" value={value} onChange={(event) => onChange(event.target.value)} placeholder={'extends Node3D\n\nfunc _ready():\n\tpass'} spellCheck={false} /></div><div className="godot-script-preview"><span>APERÇU COLORÉ · NON INJECTÉ</span><pre aria-label="Aperçu coloré du script"><code>{value ? value.split('\n').map((line, index) => <span key={index}>{highlightLine(line)}{'\n'}</span>) : <span className="token-comment">// Écrivez un script GDScript local.</span>}</code></pre></div></div>;
}

export function Godot() {
  const [workspaceTab, setWorkspaceTab] = useState<EngineWorkspaceView>('project');
  const [nodes, setNodes] = useState<GodotSceneNode[]>(() => [rootNode()]);
  const [objects, setObjects] = useState<LocalEngineObject[]>(() => [{ id: 'godot-ground', name: 'Plan local', shape: 'cube', position: [0, -0.55, 0], rotation: [0, 0, 0], scale: [4, 0.1, 4], color: '#263746', visible: true }]);
  const [objectSelectedId, setObjectSelectedId] = useState<string | null>(null);
  const [objectTool, setObjectTool] = useState<LocalEngineTool>('move');
  const [selectedId, setSelectedId] = useState('scene-root');
  const [script, setScript] = useState('');
  const [bottomTab, setBottomTab] = useState<'script' | 'console'>('script');
  const [consoleEntries, setConsoleEntries] = useState<ConsoleEntry[]>([]);
  const configuredRuntimeUrl = useEngineRuntimeUrl('godot');
  const [runtimeInput, setRuntimeInput] = useState(() => configuredRuntimeUrl ?? GODOT_WEB_URL);
  const [runtimeUrl, setRuntimeUrl] = useState<string | null>(() => configuredRuntimeUrl);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [localExportAvailable, setLocalExportAvailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const consoleSequence = useRef(0);
  const viewportRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const selectedNode = nodes.find((node) => node.id === selectedId) ?? nodes[0] ?? null;
  const configuredEnvUrl = browserWebUrl(GODOT_WEB_URL);

  const log = useCallback((text: string, kind: ConsoleEntry['kind'] = 'info') => {
    consoleSequence.current += 1;
    setConsoleEntries((current) => [...current.slice(-49), { id: consoleSequence.current, text, kind }]);
  }, []);

  const addObject = (shape: LocalEngineShape, asset?: LocalEngineAsset) => {
    const id = crypto.randomUUID();
    const object: LocalEngineObject = { id, name: asset ? `Import ${asset.format.toUpperCase()}` : `Objet ${shape}`, shape, position: [0, 0.5, 0], rotation: [0, 0, 0], scale: [1, 1, 1], color: '#9bd3ff', visible: true, asset };
    setObjects((current) => [...current, object]);
    setObjectSelectedId(id);
    log(`${asset ? 'Modèle importé' : `Primitive ${shape}`} ajouté à la scène locale Three.js. Godot non exécuté.`, 'success');
  };
  const updateObject = (id: string, patch: Partial<LocalEngineObject>) => setObjects((current) => current.map((object) => object.id === id ? { ...object, ...patch } : object));

  useEffect(() => {
    if (configuredRuntimeUrl) {
      setRuntimeInput(configuredRuntimeUrl);
      setRuntimeUrl(configuredRuntimeUrl);
      setIframeLoaded(false);
      return;
    }
    let cancelled = false;
    fetch('/engines/godot/manifest.json', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return null;
        return await response.json() as GodotManifest;
      })
      .then((manifest) => {
        if (cancelled || !manifest || manifest.available !== true || typeof manifest.entry !== 'string') return;
        const entry = browserWebUrl(manifest.entry);
        if (!entry) return;
        setLocalExportAvailable(true);
        setRuntimeUrl(entry);
        setRuntimeInput(entry);
        log('Manifest Godot détecté : export HTML5 local disponible.', 'success');
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(`Manifest Godot local non lisible : ${caught instanceof Error ? caught.message : 'erreur réseau'}`);
      });
    return () => { cancelled = true; };
  }, [configuredRuntimeUrl, log]);

  const addNode = (type: GodotNodeType) => {
    const parent = selectedNode ?? nodes[0];
    if (!parent) return;
    const node: GodotSceneNode = {
      ...rootNode(), id: crypto.randomUUID(), name: type, type, parentId: parent.id,
    };
    setNodes((current) => [...current, node]);
    setSelectedId(node.id);
    log(`Nœud ${type} ajouté sous ${parent.name} dans la scène locale. Godot non exécuté.`, 'success');
  };

  const deleteSelected = () => {
    if (!selectedNode || !selectedNode.parentId) return;
    const idsToRemove = new Set([selectedNode.id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const node of nodes) {
        if (node.parentId && idsToRemove.has(node.parentId) && !idsToRemove.has(node.id)) {
          idsToRemove.add(node.id);
          changed = true;
        }
      }
    }
    setNodes((current) => current.filter((node) => !idsToRemove.has(node.id)));
    setSelectedId('scene-root');
    log(`Nœud ${selectedNode.name} et ses descendants supprimés de la scène locale.`, 'info');
  };

  const updateSelected = (patch: Partial<GodotSceneNode>) => {
    if (!selectedNode) return;
    setNodes((current) => current.map((node) => node.id === selectedNode.id ? { ...node, ...patch } : node));
  };

  const importScene = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const headers = [...text.matchAll(/^\[node\s+name="([^"]+)"(?:\s+type="([^"]+)")?(?:\s+parent="([^"]+)")?\]/gm)];
      if (!headers.length) throw new Error('Aucun bloc [node] Godot trouvé.');
      const imported: GodotSceneNode[] = [];
      const pathIds = new Map<string, string>();
      for (const header of headers) {
        const name = header[1];
        const rawType = header[2];
        const parentPath = header[3];
        if (!name || !rawType || !NODE_TYPES.includes(rawType as GodotNodeType)) continue;
        const id = crypto.randomUUID();
        const parentId = parentPath === '.' || !parentPath ? null : pathIds.get(parentPath) ?? null;
        const node: GodotSceneNode = { ...rootNode(), id, name, type: rawType as GodotNodeType, parentId };
        imported.push(node);
        const nodePath = parentPath && parentPath !== '.' ? `${parentPath}/${name}` : name;
        pathIds.set(nodePath, id);
        if (!pathIds.has(name)) pathIds.set(name, id);
      }
      if (!imported.length) throw new Error('Les types de nœuds ne sont pas pris en charge par cet importateur local.');
      setNodes(imported);
      setSelectedId(imported[0]?.id ?? 'scene-root');
      log(`Scène ${file.name} importée : ${imported.length} nœuds lus. Aucun runtime Godot lancé.`, 'success');
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Import .tscn impossible.';
      setError(message);
      log(message, 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const loadRuntime = () => {
    const safeUrl = browserWebUrl(runtimeInput);
    if (!safeUrl) {
      setError('URL Godot invalide. Utilisez une URL HTTP(S) publique ou un chemin relatif servi par le proxy.');
      return;
    }
    if (safeUrl.startsWith('/engines/godot/') && !localExportAvailable) {
      setError('Export local absent. Placez un export HTML5/WASM Godot 4 dans public/engines/godot puis mettez son manifest à jour.');
      return;
    }
    const persistence = saveEngineRuntime('godot', safeUrl);
    if (!persistence.ok) {
      setError(persistence.error);
      return;
    }
    setError(null);
    setRuntimeUrl(safeUrl);
    setIframeLoaded(false);
    log(`Iframe Godot demandée : ${safeUrl}. Chargement du fichier, pas preuve d’exécution.`, 'info');
  };

  const runProject = async (project: EngineProject): Promise<ProjectExecutionResult> => {
    const check = validateEngineProject(project);
    const diagnostics = check.diagnostics.map((item) => `${item.severity.toUpperCase()}${item.path ? ` ${item.path}` : ''}: ${item.message}`).join('\n');
    if (!check.valid) return { kind: 'error', message: 'Le projet Godot contient des erreurs bloquantes.', output: diagnostics };
    const safeUrl = browserWebUrl(runtimeInput);
    if (safeUrl && (!safeUrl.startsWith('/engines/godot/') || localExportAvailable)) {
      const persistence = saveEngineRuntime('godot', safeUrl);
      if (!persistence.ok) return { kind: 'error', message: persistence.error, output: diagnostics };
      setRuntimeUrl(safeUrl);
      setIframeLoaded(false);
      return {
        kind: 'warning',
        message: `Export Godot configuré : ${safeUrl}. Ouvrez l’atelier pour demander l’iframe.`,
        output: `${diagnostics || 'Structure du projet lisible.'}\nLe chargement d’une iframe ne prouve ni la compilation ni l’exécution Godot. Vérifiez la console du runtime dans l’atelier.`,
      };
    }
    return {
      kind: 'warning',
      message: 'Projet Godot importé et vérifié. Aucun export HTML5/WASM n’est configuré.',
      output: `${diagnostics || 'Structure du projet lisible.'}\nExécution native : godot --headless --path <projet>\nExport Web : godot --headless --path <projet> --export-release "Web" <export>/index.html`,
    };
  };

  const fullscreen = async () => {
    try {
      if (!viewportRef.current?.requestFullscreen) throw new Error('Plein écran non disponible dans ce navigateur.');
      await viewportRef.current.requestFullscreen();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Plein écran refusé.');
    }
  };

  const runtimeStatus = runtimeUrl ? iframeLoaded ? 'Export iframe chargé' : 'Export à charger' : 'Export requis';
  const runtimeTone = runtimeUrl ? iframeLoaded ? 'success' : 'warning' : 'neutral';

  return (
    <PlatformShell active="engines" className="engines-shell godot-shell">
      <main className="engines-page engine-workspace-page">
        <EnginePageHeader engine={engine}><EngineHeaderTools engine={engine} /><EngineStatus tone={runtimeTone}>{runtimeStatus}</EngineStatus></EnginePageHeader>
        <EngineSourceMeta engine={engine} />
        <EngineWorkspaceTabs engine="godot" active={workspaceTab} onChange={setWorkspaceTab} />
        {error && <div className="engine-error-banner" role="alert"><span>{error}</span><button type="button" onClick={() => setError(null)} aria-label="Fermer l’erreur">×</button></div>}
        {workspaceTab === 'project' ? (
          <ProjectWorkspace engine="godot" exampleUrl="/engines/godot/example.nexus-project.json" repositoryUrl={engine.secondaryRepository ?? engine.repository} runtimeNote="Le projet .tscn/.gd est importé et vérifié localement. L’exécution Godot Web utilise uniquement un export HTML5/WASM réel configuré ; aucun runtime Godot n’est simulé." executeLabel="Vérifier / lancer l’export" onExecute={runProject} onOpenAtelier={() => setWorkspaceTab('atelier')} onOpenGuide={() => setWorkspaceTab('guide')} />
        ) : workspaceTab === 'guide' ? (
          <EngineReferenceGuide engine="godot" onOpenProject={() => setWorkspaceTab('project')} onOpenAtelier={() => setWorkspaceTab('atelier')} />
        ) : (
          <>
        <div className="godot-config-bar"><label htmlFor="godot-runtime-url">Export HTML5/WASM Godot 4</label><div><input id="godot-runtime-url" type="text" value={runtimeInput} onChange={(event) => setRuntimeInput(event.target.value)} placeholder="https://…/index.html ou /engines/godot/index.html" /><button type="button" className="engine-button engine-button-primary" onClick={loadRuntime}><Monitor size={14} />Charger l’export</button><button type="button" className="engine-button engine-button-ghost" onClick={() => void fullscreen()}>Plein écran</button></div><p>{configuredEnvUrl ? 'NEXT_PUBLIC_GODOT_WEB_URL est configuré.' : 'Aucun export n’est inclus par défaut. Le manifest local est volontairement inactif.'}</p></div>

        <section className="engine-panel local-engine-panel" aria-label="Atelier 3D local Godot">
          <div className="engine-panel-heading"><div><p className="eyebrow">SCÈNE PRO · THREE.JS LOCAL</p><h2>Modèle, transformation et export GLB</h2></div><span>Aucun runtime natif</span></div>
          <LocalEngineViewport label="Godot" objects={objects} selectedId={objectSelectedId} tool={objectTool} onToolChange={setObjectTool} onSelect={setObjectSelectedId} onAdd={addObject} onUpdate={updateObject} onLog={log} />
        </section>
        <details className="local-engine-scene-note" open><summary>Scène et export Godot réels</summary><p>Le viewport local prépare les objets et exporte du GLB. Pour exécuter un projet Godot, chargez un vrai export HTML5/WASM ou ouvrez le projet dans Godot ; l’aperçu Three.js ne prétend pas compiler GDScript.</p></details>

        <div className="godot-workspace-grid">
          <aside className="engine-panel godot-scene-tree"><div className="engine-panel-heading"><div><p className="eyebrow">SCENETREE / LOCAL</p><h2>Hiérarchie de scène</h2></div><FolderOpen size={16} /></div><input ref={fileInputRef} className="sr-only" type="file" accept=".tscn,text/plain" onChange={(event) => void importScene(event.target.files?.[0])} /><button type="button" className="engine-button engine-button-ghost" onClick={() => fileInputRef.current?.click()}><Upload size={13} />Importer .tscn</button><ul className="engine-tree godot-tree">{nodes.filter((node) => !node.parentId).map((node) => <GodotTreeNode key={node.id} node={node} nodes={nodes} selectedId={selectedId} onSelect={setSelectedId} />)}</ul><div className="godot-node-palette"><p className="eyebrow">AJOUTER UN NŒUD</p>{NODE_TYPES.map((type) => <button type="button" key={type} onClick={() => addNode(type)}><Plus size={12} />{type}</button>)}</div><p className="engine-help">Scène d’édition locale · non exécutée par Godot.</p></aside>

          <section className="godot-center-column" ref={viewportRef}>
            <div className="godot-viewport-toolbar"><span><span className="live-dot" /> VIEWPORT 3D</span><span>{runtimeUrl ? 'IFRAME ISOLÉE' : 'AUCUN RUNTIME CHARGÉ'}</span></div>
            <div className="godot-viewport">{runtimeUrl ? <iframe key={runtimeUrl} src={runtimeUrl} title="Export HTML5 Godot 4" sandbox="allow-scripts allow-same-origin allow-pointer-lock" allow="autoplay; fullscreen; gamepad" onLoad={() => { setIframeLoaded(true); log('Iframe de l’export Godot chargée. Le parent ne peut pas inspecter son état interne.', 'info'); }} /> : <div className="godot-viewport-empty"><div className="godot-reference-grid" aria-hidden="true" /><div><Monitor size={28} /><strong>Export Godot HTML5/WASM requis</strong><p>La scène locale ci-dessus est active. Pour le runtime Godot, configurez un export HTML5/WASM réel.</p></div></div>}</div>
            <div className="godot-viewport-footer"><span>{runtimeUrl ? iframeLoaded ? 'Fichier iframe chargé · état Godot non inspectable' : 'Chargement de l’export…' : 'Grille de repère uniquement · aucune géométrie fictive'}</span><button type="button" onClick={() => void fullscreen()}><Monitor size={13} />Plein écran</button></div>
          </section>

          <aside className="engine-panel godot-inspector"><div className="engine-panel-heading"><div><p className="eyebrow">INSPECTOR</p><h2>{selectedNode?.name ?? 'Aucun nœud'}</h2></div><span>{selectedNode?.type}</span></div>{selectedNode ? <div className="godot-inspector-content"><label className="engine-field"><span>Nom du nœud</span><input value={selectedNode.name} onChange={(event) => updateSelected({ name: event.target.value })} /></label><label className="engine-field"><span>Type</span><input value={selectedNode.type} readOnly /></label><label className="engine-field engine-checkbox"><span><input type="checkbox" checked={selectedNode.visible} onChange={(event) => updateSelected({ visible: event.target.checked })} />Visible</span></label>{selectedNode.type === 'MeshInstance3D' && <label className="engine-field"><span>Mesh (chemin local)</span><input value={selectedNode.meshPath} onChange={(event) => updateSelected({ meshPath: event.target.value })} placeholder="res://mesh.mesh" /></label>}{selectedNode.type === 'RigidBody3D' && <label className="engine-field"><span>Masse</span><input type="number" min="0" step="any" value={selectedNode.mass} onChange={(event) => updateSelected({ mass: event.target.valueAsNumber || 0 })} /></label>}{selectedNode.type === 'DirectionalLight3D' && <label className="engine-field"><span>Énergie</span><input type="number" min="0" step="any" value={selectedNode.energy} onChange={(event) => updateSelected({ energy: event.target.valueAsNumber || 0 })} /></label>}{selectedNode.type === 'Camera3D' && <label className="engine-field"><span>FOV</span><input type="number" min="1" max="179" value={selectedNode.fov} onChange={(event) => updateSelected({ fov: event.target.valueAsNumber || 75 })} /></label>}<fieldset className="engine-vector-field"><legend>Position locale</legend><div>{selectedNode.position.map((value, index) => <label key={index}><span>{['X', 'Y', 'Z'][index]}</span><input aria-label={`Position ${['X', 'Y', 'Z'][index]}`} type="number" step="any" value={value} onChange={(event) => { const position = [...selectedNode.position] as [number, number, number]; position[index] = Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : 0; updateSelected({ position }); }} /></label>)}</div></fieldset><button type="button" className="engine-button engine-button-danger" onClick={deleteSelected} disabled={!selectedNode.parentId}><Trash2 size={13} />Supprimer le nœud</button><p className="engine-help">Ces propriétés décrivent la scène locale ; elles ne sont pas envoyées à un export Godot.</p></div> : <p className="engine-muted">Sélectionnez un nœud.</p>}</aside>
        </div>

        <section className="engine-panel godot-bottom-panel"><div className="godot-bottom-tabs" role="tablist"><button role="tab" aria-selected={bottomTab === 'script'} onClick={() => setBottomTab('script')}>Script</button><button role="tab" aria-selected={bottomTab === 'console'} onClick={() => setBottomTab('console')}>Console <span>{consoleEntries.length}</span></button></div>{bottomTab === 'script' ? <ScriptEditor value={script} onChange={setScript} /> : <div className="godot-console" role="log" aria-live="polite">{consoleEntries.length ? consoleEntries.map((entry) => <p key={entry.id} className={`log-${entry.kind}`}>{entry.text}</p>) : <p className="engine-muted">Console locale vide. Les actions de scène et de chargement apparaissent ici.</p>}</div>}</section>

        <details className="engine-setup-details"><summary><Download size={14} />Commandes Godot 4 / export HTML5</summary><div className="engine-setup-grid"><CommandBlock command={GODOT_CLONE_COMMAND} label="Moteur · clone shallow" /><CommandBlock command={GODOT_DEMOS_CLONE_COMMAND} label="Projets de démonstration · clone shallow" /><CommandBlock command={GODOT_BUILD_COMMAND} label="Compilation + export (à adapter au projet)" /></div><p className="engine-help">L’export Web doit être produit par Godot 4 avec ses templates d’export. Ce repository ne contient ni binaire Godot ni WASM compilé.</p></details>
          </>
        )}
        <footer className="engine-workspace-footer"><span>Godot MIT · SceneTree local · export HTML5/WASM externe</span><a href={engine.secondaryRepository} target="_blank" rel="noreferrer">Projets Godot <Download size={12} /></a></footer>
      </main>
    </PlatformShell>
  );
}

function GodotTreeNode({ node, nodes, selectedId, onSelect }: { node: GodotSceneNode; nodes: GodotSceneNode[]; selectedId: string; onSelect: (id: string) => void }) {
  const children = nodes.filter((candidate) => candidate.parentId === node.id);
  return <li className={selectedId === node.id ? 'tree-selected' : ''}><button type="button" className="tree-node-button" onClick={() => onSelect(node.id)}><span>▾</span><span>{nodeLabel(node)}</span></button>{children.length > 0 && <ul>{children.map((child) => <GodotTreeNode key={child.id} node={child} nodes={nodes} selectedId={selectedId} onSelect={onSelect} />)}</ul>}</li>;
}
