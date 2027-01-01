import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { MakeResultPanel } from '../src/features/engineering/MakeResultPanel';
import { exactMakePayloads, exactMakeResponses, type ExactMakeDomain } from './make-fixtures';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, className }: { children: ReactNode; to?: string; className?: string }) => <a href={to} className={className}>{children}</a>,
}));

function render(domain: ExactMakeDomain): string {
  return renderToStaticMarkup(<MakeResultPanel response={exactMakeResponses[domain]} />);
}

describe('affichage des résultats Make.com verbatim', () => {
  it('affiche le source JSCAD exact, le résumé, les métriques et les logs cad3d', () => {
    const html = render('cad3d');
    expect(html).toContain('function main(params)');
    expect(html).toContain('// Holes positioned symmetrically');
    expect(html).toContain('Conception paramétrique robuste');
    expect(html).toContain('boundingBoxMm');
    expect(html).toContain('Aluminium 6061-T6');
    expect(html).toContain('ROUTING · Routed to cad3d agent');
    expect(html).toContain('CODEGEN · Gemini generation completed');
    expect(html).toContain('Valider et exécuter OpenJSCAD');
  });

  it('affiche le diagramCode Mermaid exact et summaryFr sysml', () => {
    const html = render('sysml');
    expect(html).toContain('classDiagram');
    expect(html).toContain('Rover *-- Batterie : contient');
    expect(html).toContain('Rover *-- PanneauSolaire : contient');
    expect(html).toContain('Diagramme de définition de bloc');
    expect(html).toContain('Graphe Make React Flow');
  });

  it('affiche components, connections, formulasLatex et warnings electronics exacts', () => {
    const html = render('electronics');
    expect(html).toContain('LM7805');
    expect(html).toContain('Régulateur de tension linéaire fixe 5V, 1A');
    expect(html).toContain('0.33uF');
    expect(html).toContain('VIN');
    expect(html).toContain('U1:IN');
    expect(html).toContain('V_{OUT}');
    expect(html).toContain('dropout voltage');
    expect(html).toContain('Ce circuit représente');
  });

  it('affiche le graphe React Flow workflow exact et son lien', () => {
    const html = render('workflow');
    expect(html).toContain('Graphe Make React Flow');
    expect(html).toContain('/workflow');
    expect(html).toContain('Ce workflow automatise la conception 3D');
    expect(exactMakePayloads.workflow.result.graph.nodes).toHaveLength(7);
    expect(exactMakePayloads.workflow.result.graph.edges[4]?.sourceHandle).toBe('true');
  });
});
