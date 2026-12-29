import { describe, expect, it } from 'vitest';
import type { AgentNodeKind, JsonObject, WorkflowGraph } from '@nexus-cad/unified-kernel';
import {
  createWorkflowNode,
  executeWorkflow,
  topologicalSort,
  toWorkflowGraph,
  wouldCreateCycle,
} from './workflow-model';

function graphWith(
  nodes: Array<{ id: string; kind: AgentNodeKind; config: JsonObject }>,
  pairs: Array<[string, string]>,
): WorkflowGraph {
  return {
    schemaVersion: 'nexus.workflow/v1',
    active: true,
    nodes: nodes.map((node) => ({ ...node, name: node.id })),
    edges: pairs.map(([source, target]) => ({ id: `${source}-${target}`, source, target })),
  };
}

const trigger = { id: 'a', kind: 'trigger' as const, config: { source: 'manual' } };
const solver = (width = 100): { id: string; kind: 'solver'; config: JsonObject } => ({
  id: 'b', kind: 'solver', config: { operation: 'rectangle_area', width, height: 50 },
});

describe('workflow model', () => {
  it('calcule le rectangle 100 × 50 et publie son aire en mm²', async () => {
    const result = await executeWorkflow(graphWith([trigger, solver()], [['a', 'b']]));
    expect(result.results.b).toMatchObject({
      status: 'success',
      output: { width: 100, height: 50, area: 5000, unit: 'mm²' },
    });
  });

  it('saute les descendants après une erreur de dimension', async () => {
    const result = await executeWorkflow(graphWith([
      trigger,
      solver(-1),
      { id: 'c', kind: 'respond', config: { format: 'json' } },
    ], [['a', 'b'], ['b', 'c']]));
    expect(result.results.b?.status).toBe('error');
    expect(result.results.c).toMatchObject({ status: 'skipped', error: 'Nœud amont en erreur.' });
  });

  it('détecte un cycle et refuse de créer une arête cyclique', () => {
    const cyclic = graphWith([trigger, solver()], [['a', 'b'], ['b', 'a']]);
    expect(() => topologicalSort(
      cyclic.nodes.map((node) => ({ id: node.id, position: { x: 0, y: 0 }, data: { label: node.name, kind: node.kind, config: node.config } })),
      cyclic.edges,
    )).toThrow('cycle');
    expect(wouldCreateCycle([{ id: '1', source: 'a', target: 'b' }], 'b', 'a')).toBe(true);
  });

  it('refuse un graphe sans déclencheur manuel', async () => {
    await expect(executeWorkflow(graphWith([solver()], []))).rejects.toThrow('déclencheur manuel');
  });

  it('conserve les configurations réelles lors d’un import DAG', () => {
    const nodes = [
      createWorkflowNode('trigger', 0),
      createWorkflowNode('solver', 1),
    ];
    nodes[1]!.data.config = { operation: 'rectangle_area', width: 100, height: 50 };
    const graph = toWorkflowGraph(nodes, [
      { id: 'a-b', source: nodes[0]!.id, target: nodes[1]!.id },
    ]);
    expect(graph.nodes[1]?.config).toMatchObject({ operation: 'rectangle_area', width: 100, height: 50 });
  });
});
