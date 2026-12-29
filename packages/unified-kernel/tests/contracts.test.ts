import { describe, expect, it } from 'vitest';
import {
  AgentWorkflowIRSchema,
  CircuitNetlistIRSchema,
  KinematicModelIRSchema,
  ParametricSolidIRSchema,
  TerminalCommandIRSchema,
  VersionSchema,
  createDefaultDocument,
  formatSI,
  isJsonValue,
} from '../src/index';

const vector = { x: 0, y: 0, z: 0 };

describe('contrats canoniques Zod v4', () => {
  it('valide les six contrats et rejette les valeurs non JSON', () => {
    const project = createDefaultDocument();
    expect(project.meta.precision).toBe(3);
    expect(isJsonValue({ nested: [1, true, null, 'ok'] })).toBe(true);
    expect(isJsonValue({ invalid: undefined })).toBe(false);
    expect(isJsonValue({ invalid: Number.NaN })).toBe(false);

    const kinematic = KinematicModelIRSchema.parse({
      schemaVersion: 'nexus.kinematic/v1',
      frame: { origin: vector, xAxis: { ...vector, x: 1 }, yAxis: { ...vector, y: 1 }, zAxis: { ...vector, z: 1 } },
      equivalenceClasses: [],
      links: [],
      dofAnalysis: { gamma: 1, Ic: 1, Ec: 6, rc: 0, m: 1, h: 6, grubler: 1, divergenceWarning: false },
    });
    expect(kinematic.dofAnalysis.gamma).toBe(1);

    const circuit = CircuitNetlistIRSchema.parse({
      schemaVersion: 'nexus.circuit/v1',
      nodes: [{ id: 'n1' }],
      components: [],
      analysisType: 'dc',
      probes: [],
    });
    expect(circuit.analysisType).toBe('dc');

    const solid = ParametricSolidIRSchema.parse({
      schemaVersion: 'nexus.solid/v1',
      units: 'mm',
      codeLang: 'jscad',
      sourceCode: 'return { type: "solid" };',
      params: [{ name: 'width', value: 10, unit: 'mm' }],
      material: { density: 7800, youngModulus: 210000000000, albedo: '#CCCCCC', metalness: 0.8, roughness: 0.3 },
    });
    expect(solid.units).toBe('mm');

    const workflow = AgentWorkflowIRSchema.parse({
      schemaVersion: 'nexus.workflow/v1',
      nodes: [{ id: 'respond', kind: 'respond', name: 'Réponse' }],
      edges: [],
      active: false,
      webhookPath: '/webhook/workflow-1/chat',
    });
    expect(workflow.active).toBe(false);

    const command = TerminalCommandIRSchema.parse({
      schemaVersion: 'nexus.terminal/v1',
      source: 'cli',
      action: 'VERIFY_MOBILITY',
      payload: { correlation: 'test' },
      timestamp: '2026-12-29T12:00:00Z',
      correlationId: 'corr-test',
    });
    expect(command.action).toBe('VERIFY_MOBILITY');

    expect(VersionSchema.safeParse({ build: 'abc', sha: 'abc', branch: 'main', date: 'Non vérifié', env: 'test' }).success).toBe(true);
  });

  it('formate la précision sans fuite IEEE 754', () => {
    expect(formatSI(248.85779999999826, 3)).toBe('248,858');
    expect(formatSI(1.23456, 2)).toBe('1,23');
    expect(() => formatSI(Number.NaN)).toThrow(RangeError);
  });
});
