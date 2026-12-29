import { z } from 'zod';
import {
  AgentEdgeSchema,
  AgentNodeSchema,
  WorkflowGraphSchema,
  type AgentNodeKind,
  type JsonObject,
  type JsonValue,
  type WorkflowGraph,
} from '@nexus-cad/unified-kernel';
import type { Edge, Node } from '@xyflow/react';

export interface WorkflowNodeData extends Record<string, unknown> {
  label: string;
  kind: AgentNodeKind;
  config: JsonObject;
}

export type WorkflowFlowNode = Node<WorkflowNodeData>;
export type WorkflowFlowEdge = Edge;

export const NODE_LABELS: Record<AgentNodeKind, string> = {
  trigger: 'Déclencheur manuel',
  agent: 'Agent · non configuré',
  code: 'Transformation',
  solver: 'Calcul géométrique',
  viewport: 'Cadrage viewport',
  condition: 'Condition',
  respond: 'Réponse',
  subnode: 'Sous-nœud',
};

const RectangleAreaSchema = z.object({
  operation: z.literal('rectangle_area'),
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
}).strict();
const RectangleVolumeSchema = z.object({
  operation: z.literal('rectangle_volume'),
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
  depth: z.number().finite().positive(),
}).strict();
const DistanceSchema = z.object({
  operation: z.literal('distance'),
  x1: z.number().finite(), y1: z.number().finite(),
  x2: z.number().finite(), y2: z.number().finite(),
}).strict();
const CodeSchema = z.object({
  operation: z.enum(['uppercase', 'reverse', 'json_keys', 'constant']),
  text: z.string().max(10_000),
}).strict();
const ViewportSchema = z.object({
  operation: z.literal('fit'),
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
  padding: z.number().finite().nonnegative(),
}).strict();
const ConditionSchema = z.object({
  operator: z.enum(['>', '>=', '<', '<=', '===']),
  left: z.number().finite(),
  right: z.number().finite(),
}).strict();
const RespondSchema = z.object({ format: z.enum(['json', 'text']) }).strict();
const TriggerSchema = z.object({ source: z.literal('manual') }).strict();

function defaultConfig(kind: AgentNodeKind): JsonObject {
  switch (kind) {
    case 'trigger': return { source: 'manual' };
    case 'code': return { operation: 'uppercase', text: '' };
    case 'solver': return { operation: 'rectangle_area', width: 0, height: 0 };
    case 'viewport': return { operation: 'fit', width: 1280, height: 720, padding: 24 };
    case 'condition': return { operator: '>', left: 0, right: 0 };
    case 'respond': return { format: 'json' };
    case 'agent': return { provider: 'unconfigured' };
    case 'subnode': return { operation: 'constant', text: '' };
  }
}

export function createWorkflowNode(kind: AgentNodeKind, index: number): WorkflowFlowNode {
  const column = index % 3;
  const row = Math.floor(index / 3);
  return {
    id: crypto.randomUUID(),
    type: 'workflow',
    position: { x: 80 + column * 280, y: 80 + row * 160 },
    data: { label: NODE_LABELS[kind], kind, config: defaultConfig(kind) },
  };
}

export function toWorkflowGraph(nodes: WorkflowFlowNode[], edges: WorkflowFlowEdge[], active = true): WorkflowGraph {
  return WorkflowGraphSchema.parse({
    schemaVersion: 'nexus.workflow/v1',
    active,
    nodes: nodes.map((node) => ({
      id: node.id,
      kind: node.data.kind,
      name: node.data.label,
      config: node.data.config,
    })),
    edges: edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
    })),
  });
}

export function fromWorkflowGraph(graph: WorkflowGraph): { nodes: WorkflowFlowNode[]; edges: WorkflowFlowEdge[] } {
  const parsed = AgentNodeSchema.array().parse(graph.nodes);
  const parsedEdges = AgentEdgeSchema.array().parse(graph.edges);
  const nodeIds = new Set(parsed.map((node) => node.id));
  if (nodeIds.size !== parsed.length) throw new Error('Les identifiants de nœuds doivent être uniques.');
  if (parsedEdges.some((edge) => !nodeIds.has(edge.source) || !nodeIds.has(edge.target))) {
    throw new Error('Une connexion référence un nœud inexistant.');
  }
  return {
    nodes: parsed.map((node, index) => ({
      id: node.id,
      type: 'workflow',
      position: { x: 80 + (index % 3) * 280, y: 80 + Math.floor(index / 3) * 160 },
      data: { label: node.name, kind: node.kind, config: node.config },
    })),
    edges: parsedEdges.map((edge) => ({ ...edge, type: 'smoothstep' })),
  };
}

export function topologicalSort(nodes: WorkflowFlowNode[], edges: WorkflowFlowEdge[]): string[] {
  const nodeIds = new Set(nodes.map((node) => node.id));
  const indegree = new Map(nodes.map((node) => [node.id, 0]));
  const outgoing = new Map(nodes.map((node) => [node.id, [] as string[]]));
  for (const edge of edges) {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) throw new Error('Connexion invalide.');
    indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
    outgoing.get(edge.source)?.push(edge.target);
  }
  const ready = nodes.filter((node) => indegree.get(node.id) === 0).map((node) => node.id);
  const sorted: string[] = [];
  while (ready.length > 0) {
    const id = ready.shift();
    if (!id) break;
    sorted.push(id);
    for (const target of outgoing.get(id) ?? []) {
      const next = (indegree.get(target) ?? 0) - 1;
      indegree.set(target, next);
      if (next === 0) ready.push(target);
    }
  }
  if (sorted.length !== nodes.length) throw new Error('Le graphe contient un cycle.');
  return sorted;
}

export function wouldCreateCycle(edges: WorkflowFlowEdge[], source: string, target: string): boolean {
  if (source === target) return true;
  const adjacency = new Map<string, string[]>();
  for (const edge of edges) adjacency.set(edge.source, [...(adjacency.get(edge.source) ?? []), edge.target]);
  const pending = [target];
  const visited = new Set<string>();
  while (pending.length > 0) {
    const current = pending.pop();
    if (!current || visited.has(current)) continue;
    if (current === source) return true;
    visited.add(current);
    pending.push(...(adjacency.get(current) ?? []));
  }
  return false;
}

export interface WorkflowNodeResult {
  status: 'success' | 'error' | 'skipped';
  output?: JsonValue;
  error?: string;
  durationMs: number;
}

export interface WorkflowExecution {
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  results: Record<string, WorkflowNodeResult>;
}

function textValue(value: JsonValue | null): string {
  return typeof value === 'string' ? value : JSON.stringify(value ?? '');
}

function objectValue(value: JsonValue | null): Record<string, JsonValue> {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  throw new Error('Le nœud attend un objet JSON en entrée.');
}

function executeNode(node: WorkflowFlowNode, input: JsonValue | null): JsonValue {
  const { kind, config } = node.data;
  switch (kind) {
    case 'trigger':
      TriggerSchema.parse(config);
      return { source: 'manual' };
    case 'code': {
      const parsed = CodeSchema.parse(config);
      if (parsed.operation === 'constant') return parsed.text;
      if (parsed.operation === 'json_keys') return Object.keys(objectValue(input));
      const text = textValue(input ?? parsed.text);
      if (parsed.operation === 'uppercase') return text.toUpperCase();
      return [...text].reverse().join('');
    }
    case 'solver': {
      if (config.operation === 'rectangle_area') {
        const parsed = RectangleAreaSchema.parse(config);
        return { width: parsed.width, height: parsed.height, area: parsed.width * parsed.height, unit: 'mm²' };
      }
      if (config.operation === 'rectangle_volume') {
        const parsed = RectangleVolumeSchema.parse(config);
        return { width: parsed.width, height: parsed.height, depth: parsed.depth, volume: parsed.width * parsed.height * parsed.depth, unit: 'mm³' };
      }
      if (config.operation === 'distance') {
        const parsed = DistanceSchema.parse(config);
        return { distance: Math.hypot(parsed.x2 - parsed.x1, parsed.y2 - parsed.y1), unit: 'mm' };
      }
      throw new Error('Opération de solver inconnue.');
    }
    case 'viewport': {
      const parsed = ViewportSchema.parse(config);
      const inputObject = objectValue(input);
      const width = inputObject.width;
      const height = inputObject.height;
      if (typeof width !== 'number' || typeof height !== 'number' || width <= 0 || height <= 0) {
        throw new Error('Le viewport attend des dimensions width et height positives.');
      }
      const availableWidth = parsed.width - parsed.padding * 2;
      const availableHeight = parsed.height - parsed.padding * 2;
      if (availableWidth <= 0 || availableHeight <= 0) throw new Error('Padding superior aux dimensions du viewport.');
      const scale = Math.min(availableWidth / width, availableHeight / height);
      return { width: width * scale, height: height * scale, scale, viewport: { width: parsed.width, height: parsed.height } };
    }
    case 'condition': {
      const parsed = ConditionSchema.parse(config);
      switch (parsed.operator) {
        case '>': return parsed.left > parsed.right;
        case '>=': return parsed.left >= parsed.right;
        case '<': return parsed.left < parsed.right;
        case '<=': return parsed.left <= parsed.right;
        case '===': return parsed.left === parsed.right;
      }
    }
    case 'respond':
      RespondSchema.parse(config);
      return input;
    case 'agent':
      throw new Error('Agent non configuré : aucune mutation ni réponse simulée.');
    case 'subnode': {
      const parsed = CodeSchema.parse(config);
      return parsed.operation === 'constant' ? parsed.text : textValue(input);
    }
  }
}

function nextFrame(): Promise<void> {
  if (typeof requestAnimationFrame === 'function') {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function executeWorkflow(graph: WorkflowGraph): Promise<WorkflowExecution> {
  const startedAt = new Date();
  const startedClock = performance.now();
  const nodes = graph.nodes.map((node, index) => ({
    id: node.id,
    type: 'workflow',
    position: { x: index * 280, y: 0 },
    data: { label: node.name, kind: node.kind, config: node.config },
  })) satisfies WorkflowFlowNode[];
  const edges = graph.edges.map((edge) => ({ ...edge, type: 'smoothstep' })) satisfies WorkflowFlowEdge[];
  const order = topologicalSort(nodes, edges);
  const triggers = new Set(nodes.filter((node) => node.data.kind === 'trigger').map((node) => node.id));
  if (triggers.size === 0) throw new Error('Ajoutez au moins un déclencheur manuel.');
  const reachable = new Set(triggers);
  let changed = true;
  while (changed) {
    changed = false;
    for (const edge of edges) {
      if (reachable.has(edge.source) && !reachable.has(edge.target)) {
        reachable.add(edge.target);
        changed = true;
      }
    }
  }
  const values = new Map<string, JsonValue>();
  const unsuccessful = new Set<string>();
  const results: Record<string, WorkflowNodeResult> = {};
  for (const id of order) {
    const node = nodes.find((item) => item.id === id);
    if (!node) continue;
    const nodeStarted = performance.now();
    if (!reachable.has(id)) {
      results[id] = { status: 'skipped', error: 'Nœud non relié à un déclencheur.', durationMs: 0 };
      continue;
    }
    const incomingEdges = edges.filter((edge) => edge.target === id);
    if (incomingEdges.some((edge) => unsuccessful.has(edge.source))) {
      results[id] = { status: 'skipped', error: 'Nœud amont en erreur.', durationMs: 0 };
      unsuccessful.add(id);
      continue;
    }
    try {
      const incoming = incomingEdges.map((edge) => values.get(edge.source) ?? null);
      const output = executeNode(node, incoming[0] ?? null);
      values.set(id, output);
      results[id] = { status: 'success', output, durationMs: performance.now() - nodeStarted };
    } catch (error) {
      unsuccessful.add(id);
      results[id] = { status: 'error', error: error instanceof Error ? error.message : 'Exécution invalide.', durationMs: performance.now() - nodeStarted };
    }
    // Laisse le navigateur peindre l’état Running sans simuler de latence.
    await nextFrame();
  }
  const finishedAt = new Date();
  return {
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: performance.now() - startedClock,
    results,
  };
}
