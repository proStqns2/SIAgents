import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { MakeDomain, MakeGenerationResult, MakeResult } from '@nexus-cad/unified-kernel';
import { MakeResultPanel } from '../src/features/engineering/MakeResultPanel';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, className }: { children: ReactNode; to?: string; className?: string }) => <a href={to} className={className}>{children}</a>,
}));

function response(domain: MakeDomain, result: MakeResult): MakeGenerationResult {
  return {
    ok: true,
    jobId: `job-${domain}`,
    provider: 'make',
    domain,
    engine: 'test-engine',
    result,
    agentLogs: ['ROUTING · test'],
    warnings: [],
    durationMs: 12,
    status: 'succeeded',
    completedAt: '...',
  };
}

function render(domain: MakeDomain, result: MakeResult): string {
  return renderToStaticMarkup(<MakeResultPanel response={response(domain, result)} />);
}

describe('affichage des résultats Make.com', () => {
  it('affiche le source JSCAD, le résumé, les métriques et les logs cad3d', () => {
    const html = render('cad3d', {
      engine: 'jscad',
      sourceCode: 'function main() { return cuboid([80, 60, 5]); }',
      summaryFr: 'Équerre de fixation',
      metrics: { boundingBoxMm: [80, 60, 5], estimatedMassKg: 0.052 },
      warnings: [],
    });
    expect(html).toContain('function main()');
    expect(html).toContain('Équerre de fixation');
    expect(html).toContain('boundingBoxMm');
    expect(html).toContain('ROUTING · test');
    expect(html).toContain('Valider et exécuter OpenJSCAD');
  });

  it('affiche diagramCode et summaryFr sysml', () => {
    const html = render('sysml', {
      engine: 'openflowkit',
      diagramCode: 'classDiagram\n  Rover --> Batterie',
      summaryFr: 'Diagramme du rover',
      warnings: [],
    });
    expect(html).toContain('classDiagram');
    expect(html).toContain('Rover');
    expect(html).toContain('Diagramme du rover');
  });

  it('affiche components, connections, formulasLatex et warnings electronics', () => {
    const html = render('electronics', {
      engine: 'circuit_ir',
      components: [{ id: 'U1', type: 'LM7805', description: 'Regulateur', package: 'TO-220' }],
      connections: [{ from: 'VIN', to: 'U1:IN' }],
      formulasLatex: ['V_{OUT} = 5\\text{V}'],
      summaryFr: 'Circuit de test',
      warnings: ['Vérifier la tension'],
    });
    expect(html).toContain('LM7805');
    expect(html).toContain('VIN');
    expect(html).toContain('V_{OUT}');
    expect(html).toContain('Vérifier la tension');
    expect(html).toContain('Circuit de test');
  });

  it('affiche le graphe React Flow workflow et son lien', () => {
    const html = render('workflow', {
      engine: 'reactflow_dag',
      graph: {
        nodes: [{ id: 'node_1', type: 'trigger', position: { x: 50, y: 100 }, data: { label: 'Déclencheur', description: '...' } }],
        edges: [{ id: 'edge_1_2', source: 'node_1', target: 'node_2' }],
      },
      summaryFr: 'Workflow de test',
      warnings: [],
    });
    expect(html).toContain('Graphe Make React Flow');
    expect(html).toContain('/workflow');
    expect(html).toContain('Workflow de test');
  });
});
