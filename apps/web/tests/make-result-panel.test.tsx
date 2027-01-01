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
  it('affiche le source JSCAD exact, le résumé, les métriques et les logs cad3d', () => {
    const html = render('cad3d', {
      engine: 'jscad',
      sourceCode: `const { cuboid, cylinder } = jscad.primitives;
const { translate, subtract } = jscad.booleans;

function main(params) {
  const width = 80;
  const length = 60;
  const thickness = 5;
  const holeRadius = 4;
  const base = cuboid({ size: [width, length, thickness] });
  const hole1 = translate([-20, 0, -thickness], cylinder({ radius: holeRadius, height: thickness * 3 }));
  const hole2 = translate([20, 0, -thickness], cylinder({ radius: holeRadius, height: thickness * 3 }));
  return subtract(base, [hole1, hole2]);
}`,
      summaryFr: 'Équerre de fixation rectangulaire de 80x60x5 mm percée de deux trous de diamètre 8 mm.',
      metrics: { boundingBoxMm: [80, 60, 5], estimatedMassKg: 0.052, material: 'Aluminium 6061-T6' },
      warnings: [],
    });
    expect(html).toContain('function main(params)');
    expect(html).toContain('Équerre de fixation rectangulaire');
    expect(html).toContain('boundingBoxMm');
    expect(html).toContain('Aluminium 6061-T6');
    expect(html).toContain('ROUTING · test');
    expect(html).toContain('Valider et exécuter OpenJSCAD');
  });

  it('affiche le diagramCode Mermaid exact et summaryFr sysml', () => {
    const html = render('sysml', {
      engine: 'openflowkit',
      diagramCode: `classDiagram
    direction LR
    class Rover {
        +batterie: Batterie
        +panneauSolaire: PanneauSolaire
    }
    class Batterie {
        +capacite: Real
        +niveauCharge: Real
    }
    class PanneauSolaire {
        +surface: Real
        +puissanceNominale: Real
    }
    Rover *-- Batterie : contient
    Rover *-- PanneauSolaire : contient`,
      graph: {
        nodes: [{ id: 'Rover', label: 'Rover', type: 'block' }],
        edges: [{ source: 'Rover', target: 'Batterie', relation: 'composition' }],
      },
      summaryFr: 'Diagramme de définition de bloc (BDD) SysML simple.',
      warnings: [],
    });
    expect(html).toContain('classDiagram');
    expect(html).toContain('Rover *-- Batterie');
    expect(html).toContain('Diagramme de définition de bloc');
  });

  it('affiche components, connections, formulasLatex et warnings electronics exacts', () => {
    const html = render('electronics', {
      engine: 'circuit_ir',
      components: [{ id: 'U1', type: 'LM7805', description: 'Régulateur de tension linéaire fixe 5V, 1A', package: 'TO-220' }],
      connections: [{ from: 'VIN', to: 'U1:IN' }],
      formulasLatex: ['V_{OUT} = 5\\text{V}'],
      summaryFr: 'Circuit régulateur de tension linéaire basé sur le LM7805.',
      warnings: ["La tension d'entrée doit toujours être supérieure à la tension de sortie d'au moins 2 à 2.5V."],
    });
    expect(html).toContain('LM7805');
    expect(html).toContain('Régulateur de tension linéaire fixe 5V, 1A');
    expect(html).toContain('VIN');
    expect(html).toContain('V_{OUT}');
    expect(html).toContain('2 à 2.5V');
    expect(html).toContain('Circuit régulateur de tension linéaire');
  });

  it('affiche le graphe React Flow workflow exact et son lien', () => {
    const html = render('workflow', {
      engine: 'reactflow_dag',
      graph: {
        nodes: [{
          id: 'node_1',
          type: 'trigger',
          position: { x: 50, y: 100 },
          data: { label: 'Prompt Utilisateur', description: 'Réception du prompt textuel' },
        }],
        edges: [{ id: 'edge_1_2', source: 'node_1', target: 'node_2' }],
      },
      summaryFr: 'Workflow automatisant la conception 3D, le FEM et l\'export STL.',
      warnings: [],
    });
    expect(html).toContain('Graphe Make React Flow');
    expect(html).toContain('/workflow');
    expect(html).toContain('Workflow automatisant la conception 3D');
  });
});
