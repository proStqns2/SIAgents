import { describe, expect, it, vi } from 'vitest';
import { MechanicalSceneSchema } from '@nexus-cad/unified-kernel';
import { askMechanics, parseMechanicsAiContent } from '../src/mechanics/ask';

const scene = MechanicalSceneSchema.parse({
  schemaVersion: 'nexus.mechanics-scene/v1',
  presetType: 'custom',
  environment: { gravity: 9.81, airDrag: 0, planetPreset: 'earth' },
  frame: { origin: [0, 0], angleRad: 0, axisLabel: ['x', 'y'] },
  bodies: [{ id: 'S', label: 'S', massKg: 1, shape: 'box', size: [0.3, 0.3, 0.3], initialPos: [0, 1], initialVel: [0, 0] }],
  surfaces: [],
  constraints: [],
  externalForces: [],
  simulationConfig: { dt: 0.005, durationS: 1, solver: 'rk4', monteCarloRuns: 20 },
});

const request = {
  question: 'Modifie la masse du solide.',
  sceneIR: scene,
  summaryMetrics: { position: 1, velocity: 0 },
  history: [],
};

const env: NodeJS.ProcessEnv = {
  ARENA_API_KEY: 'test-only-key',
  ARENA_BASE_URL: 'https://arena.test/v1',
  ARENA_MODEL: 'test-model',
  NODE_ENV: 'test',
};

function chatResponse(content: string): Response {
  return new Response(JSON.stringify({
    model: 'test-model',
    choices: [{ message: { content } }],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

describe('copilote mécanique serveur', () => {
  it('valide un suggestedPatch avant de le retourner', () => {
    const content = JSON.stringify({ answer: 'La masse devient 2 kg.', suggestedPatch: { 'bodies[0].massKg': 2 } });
    const result = parseMechanicsAiContent(request, content);
    expect(result.answer).toBe('La masse devient 2 kg.');
    expect(result.suggestedPatch).toEqual({ 'bodies[0].massKg': 2 });
  });

  it('refuse un patch invalide ou hors allowlist', () => {
    expect(() => parseMechanicsAiContent(request, JSON.stringify({
      answer: 'Patch invalide.', suggestedPatch: { 'bodies[0].massKg': -2 },
    }))).toThrowError(expect.objectContaining({ status: 422, code: 'MECHANICS_PATCH_INVALID' }));
    expect(() => parseMechanicsAiContent(request, JSON.stringify({
      answer: 'Patch interdit.', suggestedPatch: { 'bodies[0].id': 'autre' },
    }))).toThrowError(expect.objectContaining({ status: 422, code: 'MECHANICS_PATCH_INVALID' }));
  });

  it('appelle Arena depuis le serveur sans exposer la clé', async () => {
    const fetchMock = vi.fn(async () => chatResponse(JSON.stringify({
      answer: 'Réponse validée.', suggestedPatch: { 'environment.gravity': 3.72 },
    })));
    const result = await askMechanics(request, { env, fetchImpl: fetchMock as typeof fetch, now: () => 123 });
    expect(result.modelUsed).toBe('test-model');
    expect(result.latencyMs).toBe(0);
    expect(result.suggestedPatch).toEqual({ 'environment.gravity': 3.72 });
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer test-only-key' });
    expect(JSON.stringify(result)).not.toContain('test-only-key');
  });
});
