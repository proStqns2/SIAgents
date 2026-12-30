import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { CadBlueprintSchema, type CadBlueprint, type EngineeringBlueprint } from '@nexus-cad/unified-kernel';
import { CadWorkerClient } from '@nexus-cad/cad-kernel/client';
import type { CadBuildResult } from '@nexus-cad/cad-kernel';
import { Download, Play, Save, Settings2, Upload } from '@nexus-cad/icons';
import type { Mesh } from 'three';
import { PlatformShell } from '../../components/PlatformShell';
import { useDocumentStore } from '../../store/document-store';
import {
  BLENDER_DOCKER_COMMAND,
  BLENDER_SOURCE_BUILD_COMMAND,
  BLENDER_CLONE_COMMAND,
  engineById,
} from './catalog';
import { CommandBlock, EnginePageHeader, EngineStatus, EngineSourceMeta } from './EngineChrome';
import { EngineReferenceGuide, EngineWorkspaceTabs } from './EngineWorkflow';
import type { EngineWorkspaceView } from './engine-workflow';
import { BlenderViewport, type BlenderMode, type BlenderTool, type BlenderTransform } from './BlenderViewport';
import { ProjectWorkspace } from './ProjectWorkspace';
import { EngineHeaderTools } from './EngineHeaderTools';
import { useEngineRuntimeUrl } from './use-engine-runtime';
import type { EngineProject, ProjectExecutionResult } from './project-model';
import { importMeshFile } from './mesh-import';

const engine = engineById('blender');
const defaultSource = 'function main(params) {\n  return cuboid({ size: [params.width, params.height, params.depth] });\n}';
const initialMaterial: CadBlueprint['material'] = { albedo: '#9bd3ff', metalness: 0.25, roughness: 0.38, density: 1000 };
const identityTransform = (): BlenderTransform => ({ position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] });

type WorkspaceTab = EngineWorkspaceView | 'source-docker';
type SourceTab = 'source' | 'docker';
type PropertiesTab = 'transform' | 'modifiers' | 'materials' | 'physics';
type BuildStatus = 'empty' | 'compiling' | 'ready' | 'error';
interface Keyframe { frame: number; transform: BlenderTransform }
interface LogEntry { id: number; text: string; kind: 'info' | 'error' | 'success' }

function parameterNames(source: string): string[] {
  return [...new Set([...source.matchAll(/params\.([a-z][a-z0-9_]*)/g)].map((match) => match[1]).filter((name): name is string => Boolean(name)))];
}

function interpolateTransform(frame: number, keyframes: Keyframe[]): BlenderTransform {
  const sorted = [...keyframes].sort((a, b) => a.frame - b.frame);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last) return identityTransform();
  if (frame <= first.frame) return first.transform;
  if (frame >= last.frame) return last.transform;
  const nextIndex = sorted.findIndex((keyframe) => keyframe.frame >= frame);
  const next = sorted[nextIndex];
  const previous = sorted[Math.max(0, nextIndex - 1)];
  if (!next || !previous || next.frame === previous.frame) return next?.transform ?? first.transform;
  const amount = (frame - previous.frame) / (next.frame - previous.frame);
  const mix = (a: number, b: number) => a + (b - a) * amount;
  return {
    position: previous.transform.position.map((value, index) => mix(value, next.transform.position[index] ?? value)) as BlenderTransform['position'],
    rotation: previous.transform.rotation.map((value, index) => mix(value, next.transform.rotation[index] ?? value)) as BlenderTransform['rotation'],
    scale: previous.transform.scale.map((value, index) => mix(value, next.transform.scale[index] ?? value)) as BlenderTransform['scale'],
  };
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function VectorFields({ label, value, onChange, step = 0.1 }: {
  label: string;
  value: [number, number, number];
  onChange: (value: [number, number, number]) => void;
  step?: number;
}) {
  return <fieldset className="engine-vector-field"><legend>{label}</legend><div>{value.map((component, index) => <label key={index}><span>{['X', 'Y', 'Z'][index]}</span><input aria-label={`${label} ${['X', 'Y', 'Z'][index]}`} type="number" step={step} value={component} onChange={(event) => {
    const next = Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : 0;
    const updated = [...value] as [number, number, number];
    updated[index] = next;
    onChange(updated);
  }} /></label>)}</div></fieldset>;
}

export function Blender() {
  const activeCad = useDocumentStore((state) => state.document.engineeringBlueprint?.cad3d);
  const [source, setSource] = useState(defaultSource);
  const [material, setMaterial] = useState<CadBlueprint['material']>(initialMaterial);
  const [parameterValues, setParameterValues] = useState<Record<string, number>>({ width: 1, height: 1, depth: 1 });
  const [dimensions, setDimensions] = useState({ width: 1, height: 1, depth: 1 });
  const [builtBlueprint, setBuiltBlueprint] = useState<CadBlueprint | null>(null);
  const [result, setResult] = useState<CadBuildResult | null>(null);
  const [buildStatus, setBuildStatus] = useState<BuildStatus>('empty');
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<BlenderMode>('object');
  const [tool, setTool] = useState<BlenderTool>('move');
  const [propertiesTab, setPropertiesTab] = useState<PropertiesTab>('transform');
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('project');
  const [sourceTab, setSourceTab] = useState<SourceTab>('source');
  const [transform, setTransform] = useState<BlenderTransform>(identityTransform);
  const [visible, setVisible] = useState(true);
  const [meshReady, setMeshReady] = useState(false);
  const [streamActive, setStreamActive] = useState(false);
  const [streamLoaded, setStreamLoaded] = useState(false);
  const [keyframes, setKeyframes] = useState<Keyframe[]>([]);
  const [currentFrame, setCurrentFrame] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const workerRef = useRef<CadWorkerClient | null>(null);
  const meshRef = useRef<Mesh | null>(null);
  const logSequence = useRef(0);
  const safeStreamUrl = useEngineRuntimeUrl('blender');

  const log = useCallback((text: string, kind: LogEntry['kind'] = 'info') => {
    logSequence.current += 1;
    setLogs((current) => [...current.slice(-39), { id: logSequence.current, text, kind }]);
  }, []);

  useEffect(() => {
    if (!activeCad) return;
    setSource((current) => current || activeCad.sourceCode);
    setMaterial((current) => current === initialMaterial ? activeCad.material : current);
    setParameterValues((current) => Object.keys(current).length ? current : Object.fromEntries(activeCad.parameters.map((parameter) => [parameter.name, parameter.default])));
    log('Blueprint CAD actif copié dans l’éditeur Source. Compilation manuelle requise.', 'info');
  }, [activeCad, log]);

  useEffect(() => () => { workerRef.current?.dispose(); }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches('input, textarea, select, [contenteditable="true"]') || event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'g') setTool('move');
      if (key === 'r') setTool('rotate');
      if (key === 's') setTool('scale');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const definitions = useMemo(() => parameterNames(source).map((name) => {
    const existing = activeCad?.parameters.find((parameter) => parameter.name === name);
    return existing ?? { name, label: name, default: 1 };
  }), [activeCad, source]);

  const handleMeshReady = useCallback((mesh: Mesh | null) => {
    meshRef.current = mesh;
    setMeshReady(Boolean(mesh));
  }, []);

  const compile = async (sourceOverride?: string): Promise<boolean> => {
    const code = sourceOverride ?? source;
    if (!code.trim()) {
      setError('Le source JSCAD est vide. Écrivez une fonction main(params) avant de compiler.');
      setBuildStatus('error');
      return false;
    }
    const compileDefinitions = parameterNames(code).map((name) => activeCad?.parameters.find((parameter) => parameter.name === name) ?? { name, label: name, default: 1 });
    setBuildStatus('compiling');
    setError(null);
    setResult(null);
    setBuiltBlueprint(null);
    setKeyframes([]);
    setCurrentFrame(1);
    setPlaying(false);
    setStreamActive(false);
    try {
      const values = Object.fromEntries(compileDefinitions.map((parameter) => [parameter.name, parameterValues[parameter.name] ?? parameter.default]));
      const blueprint = CadBlueprintSchema.parse({
        codeLang: 'jscad',
        sourceCode: code,
        parameters: compileDefinitions,
        material,
      }) satisfies CadBlueprint;
      const client = new CadWorkerClient();
      workerRef.current = client;
      const build = await client.execute({ blueprint, parameterValues: values }, ['stl', 'obj', 'glb'], 5_000);
      setBuiltBlueprint(blueprint);
      setResult(build);
      setTransform(identityTransform());
      setVisible(true);
      setBuildStatus('ready');
      log(`Compilation JSCAD réussie : ${build.triangleCount} triangles. Maillage Three.js prêt.`, 'success');
      return true;
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Erreur inconnue du worker CAD.';
      setError(message);
      setBuildStatus('error');
      log(message, 'error');
      return false;
    } finally {
      workerRef.current?.dispose();
      workerRef.current = null;
    }
  };

  const runProject = async (project: EngineProject): Promise<ProjectExecutionResult> => {
    const javascriptFiles = project.files.filter((file) => file.encoding === 'utf8' && /\.(js|jscad)$/i.test(file.path));
    // Only a source with the JSCAD main(params) contract is sent to the
    // worker. Other JavaScript files remain editable/importable, but are not
    // silently treated as Blender geometry.
    const javascript = javascriptFiles.find((file) => /function\s+main\s*\(/.test(file.content)) ?? javascriptFiles[0];
    const pythonFiles = project.files.filter((file) => file.path.endsWith('.py'));
    if (!javascript) {
      return {
        kind: 'warning',
        message: 'Aucun source JSCAD exécutable ; les scripts Python nécessitent Blender natif.',
        output: `Exécution native : blender --background --python <script.py>\n${pythonFiles.length} script(s) Python importé(s), non exécutés par le worker JSCAD.`,
      };
    }
    setSource(javascript.content);
    const succeeded = await compile(javascript.content);
    const pythonNote = pythonFiles.length ? `${pythonFiles.length} script(s) Python importé(s), non exécutés nativement. \n` : '';
    return {
      kind: succeeded ? 'success' : 'error',
      message: succeeded ? `Source ${javascript.path} exécuté dans le worker JSCAD.` : `Exécution de ${javascript.path} refusée.`,
      output: succeeded
        ? `${pythonNote}Le maillage JSCAD est disponible dans l’onglet Atelier 3D.`
        : `${pythonNote}Aucune géométrie n’a été produite. Vérifiez la console de compilation.`,
    };
  };

  const createParametricSolid = () => {
    setSource(defaultSource);
    setParameterValues({ width: dimensions.width, height: dimensions.height, depth: dimensions.depth });
    setWorkspaceTab('source-docker');
    setSourceTab('source');
    setBuildStatus('empty');
    setResult(null);
    setBuiltBlueprint(null);
    log('Source de solide paramétrique créé. Lancez Compiler pour produire le maillage.', 'info');
  };

  const loadActiveBlueprint = () => {
    if (!activeCad) return;
    setSource(activeCad.sourceCode);
    setMaterial(activeCad.material);
    setParameterValues(Object.fromEntries(activeCad.parameters.map((parameter) => [parameter.name, parameter.default])));
    setWorkspaceTab('source-docker');
    setSourceTab('source');
    log('Blueprint actif rechargé dans Source.', 'info');
  };

  const loadHfBlueprint = (blueprint: EngineeringBlueprint) => {
    const cad = blueprint.cad3d;
    if (!cad) return;
    setSource(cad.sourceCode);
    setMaterial(cad.material);
    setParameterValues(Object.fromEntries(cad.parameters.map((parameter) => [parameter.name, parameter.default])));
    setWorkspaceTab('source-docker');
    setSourceTab('source');
    setBuildStatus('empty');
    setResult(null);
    setBuiltBlueprint(null);
    log(`Blueprint HF « ${blueprint.title} » rechargé dans Source. Compilez-le ici pour un second export Blender, ou utilisez les exports de la modale validée.`, 'success');
  };

  const importMesh = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const imported = await importMeshFile(file);
      const importedBlueprint: CadBlueprint = {
        codeLang: 'jscad',
        sourceCode: `// Modèle importé localement : ${file.name}. Recompiler produira le source JSCAD saisi.`,
        parameters: [],
        material,
      };
      setBuiltBlueprint(importedBlueprint);
      setResult(imported);
      setTransform(identityTransform());
      setVisible(true);
      setMeshReady(true);
      setBuildStatus('ready');
      setKeyframes([]);
      setCurrentFrame(1);
      setWorkspaceTab('atelier');
      log(`${file.name} importé : ${imported.triangleCount} triangles réels. Transformation et export locaux disponibles.`, 'success');
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Import impossible.';
      setError(message);
      log(message, 'error');
    } finally {
      const input = document.getElementById('blender-mesh-import') as HTMLInputElement | null;
      if (input) input.value = '';
    }
  };

  const exportMesh = async (format: 'obj' | 'stl' | 'glb') => {
    const mesh = meshRef.current;
    if (!mesh) {
      setError('Aucun maillage courant à exporter. Compilez un source JSCAD d’abord.');
      return;
    }
    setError(null);
    try {
      mesh.updateMatrixWorld(true);
      if (format === 'obj') {
        const { OBJExporter } = await import('three/examples/jsm/exporters/OBJExporter.js');
        downloadBlob(new Blob([new OBJExporter().parse(mesh)], { type: 'text/plain' }), 'atelier-blender.obj');
      } else if (format === 'stl') {
        const { STLExporter } = await import('three/examples/jsm/exporters/STLExporter.js');
        const data = new STLExporter().parse(mesh, { binary: false });
        downloadBlob(new Blob([data], { type: 'model/stl' }), 'atelier-blender.stl');
      } else {
        const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
        const data = await new GLTFExporter().parseAsync(mesh, { binary: true, onlyVisible: false });
        if (!(data instanceof ArrayBuffer)) throw new Error('GLTFExporter n’a pas produit un GLB binaire.');
        downloadBlob(new Blob([data], { type: 'model/gltf-binary' }), 'atelier-blender.glb');
      }
      log(`Export réel ${format.toUpperCase()} généré depuis le maillage Three.js courant.`, 'success');
    } catch (caught) {
      const message = `Export ${format.toUpperCase()} impossible : ${caught instanceof Error ? caught.message : 'erreur inconnue'}`;
      setError(message);
      log(message, 'error');
    }
  };

  const seekFrame = useCallback((frame: number) => {
    const nextFrame = Math.max(1, Math.min(120, Math.round(frame)));
    setCurrentFrame(nextFrame);
    if (keyframes.length) setTransform(interpolateTransform(nextFrame, keyframes));
  }, [keyframes]);

  useEffect(() => {
    if (!playing || keyframes.length === 0) return;
    const timer = window.setTimeout(() => seekFrame(currentFrame >= 120 ? 1 : currentFrame + 1), 60);
    return () => window.clearTimeout(timer);
  }, [playing, currentFrame, keyframes, seekFrame]);

  const addKeyframe = () => {
    if (!meshReady) return;
    setKeyframes((current) => [...current.filter((keyframe) => keyframe.frame !== currentFrame), { frame: currentFrame, transform }].sort((a, b) => a.frame - b.frame));
    log(`Keyframe créée à la frame ${currentFrame}.`, 'success');
  };

  const statusLabel = buildStatus === 'compiling' ? 'Compilation…' : buildStatus === 'ready' ? 'Maillage prêt' : buildStatus === 'error' ? 'Compilation refusée' : 'Aucune compilation';
  const statusTone = buildStatus === 'ready' ? 'success' : buildStatus === 'error' ? 'error' : buildStatus === 'compiling' ? 'warning' : 'neutral';

  return (
    <PlatformShell active="engines" className="engines-shell blender-shell">
      <main className="engines-page engine-workspace-page">
        <EnginePageHeader engine={engine}>
          <EngineHeaderTools engine={engine} onHfValidated={loadHfBlueprint} />
          <EngineStatus tone={statusTone}>{statusLabel}</EngineStatus>
        </EnginePageHeader>
        <EngineSourceMeta engine={engine} />
        <EngineWorkspaceTabs engine="blender" active={workspaceTab === 'source-docker' ? 'atelier' : workspaceTab} onChange={setWorkspaceTab} />
        {workspaceTab === 'atelier' || workspaceTab === 'source-docker' ? <div className="engine-subtabs engine-atelier-subtabs" role="tablist" aria-label="Vues de l’atelier Blender">
          <button role="tab" aria-selected={workspaceTab === 'atelier'} onClick={() => setWorkspaceTab('atelier')}>Maillage</button>
          <button role="tab" aria-selected={workspaceTab === 'source-docker' && sourceTab === 'source'} onClick={() => { setWorkspaceTab('source-docker'); setSourceTab('source'); }}>Source JSCAD</button>
          <button role="tab" aria-selected={workspaceTab === 'source-docker' && sourceTab === 'docker'} onClick={() => { setWorkspaceTab('source-docker'); setSourceTab('docker'); }}>Blender natif</button>
        </div> : null}
        {error && <div className="engine-error-banner" role="alert"><span>{error}</span><button type="button" onClick={() => setError(null)} aria-label="Fermer l’erreur">×</button></div>}

        {workspaceTab === 'project' ? (
          <ProjectWorkspace engine="blender" exampleUrl="/engines/blender/example.nexus-project.json" repositoryUrl={engine.repository} runtimeNote="Le worker JSCAD exécute uniquement un source .js/.jscad compatible avec main(params). Les scripts Python .py sont importés et exportés, mais nécessitent Blender natif pour être exécutés." executeLabel="Exécuter le projet" onExecute={runProject} onOpenAtelier={() => setWorkspaceTab('atelier')} onOpenGuide={() => setWorkspaceTab('guide')} />
        ) : workspaceTab === 'guide' ? (
          <EngineReferenceGuide engine="blender" onOpenProject={() => setWorkspaceTab('project')} onOpenAtelier={() => setWorkspaceTab('atelier')} />
        ) : workspaceTab === 'source-docker' ? (
          <section className="engine-source-workspace">
            {sourceTab === 'source' ? <div className="engine-source-grid">
              <div className="engine-panel engine-source-editor"><div className="engine-panel-heading"><div><p className="eyebrow">JSCAD / SOURCE RÉEL</p><h2>Éditeur de géométrie</h2></div><span>main(params)</span></div><textarea aria-label="Source JSCAD" value={source} onChange={(event) => { setSource(event.target.value); setBuildStatus('empty'); setResult(null); setBuiltBlueprint(null); setKeyframes([]); setPlaying(false); }} placeholder={'function main(params) {\n  return cuboid({ size: [params.width, params.height, params.depth] });\n}'} spellCheck={false} /><p className="engine-help">Le worker isole le source dans un sous-ensemble JSCAD. Aucun code natif Blender n’est copié dans le bundle.</p></div>
                <aside className="engine-panel engine-parameter-panel"><div className="engine-panel-heading"><div><p className="eyebrow">PARAMÈTRES</p><h2>Valeurs injectées</h2></div></div>{definitions.length ? definitions.map((parameter) => <label className="engine-field" key={parameter.name}><span>{parameter.label} <code>{parameter.name}</code></span><input type="number" step="any" value={parameterValues[parameter.name] ?? parameter.default} onChange={(event) => setParameterValues((current) => ({ ...current, [parameter.name]: Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : parameter.default }))} /></label>) : <p className="engine-muted">Aucun paramètre détecté. Le source peut utiliser des constantes JSCAD.</p>}<div className="engine-parametric-create"><h3>Solide paramétrique</h3><div>{(['width', 'height', 'depth'] as const).map((key) => <label key={key}>{key}<input type="number" min="0.001" step="any" value={dimensions[key]} onChange={(event) => setDimensions((current) => ({ ...current, [key]: event.target.valueAsNumber || 0.001 }))} /></label>)}</div><button type="button" className="engine-button engine-button-secondary" onClick={createParametricSolid}><Save size={14} />Créer le source</button></div><button type="button" className="engine-button engine-button-primary" onClick={() => void compile()} disabled={buildStatus === 'compiling'}><Play size={14} />{buildStatus === 'compiling' ? 'Compilation…' : 'Compiler le source'}</button>{activeCad && <button type="button" className="engine-button engine-button-ghost" onClick={loadActiveBlueprint}><Upload size={14} />Recharger le blueprint actif</button>}</aside>
            </div> : <div className="engine-docker-grid"><div className="engine-panel"><div className="engine-panel-heading"><div><p className="eyebrow">DOCKER / EXTERNE</p><h2>Blender LinuxServer</h2></div><EngineStatus tone="warning">Non lancé</EngineStatus></div><p className="engine-muted">Image externe : <code>lscr.io/linuxserver/blender:latest</code>. Le stream n’est pas lancé par cette page.</p><CommandBlock command={BLENDER_DOCKER_COMMAND} label="Pull + run minimal (HTTPS :3001)" /><p className="engine-help">Documentation : https://docs.linuxserver.io/images/docker-blender/. Le conteneur fournit un desktop streamé, pas une compilation WebAssembly.</p></div><div className="engine-panel"><div className="engine-panel-heading"><div><p className="eyebrow">SOURCE / NATIF</p><h2>Compilation Blender</h2></div><EngineStatus tone="neutral">Non compilé</EngineStatus></div><CommandBlock command={BLENDER_CLONE_COMMAND} label="Clone shallow officiel" /><CommandBlock command={BLENDER_SOURCE_BUILD_COMMAND} label="Commandes CMake (non exécutées ici)" /></div></div>}
            <div className="engine-stream-config"><div><p className="eyebrow">STREAM LIVE / NEXT_PUBLIC_BLENDER_URL</p><h2>{safeStreamUrl ? 'Stream externe configuré' : 'Stream non configuré'}</h2><p className="engine-muted">{safeStreamUrl ? 'Le bouton bascule le viewport vers l’iframe du stream. Le chargement ne prouve pas une connexion Blender.' : 'Renseignez une URL HTTP(S) publique pour activer la bascule. Aucune URL localhost n’est utilisée côté navigateur.'}</p></div>{safeStreamUrl ? <div className="engine-button-row"><button type="button" className="engine-button engine-button-primary" onClick={() => { setStreamActive((current) => !current); setStreamLoaded(false); }}>{streamActive ? 'Retour à l’atelier Web' : 'Ouvrir le stream live'}</button><a className="engine-button engine-button-ghost" href={safeStreamUrl} target="_blank" rel="noreferrer">Nouvel onglet</a></div> : <button type="button" className="engine-button engine-button-primary" disabled>Stream indisponible</button>}</div>
          </section>
        ) : <div className="blender-workspace-grid">
          <aside className="engine-panel blender-outliner"><div className="engine-panel-heading"><div><p className="eyebrow">OUTLINER</p><h2>Hiérarchie</h2></div><Settings2 size={16} /></div><ul className="engine-tree"><li><span className="tree-folder">▾</span><strong>Scene Collection</strong><ul><li className={meshReady ? 'tree-selected' : ''}><span>◇</span><button type="button" onClick={() => setPropertiesTab('transform')} disabled={!meshReady}>JSCAD geometry</button><button type="button" className="tree-visibility" onClick={() => setVisible((current) => !current)} disabled={!meshReady}>{visible ? 'Masquer' : 'Afficher'}</button></li></ul></li></ul>{!meshReady && <p className="engine-muted">La collection restera vide jusqu’à une compilation réussie.</p>}<div className="engine-outliner-meta"><span>Objet</span><strong>{meshReady ? '1 maillage réel' : '0 maillage'}</strong><span>Triangles</span><strong>{result?.triangleCount ?? 0}</strong></div></aside>

          <section className="blender-center-column">
            <div className="blender-mode-bar"><div role="group" aria-label="Modes Blender">{(['object', 'edit', 'sculpt'] as const).map((item) => <button type="button" key={item} className={mode === item ? 'active' : ''} onClick={() => setMode(item)}>{item === 'object' ? 'Object' : item === 'edit' ? 'Edit' : 'Sculpt'}</button>)}</div><div role="group" aria-label="Gizmos Blender">{([{ id: 'move', key: 'G', label: 'Move' }, { id: 'rotate', key: 'R', label: 'Rotate' }, { id: 'scale', key: 'S', label: 'Scale' }] as const).map((item) => <button type="button" key={item.id} className={tool === item.id ? 'active' : ''} onClick={() => setTool(item.id)}><kbd>{item.key}</kbd>{item.label}</button>)}</div></div>
            <div className="blender-viewport-wrap">{streamActive && safeStreamUrl ? <div className="blender-stream-frame"><iframe src={safeStreamUrl} title="Stream live Blender Docker" sandbox="allow-scripts allow-same-origin" allow="autoplay; fullscreen" onLoad={() => { setStreamLoaded(true); log('Iframe du stream Blender chargée ; état de connexion non inspectable.', 'info'); }} /><div className="blender-stream-status">{streamLoaded ? 'Iframe chargée · connexion non vérifiée' : 'Chargement du stream externe…'}</div></div> : <BlenderViewport result={result} blueprint={builtBlueprint} mode={mode} tool={tool} transform={transform} visible={visible} material={material} onTransformChange={setTransform} onMeshReady={handleMeshReady} onMessage={(message) => log(message, 'error')} />}</div>
            <div className="blender-export-bar"><span>MAILLAGE LOCAL · IMPORT / EXPORT</span><div><label className="blender-import-button"><Upload size={13} />Importer GLB/GLTF/OBJ/STL<input id="blender-mesh-import" className="sr-only" type="file" accept=".glb,.gltf,.obj,.stl" onChange={(event) => void importMesh(event.target.files?.[0])} /></label><button type="button" onClick={() => { setWorkspaceTab('source-docker'); setSourceTab('source'); }}><Play size={13} />Nouveau JSCAD</button>{(['obj', 'stl', 'glb'] as const).map((format) => <button type="button" key={format} disabled={!meshReady} onClick={() => void exportMesh(format)}><Download size={13} />.{format.toUpperCase()}</button>)}</div></div>
            <section className="engine-timeline"><div className="engine-timeline-heading"><div><p className="eyebrow">TIMELINE</p><strong>Frame {currentFrame} / 120</strong></div><div><button type="button" onClick={() => setPlaying((current) => !current)} disabled={!keyframes.length}><Play size={13} />{playing ? 'Pause' : 'Lecture'}</button><button type="button" onClick={addKeyframe} disabled={!meshReady}>+ Keyframe</button></div></div><input aria-label="Frame courant" type="range" min="1" max="120" value={currentFrame} onChange={(event) => seekFrame(event.target.valueAsNumber)} /><div className="engine-timeline-track">{keyframes.length ? keyframes.map((keyframe) => <button type="button" key={keyframe.frame} style={{ left: `${((keyframe.frame - 1) / 119) * 100}%` }} onClick={() => seekFrame(keyframe.frame)} title={`Keyframe frame ${keyframe.frame}`}>◆</button>) : <span>Aucune keyframe · créez-en une pour animer la transformation réelle</span>}</div></section>
          </section>

          <aside className="engine-panel blender-properties"><div className="engine-panel-heading"><div><p className="eyebrow">PROPERTIES</p><h2>Objet sélectionné</h2></div><span>{meshReady ? 'JSCAD geometry' : '—'}</span></div><div className="engine-properties-tabs" role="tablist">{(['transform', 'modifiers', 'materials', 'physics'] as const).map((tab) => <button role="tab" aria-selected={propertiesTab === tab} key={tab} onClick={() => setPropertiesTab(tab)}>{tab === 'transform' ? 'Transform' : tab === 'modifiers' ? 'Modifiers' : tab === 'materials' ? 'Materials' : 'Physics'}</button>)}</div>
            {propertiesTab === 'transform' && <div className="engine-properties-content"><VectorFields label="Position" value={transform.position} onChange={(position) => setTransform((current) => ({ ...current, position }))} /><VectorFields label="Rotation (rad)" value={transform.rotation} onChange={(rotation) => setTransform((current) => ({ ...current, rotation }))} step={0.01} /><VectorFields label="Scale" value={transform.scale} onChange={(scale) => setTransform((current) => ({ ...current, scale }))} /></div>}
            {propertiesTab === 'modifiers' && <div className="engine-properties-content"><p className="engine-muted">Aucun modificateur natif Blender n’est simulé. La géométrie provient du source JSCAD compilé.</p><button type="button" className="engine-button engine-button-secondary" onClick={() => { setWorkspaceTab('source-docker'); setSourceTab('source'); }}>Ouvrir le source JSCAD</button></div>}
            {propertiesTab === 'materials' && <div className="engine-properties-content engine-material-fields"><label className="engine-field"><span>Albedo</span><input type="color" value={material.albedo} onChange={(event) => setMaterial((current) => ({ ...current, albedo: event.target.value }))} /></label><label className="engine-field"><span>Metalness · {material.metalness.toFixed(2)}</span><input type="range" min="0" max="1" step="0.01" value={material.metalness} onChange={(event) => setMaterial((current) => ({ ...current, metalness: event.target.valueAsNumber }))} /></label><label className="engine-field"><span>Roughness · {material.roughness.toFixed(2)}</span><input type="range" min="0" max="1" step="0.01" value={material.roughness} onChange={(event) => setMaterial((current) => ({ ...current, roughness: event.target.valueAsNumber }))} /></label><label className="engine-field"><span>Density</span><input type="number" value={material.density} onChange={(event) => setMaterial((current) => ({ ...current, density: event.target.valueAsNumber || 0 }))} /></label><p className="engine-help">Le matériau est appliqué au mesh courant et au prochain export GLB.</p></div>}
            {propertiesTab === 'physics' && <div className="engine-properties-content"><p className="engine-muted">Physique native Blender non disponible dans le worker Web. Aucun rigid body ou solveur n’est simulé.</p></div>}
          </aside>
        </div>}
        {workspaceTab === 'atelier' || workspaceTab === 'source-docker' ? <section className="engine-console"><div className="engine-console-heading"><span>CONSOLE ATELIER</span><span>{logs.length} événements locaux</span></div><div role="log" aria-live="polite">{logs.length ? logs.map((entry) => <p key={entry.id} className={`log-${entry.kind}`}>{entry.text}</p>) : <p className="engine-muted">Aucune opération. Les messages de compilation et d’export apparaîtront ici.</p>}</div></section> : null}
        <footer className="engine-workspace-footer"><Link to="/engines">← Catalogue des moteurs</Link><span>Blender GPLv3 · JSCAD/Three.js local · Docker externe non lancé</span></footer>
      </main>
    </PlatformShell>
  );
}
