import { describe, expect, it } from 'vitest';
import type { MechanicalBlueprint, MechanicalLink } from '@nexus-cad/unified-kernel';
import { analyzeMechanism, analyzeMechanismWithSvd, grublerKutzbach, KinematicSolverError, transportWrench, twistsForLink } from '../src/solver';

function link(patch: Partial<MechanicalLink> = {}): MechanicalLink {
  return {
    id: 'j1',
    type: 'pivot',
    point: [0, 0, 0],
    axis: [0, 0, 1],
    solidA: 'base',
    solidB: 'arm',
    dof: 1,
    ...patch,
  };
}

function mechanism(links: MechanicalLink[]): MechanicalBlueprint {
  return {
    frame: {
      origin: [0, 0, 0],
      xAxis: [1, 0, 0],
      yAxis: [0, 1, 0],
      zAxis: [0, 0, 1],
    },
    equivalenceClasses: [
      { id: 'ground', name: 'Bâti', color: '#808080', isGround: true },
      { id: 'moving', name: 'Mobile', color: '#FFFFFF', isGround: false },
    ],
    solids: [
      { id: 'base', name: 'Base', equivalenceClassId: 'ground' },
      { id: 'arm', name: 'Bras', equivalenceClassId: 'moving' },
      { id: 'tip', name: 'Extrémité', equivalenceClassId: 'moving' },
    ].filter((solid) => links.some((item) => item.solidA === solid.id || item.solidB === solid.id) || solid.id === 'base'),
    links,
  };
}

describe('cinématique déterministe', () => {
  it('calcule le torseur d’un pivot et son rang QR', () => {
    const twists = twistsForLink(link({ point: [1, 0, 0] }));
    expect(twists[0]).toEqual([0, 0, 1, 0, -1, 0]);
    const result = analyzeMechanism(mechanism([link()]));
    expect(result.dofAnalysis.m).toBe(1);
    expect(result.dofAnalysis.Ic).toBe(1);
    expect(result.dofAnalysis.divergenceWarning).toBe(false);
    expect(result.verification).toBe('Non vérifié');
  });

  it('détecte une redondance de torseurs dans un arbre', () => {
    const result = analyzeMechanism(mechanism([
      link({ id: 'j1', solidA: 'base', solidB: 'arm' }),
      link({ id: 'j2', solidA: 'arm', solidB: 'tip' }),
    ]));
    expect(result.dofAnalysis.Ic).toBe(2);
    expect(result.dofAnalysis.m).toBe(1);
    expect(result.dofAnalysis.divergenceWarning).toBe(true);
  });

  it('refuse les boucles et les liaisons non couvertes', () => {
    expect(() => analyzeMechanism(mechanism([
      link({ id: 'j1', solidA: 'base', solidB: 'arm' }),
      link({ id: 'j2', solidA: 'arm', solidB: 'tip' }),
      link({ id: 'j3', solidA: 'tip', solidB: 'base' }),
    ]))).toThrowError(KinematicSolverError);
    expect(() => twistsForLink(link({ type: 'appui_plan' }))).toThrowError(/Bientôt/);
  });

  it('compare le rang SVD et Grübler/Kutzbach sur un arbre', () => {
    const model = mechanism([link()]);
    const result = analyzeMechanismWithSvd(model);
    expect(result.method).toBe('svd');
    expect(result.dofAnalysis.m).toBe(1);
    expect(result.dofAnalysis.singularValues).toHaveLength(1);
    expect(grublerKutzbach(model).mobility).toBe(1);
  });

  it('transporte un torseur statique avec Varignon', () => {
    const result = transportWrench(
      { force: [1, 0, 0], moment: [0, 0, 0] },
      [0, 0, 0],
      [0, 1, 0],
    );
    expect(result.moment).toEqual([0, 0, -1]);
  });
});
