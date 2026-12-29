import { useCallback, useState } from 'react';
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
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Plus, Trash2 } from '@nexus-cad/icons';

interface BlueprintNodeData extends Record<string, unknown> {
  label: string;
  kind: 'event' | 'function' | 'material' | 'output';
  value: string;
}
type BlueprintFlowNode = Node<BlueprintNodeData>;
type BlueprintFlowEdge = Edge;

const initialNodes: BlueprintFlowNode[] = [
  { id: 'event-begin', type: 'blueprint', position: { x: 30, y: 120 }, data: { label: 'Event BeginPlay', kind: 'event', value: 'manual' } },
  { id: 'get-mesh', type: 'blueprint', position: { x: 330, y: 40 }, data: { label: 'Get Mesh', kind: 'function', value: 'SceneMesh' } },
  { id: 'pbr-material', type: 'blueprint', position: { x: 330, y: 240 }, data: { label: 'PBR Material', kind: 'material', value: 'Metal / Roughness' } },
  { id: 'output', type: 'blueprint', position: { x: 650, y: 140 }, data: { label: 'Output', kind: 'output', value: 'Viewport' } },
];
const initialEdges: BlueprintFlowEdge[] = [
  { id: 'event-mesh', source: 'event-begin', target: 'get-mesh', type: 'smoothstep' },
  { id: 'mesh-output', source: 'get-mesh', target: 'output', type: 'smoothstep' },
  { id: 'material-output', source: 'pbr-material', target: 'output', type: 'smoothstep' },
];

function BlueprintNodeView({ data, selected }: NodeProps) {
  const nodeData = data as BlueprintNodeData;
  return <div className={`blueprint-node blueprint-node-${nodeData.kind} ${selected ? 'selected' : ''}`}><div className="blueprint-node-kind">{nodeData.kind}</div><strong>{nodeData.label}</strong><small>{nodeData.value}</small>{nodeData.kind !== 'event' && <Handle type="target" position={Position.Left} />}{nodeData.kind !== 'output' && <Handle type="source" position={Position.Right} />}</div>;
}
const nodeTypes = { blueprint: BlueprintNodeView };

export function BlueprintGraph() {
  const [nodes, setNodes, onNodesChange] = useNodesState<BlueprintFlowNode>(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<BlueprintFlowEdge>(initialEdges);
  const [selectedId, setSelectedId] = useState<string | null>('event-begin');
  const selectedNode = nodes.find((node) => node.id === selectedId) ?? null;

  const onConnect = useCallback((connection: Connection) => {
    setEdges((current) => current.some((edge) => edge.source === connection.source && edge.target === connection.target) ? current : addEdge({ ...connection, type: 'smoothstep' }, current));
  }, [setEdges]);

  const addNode = (kind: BlueprintNodeData['kind']) => {
    const id = crypto.randomUUID();
    const labels = { event: 'Event', function: 'Function', material: 'Material', output: 'Output' };
    setNodes((current) => [...current, { id, type: 'blueprint', position: { x: 80 + (current.length % 3) * 260, y: 80 + Math.floor(current.length / 3) * 150 }, data: { label: labels[kind], kind, value: 'Nouvelle propriété' } }]);
    setSelectedId(id);
  };

  const updateSelected = (patch: Partial<BlueprintNodeData>) => {
    if (!selectedNode) return;
    setNodes((current) => current.map((node) => node.id === selectedNode.id ? { ...node, data: { ...node.data, ...patch } } : node));
  };

  const deleteSelected = () => {
    if (!selectedNode) return;
    setNodes((current) => current.filter((node) => node.id !== selectedNode.id));
    setEdges((current) => current.filter((edge) => edge.source !== selectedNode.id && edge.target !== selectedNode.id));
    setSelectedId(null);
  };

  return <div className="blueprint-graph-layout"><section className="blueprint-graph-canvas" aria-label="Node Blueprint Graph"><ReactFlowProvider><ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect} onNodeClick={(_event, node) => setSelectedId(node.id)} onPaneClick={() => setSelectedId(null)} onNodesDelete={(deleted) => setEdges((current) => current.filter((edge) => !deleted.some((node) => node.id === edge.source || node.id === edge.target)))} fitView minZoom={0.2} maxZoom={2} deleteKeyCode={['Backspace', 'Delete']}><Background variant={BackgroundVariant.Dots} gap={22} size={1} color="var(--border)" /><Controls showInteractive={false} /><MiniMap nodeColor="var(--accent)" maskColor="var(--surface-deep)" /></ReactFlow></ReactFlowProvider><div className="blueprint-graph-note">Graphe local · non compilé par Unreal</div></section><aside className="blueprint-graph-inspector"><p className="eyebrow">GRAPH PROPERTIES</p><h3>{selectedNode?.data.label ?? 'Aucune sélection'}</h3>{selectedNode ? <><label>Nom<input value={selectedNode.data.label} onChange={(event) => updateSelected({ label: event.target.value })} /></label><label>Valeur<input value={selectedNode.data.value} onChange={(event) => updateSelected({ value: event.target.value })} /></label><span className="engine-muted">{nodes.length} nœuds · {edges.length} connexions</span><button type="button" className="engine-button engine-button-danger" onClick={deleteSelected}><Trash2 size={13} />Supprimer</button></> : <p className="engine-muted">Cliquez sur un nœud pour modifier ses propriétés.</p>}<div className="blueprint-add-nodes"><span>Ajouter</span>{(['event', 'function', 'material', 'output'] as const).map((kind) => <button type="button" key={kind} onClick={() => addNode(kind)}><Plus size={12} />{kind}</button>)}</div></aside></div>;
}
