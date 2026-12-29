import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addEdge,
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { z } from 'zod';
import {
  WorkflowGraphSchema,
  type AgentNodeKind,
  type JsonValue,
} from '@nexus-cad/unified-kernel';
import {
  Box,
  CheckCircle2,
  Code2,
  Download,
  GitBranch,
  Play,
  Plus,
  Save,
  Trash2,
  Upload,
  Workflow as WorkflowIcon,
  X,
} from '@nexus-cad/icons';
import { Button } from '@nexus-cad/ui/button';
import { useReducedMotion } from '@nexus-cad/motion';
import { Motion, MotionProvider } from '@nexus-cad/motion/client';
import { PlatformShell } from '../../components/PlatformShell';
import {
  createWorkflowNode,
  executeWorkflow,
  fromWorkflowGraph,
  NODE_LABELS,
  topologicalSort,
  toWorkflowGraph,
  wouldCreateCycle,
  type WorkflowExecution,
  type WorkflowFlowEdge,
  type WorkflowFlowNode,
  type WorkflowNodeData,
  type WorkflowNodeResult,
} from './workflow-model';
import './workflow.css';

const STORAGE_KEY = 'nexus-cad.workflow.v1';
const NAME_KEY = 'nexus-cad.workflow-name.v1';
const EDITABLE_KINDS: AgentNodeKind[] = ['trigger', 'code', 'solver', 'viewport', 'condition', 'respond'];

function WorkflowNodeView({ data, selected }: NodeProps) {
  const nodeData = data as WorkflowNodeData;
  const result = nodeData.result as WorkflowNodeResult | undefined;
  return (
    <div className={`workflow-node workflow-node-${nodeData.kind} ${selected ? 'selected' : ''}`} data-node-kind={nodeData.kind}>
      {nodeData.kind !== 'trigger' && <Handle type="target" position={Position.Left} />}
      <div className="workflow-node-top"><span className="workflow-node-kind">{nodeData.kind}</span>{result && <span className={`node-result node-result-${result.status}`}>{result.status}</span>}</div>
      <strong>{nodeData.label}</strong>
      <small>{nodeData.kind === 'solver' ? 'Calcul déterministe' : nodeData.kind === 'agent' ? 'HITL requis' : 'Nœud du graphe'}</small>
      {nodeData.kind !== 'respond' && <Handle type="source" position={Position.Right} />}
    </div>
  );
}

const nodeTypes = { workflow: WorkflowNodeView };

function FitViewOnChange({ count, layoutRequest }: { count: number; layoutRequest: number }) {
  const { fitView } = useReactFlow();
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    if (count > 0) void fitView({ padding: 0.18, duration: reducedMotion ? 0 : 240 });
  }, [count, layoutRequest, fitView, reducedMotion]);
  return null;
}

const StoredNameSchema = z.string().trim().min(1).max(128);

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return <label className="workflow-field"><span>{label}</span><input type="number" step="any" value={Number.isFinite(value) ? value : 0} onChange={(event) => onChange(event.target.value === '' ? 0 : event.target.valueAsNumber)} /></label>;
}

function TextField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="workflow-field"><span>{label}</span><input type="text" value={value} onChange={(event) => onChange(event.target.value)} /></label>;
}

function SelectField<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly T[]; onChange: (value: T) => void }) {
  return <label className="workflow-field"><span>{label}</span><select value={value} onChange={(event) => onChange(event.target.value as T)}>{options.map((option) => <option key={option} value={option}>{option}</option>)}</select></label>;
}

function numberConfig(config: JsonValue | undefined): number {
  return typeof config === 'number' && Number.isFinite(config) ? config : 0;
}

function stringConfig(config: JsonValue | undefined, fallback = ''): string {
  return typeof config === 'string' ? config : fallback;
}

function ExecutionPanel({ execution, nodes }: { execution: WorkflowExecution | null; nodes: WorkflowFlowNode[] }) {
  if (!execution) return <div className="workflow-empty-panel"><WorkflowIcon size={28} aria-hidden="true" /><h2>Aucune execution</h2><p>Lancez le graphe pour obtenir de vrais résultats et des durées mesurées.</p></div>;
  return <div className="execution-panel"><div className="execution-meta"><span>{execution.startedAt}</span><strong>{execution.durationMs.toFixed(2)} ms</strong></div>{Object.entries(execution.results).map(([id, result]) => {
    const node = nodes.find((item) => item.id === id);
    return <article className={`execution-result execution-${result.status}`} key={id}><div><strong>{node?.data.label ?? id}</strong><span>{result.status} · {result.durationMs.toFixed(2)} ms</span></div>{result.error && <p role="alert">{result.error}</p>}{result.output !== undefined && <pre>{JSON.stringify(result.output, null, 2)}</pre>}</article>;
  })}</div>;
}

function WorkflowEditor() {
  const reducedMotion = useReducedMotion();
  const [nodes, setNodes, onNodesChange] = useNodesState<WorkflowFlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<WorkflowFlowEdge>([]);
  const [name, setName] = useState('Workflow sans titre');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<'editor' | 'runs' | 'checks'>('editor');
  const [execution, setExecution] = useState<WorkflowExecution | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [layoutRequest, setLayoutRequest] = useState(0);
  const [saveState, setSaveState] = useState<'saved' | 'error'>('saved');
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const graph = WorkflowGraphSchema.parse(JSON.parse(raw) as unknown);
        const restored = fromWorkflowGraph(graph);
        setNodes(restored.nodes);
        setEdges(restored.edges);
      }
      const storedName = window.localStorage.getItem(NAME_KEY);
      if (storedName) setName(StoredNameSchema.parse(storedName));
    } catch (caught) {
      setError(`Workflow local invalide : ${caught instanceof Error ? caught.message : 'lecture impossible'}`);
    } finally {
      setHydrated(true);
    }
  }, [setEdges, setNodes]);

  const persist = useCallback(() => {
    try {
      const graph = toWorkflowGraph(nodes, edges);
      const parsedName = StoredNameSchema.parse(name);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(graph));
      window.localStorage.setItem(NAME_KEY, parsedName);
      setSaveState('saved');
      setError(null);
      return graph;
    } catch (caught) {
      setSaveState('error');
      setError(`Sauvegarde refusée : ${caught instanceof Error ? caught.message : 'erreur inconnue'}`);
      return null;
    }
  }, [edges, name, nodes]);

  useEffect(() => {
    if (!hydrated) return;
    const timeout = window.setTimeout(persist, 350);
    return () => window.clearTimeout(timeout);
  }, [hydrated, persist]);

  const selectedNode = nodes.find((node) => node.id === selectedId) ?? null;
  const graphCheck = useMemo(() => {
    try {
      const graph = toWorkflowGraph(nodes, edges);
      topologicalSort(nodes, edges);
      return { valid: true, message: `${graph.nodes.length} nœuds · ${graph.edges.length} liens · ordre topologique valide` };
    } catch (caught) {
      return { valid: false, message: caught instanceof Error ? caught.message : 'Graphe invalide' };
    }
  }, [edges, nodes]);

  const addNode = (kind: AgentNodeKind) => {
    const node = createWorkflowNode(kind, nodes.length);
    setNodes((current) => [...current, node]);
    setSelectedId(node.id);
    setError(null);
  };

  const updateSelected = (patch: Partial<WorkflowNodeData>) => {
    if (!selectedId) return;
    setNodes((current) => current.map((node) => node.id === selectedId ? { ...node, data: { ...node.data, ...patch } } : node));
  };

  const updateConfig = (key: string, value: JsonValue) => {
    if (!selectedNode) return;
    updateSelected({ config: { ...selectedNode.data.config, [key]: value } });
  };

  const deleteSelected = () => {
    if (!selectedId) return;
    setNodes((current) => current.filter((node) => node.id !== selectedId));
    setEdges((current) => current.filter((edge) => edge.source !== selectedId && edge.target !== selectedId));
    setSelectedId(null);
  };

  const onConnect = useCallback((connection: Connection) => {
    if (!connection.source || !connection.target) return;
    if (edges.some((edge) => edge.source === connection.source && edge.target === connection.target)) {
      setError('Cette connexion existe déjà.');
      return;
    }
    if (wouldCreateCycle(edges, connection.source, connection.target)) {
      setError('Connexion refusée : le graphe doit rester acyclique.');
      return;
    }
    setEdges((current) => addEdge({ ...connection, type: 'smoothstep' }, current));
    setError(null);
  }, [edges, setEdges]);

  const autoLayout = () => {
    try {
      const order = topologicalSort(nodes, edges);
    const depth = new Map<string, number>();
    const rowCounts = new Map<number, number>();
    const positions = new Map<string, { x: number; y: number }>();
    for (const id of order) {
      const incoming = edges.filter((edge) => edge.target === id);
      const nextDepth = incoming.length ? Math.max(...incoming.map((edge) => (depth.get(edge.source) ?? 0) + 1)) : 0;
      depth.set(id, nextDepth);
      const row = rowCounts.get(nextDepth) ?? 0;
      rowCounts.set(nextDepth, row + 1);
      positions.set(id, { x: 80 + nextDepth * 280, y: 80 + row * 160 });
    }
    setNodes((current) => current.map((node) => ({
      ...node,
      position: positions.get(node.id) ?? node.position,
    })));
    setLayoutRequest((value) => value + 1);
    setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Disposition impossible');
    }
  };

  const run = async () => {
    setRunning(true);
    setError(null);
    try {
      const graph = toWorkflowGraph(nodes, edges);
      const result = await executeWorkflow(graph);
      setExecution(result);
      setNodes((current) => current.map((node) => ({ ...node, data: { ...node.data, result: result.results[node.id] } })));
      setTab('runs');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Exécution impossible');
      setTab('runs');
    } finally {
      setRunning(false);
    }
  };

  const exportGraph = () => {
    const graph = persist();
    if (!graph) return;
    const blob = new Blob([JSON.stringify(graph, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${name.replace(/[^a-zA-Z0-9_.-]/g, '_') || 'workflow'}.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const importGraph = async (file: File | undefined) => {
    if (!file) return;
    try {
      const graph = WorkflowGraphSchema.parse(JSON.parse(await file.text()) as unknown);
      const restored = fromWorkflowGraph(graph);
      setNodes(restored.nodes);
      setEdges(restored.edges);
      setSelectedId(null);
      setExecution(null);
      setError(null);
    } catch (caught) {
      setError(`Import refusé : ${caught instanceof Error ? caught.message : 'JSON invalide'}`);
    } finally {
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const config = selectedNode?.data.config;
  return (
    <MotionProvider>
    <PlatformShell active="workflow" className="workflow-shell">
      <Motion.div className="workflow-page" initial={reducedMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
        <header className="workflow-header">
          <div className="workflow-title"><p className="eyebrow">DETERMINISTIC WORKFLOW / DAG</p><input aria-label="Nom du workflow" value={name} onChange={(event) => setName(event.target.value)} /><span className={saveState === 'saved' ? 'save-state' : 'save-state save-error'}>{saveState === 'saved' ? 'Sauvegarde locale' : 'Sauvegarde refusée'}</span></div>
          <div className="workflow-actions"><input ref={fileInput} className="sr-only" type="file" accept=".json,application/json" onChange={(event) => void importGraph(event.target.files?.[0])} /><Button variant="ghost" onClick={() => fileInput.current?.click()}><Upload size={15} />Importer</Button><Button variant="ghost" onClick={exportGraph}><Download size={15} />Exporter</Button><Button variant="rim" onClick={persist}><Save size={15} />Sauver</Button><Button variant="primary" onClick={() => void run()} disabled={running || nodes.length === 0}><Play size={15} />{running ? 'Exécution…' : 'Exécuter'}</Button></div>
        </header>
        <div className="workflow-tabs" role="tablist" aria-label="Vues du workflow"><button role="tab" aria-selected={tab === 'editor'} onClick={() => setTab('editor')}>Editor</button><button role="tab" aria-selected={tab === 'runs'} onClick={() => setTab('runs')}>Executions {execution ? `· ${Object.keys(execution.results).length}` : ''}</button><button role="tab" aria-selected={tab === 'checks'} onClick={() => setTab('checks')}>Checks</button></div>
        {error && <div className="workflow-error" role="alert"><span>{error}</span><button type="button" onClick={() => setError(null)} aria-label="Fermer l’erreur"><X size={15} /></button></div>}
        {tab === 'editor' && <div className="workflow-workspace">
          <aside className="workflow-library"><div className="workflow-panel-heading"><p className="eyebrow">NODE LIBRARY</p><h2>Ajouter une étape</h2></div><div className="node-library-list">{EDITABLE_KINDS.map((kind) => <button type="button" key={kind} onClick={() => addNode(kind)}><span>{kind === 'trigger' ? <Play size={16} /> : kind === 'code' ? <Code2 size={16} /> : kind === 'solver' ? <Box size={16} /> : <GitBranch size={16} />}</span><span><strong>{NODE_LABELS[kind]}</strong><small>{kind}</small></span><Plus size={15} /></button>)}<button type="button" disabled title="Agent non configuré"><span><WorkflowIcon size={16} /></span><span><strong>Agent · non configuré</strong><small>bientôt</small></span></button></div><div className="workflow-library-actions"><Button variant="ghost" onClick={autoLayout}><GitBranch size={15} />Disposition</Button><Button variant="danger" onClick={deleteSelected} disabled={!selectedNode}><Trash2 size={15} />Supprimer</Button></div><div className="workflow-mini-help"><span>GLISSER</span> pour déplacer · <span>LIER</span> les poignées pour connecter.</div></aside>
          <section className="workflow-canvas" aria-label="Éditeur DAG"><ReactFlowProvider><ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect} onNodeClick={(_event, node) => setSelectedId(node.id)} onPaneClick={() => setSelectedId(null)} onNodesDelete={(_nodes) => setEdges((current) => current.filter((edge) => !(_nodes.some((node) => node.id === edge.source || node.id === edge.target))))} fitView minZoom={0.2} maxZoom={2} deleteKeyCode={['Backspace', 'Delete']} defaultEdgeOptions={{ type: 'smoothstep' }}><Background variant={BackgroundVariant.Dots} gap={24} size={1} color="var(--border)" /><Controls showInteractive={false} /><MiniMap nodeColor="var(--accent)" maskColor="var(--surface-deep)" /><FitViewOnChange count={nodes.length} layoutRequest={layoutRequest} /></ReactFlow>{nodes.length === 0 && <div className="workflow-canvas-empty"><GitBranch size={30} aria-hidden="true" /><h2>Commencez par un déclencheur.</h2><p>Ajoutez une étape dans la bibliothèque, reliez les poignées, puis exécutez le graphe.</p><Button variant="rim" onClick={() => addNode('trigger')}><Plus size={15} />Ajouter un déclencheur</Button></div>}</ReactFlowProvider></section>
          <aside className="workflow-inspector"><div className="workflow-panel-heading"><p className="eyebrow">INSPECTOR</p><h2>{selectedNode ? selectedNode.data.label : 'Aucune sélection'}</h2></div>{selectedNode && config ? <div className="inspector-content"><TextField label="Nom du nœud" value={selectedNode.data.label} onChange={(value) => updateSelected({ label: value })} />{selectedNode.data.kind === 'trigger' && <p className="inspector-note">Déclencheur manuel local. Aucun webhook n’est simulé.</p>}{selectedNode.data.kind === 'code' && <><SelectField label="Opération" value={stringConfig(config.operation, 'uppercase') as 'uppercase' | 'reverse' | 'json_keys' | 'constant'} options={['uppercase', 'reverse', 'json_keys', 'constant']} onChange={(value) => updateConfig('operation', value)} /><TextField label="Texte constant" value={stringConfig(config.text)} onChange={(value) => updateConfig('text', value)} /></>}{selectedNode.data.kind === 'solver' && <><SelectField label="Opération" value={stringConfig(config.operation, 'rectangle_area') as 'rectangle_area' | 'rectangle_volume' | 'distance'} options={['rectangle_area', 'rectangle_volume', 'distance']} onChange={(value) => updateConfig('operation', value)} />{config.operation === 'rectangle_area' && <><NumberField label="Largeur (mm)" value={numberConfig(config.width)} onChange={(value) => updateConfig('width', value)} /><NumberField label="Hauteur (mm)" value={numberConfig(config.height)} onChange={(value) => updateConfig('height', value)} /></>}{config.operation === 'rectangle_volume' && <><NumberField label="Largeur (mm)" value={numberConfig(config.width)} onChange={(value) => updateConfig('width', value)} /><NumberField label="Hauteur (mm)" value={numberConfig(config.height)} onChange={(value) => updateConfig('height', value)} /><NumberField label="Profondeur (mm)" value={numberConfig(config.depth)} onChange={(value) => updateConfig('depth', value)} /></>}{config.operation === 'distance' && <><NumberField label="X1" value={numberConfig(config.x1)} onChange={(value) => updateConfig('x1', value)} /><NumberField label="Y1" value={numberConfig(config.y1)} onChange={(value) => updateConfig('y1', value)} /><NumberField label="X2" value={numberConfig(config.x2)} onChange={(value) => updateConfig('x2', value)} /><NumberField label="Y2" value={numberConfig(config.y2)} onChange={(value) => updateConfig('y2', value)} /></>}</>}{selectedNode.data.kind === 'viewport' && <><NumberField label="Largeur viewport" value={numberConfig(config.width)} onChange={(value) => updateConfig('width', value)} /><NumberField label="Hauteur viewport" value={numberConfig(config.height)} onChange={(value) => updateConfig('height', value)} /><NumberField label="Padding" value={numberConfig(config.padding)} onChange={(value) => updateConfig('padding', value)} /></>}{selectedNode.data.kind === 'condition' && <><SelectField label="Comparaison" value={stringConfig(config.operator, '>') as '>' | '>=' | '<' | '<=' | '==='} options={['>', '>=', '<', '<=', '===']} onChange={(value) => updateConfig('operator', value)} /><NumberField label="Valeur gauche" value={numberConfig(config.left)} onChange={(value) => updateConfig('left', value)} /><NumberField label="Valeur droite" value={numberConfig(config.right)} onChange={(value) => updateConfig('right', value)} /></>}{selectedNode.data.kind === 'respond' && <SelectField label="Format" value={stringConfig(config.format, 'json') as 'json' | 'text'} options={['json', 'text']} onChange={(value) => updateConfig('format', value)} />}<div className="inspector-id"><span>ID</span><code>{selectedNode.id}</code></div></div> : <div className="inspector-empty"><GitBranch size={24} aria-hidden="true" /><p>Sélectionnez un nœud pour éditer ses paramètres réels.</p></div>}</aside>
        </div>}
        {tab === 'runs' && <section className="workflow-tab-panel"><div className="workflow-panel-heading"><div><p className="eyebrow">EXECUTION LOG</p><h2>Résultats calculés</h2></div><Button variant="rim" onClick={() => void run()} disabled={running || nodes.length === 0}><Play size={15} />Relancer</Button></div><ExecutionPanel execution={execution} nodes={nodes} /></section>}
        {tab === 'checks' && <section className="workflow-tab-panel"><div className="workflow-panel-heading"><div><p className="eyebrow">STATIC VALIDATION</p><h2>Vérifications du graphe</h2></div><span className={graphCheck.valid ? 'status-badge status-success' : 'status-badge status-error'}>{graphCheck.valid ? 'Valide' : 'Refusé'}</span></div><div className={`check-card ${graphCheck.valid ? 'check-valid' : 'check-invalid'}`}>{graphCheck.valid ? <CheckCircle2 size={22} /> : <X size={22} />}<div><strong>{graphCheck.valid ? 'Structure valide' : 'Structure invalide'}</strong><p>{graphCheck.message}</p></div></div><div className="check-list"><span>Schémas Zod v4 <strong>Appliqués</strong></span><span>Cycles <strong>Refusés à la connexion</strong></span><span>Agents <strong>Non configurés · aucune simulation</strong></span></div></section>}
      </Motion.div>
    </PlatformShell>
    </MotionProvider>
  );
}

export function Workflow() {
  return <WorkflowEditor />;
}
