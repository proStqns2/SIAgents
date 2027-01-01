import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement, type ComponentType } from 'react';
import { renderToString } from 'react-dom/server';
import { CadamGenerationResponseSchema } from '@nexus-cad/unified-kernel';
import { MechAgentPage } from '../src/features/mech-agent/MechAgentPage';
import { requestCadamGeneration } from '../src/features/mech-agent/cadam-api';
import { parseCadamParameters } from '../src/features/mech-agent/cadam-parameters';
import parseCadamCustomizer from '../src/features/mech-agent/cadam-customizer';

const artifact = {
  title: 'Boîtier CADAM',
  version: 'v1',
  code: 'length = 80; // [40:5:120]\ncube([length, 20, 5]);',
};

afterEach(() => vi.unstubAllGlobals());

describe('CADAM client', () => {
  it('rend la page principale sans provider d’authentification', () => {
    const CadamPage = MechAgentPage as ComponentType<{ cadam?: boolean }>;
    const html = renderToString(createElement(CadamPage, { cadam: true }));
    expect(html).toContain('CADAM');
    expect(html).toContain('Générer avec Adam.new');
  });

  it('réutilise le parseur Customizer CADAM et fusionne ses paramètres', () => {
    const source = 'width = 60; // [20:5:120]\nenabled = true;\nstyle = "round"; // [round,square]\ncube([width, 20, 5]);';
    expect(parseCadamCustomizer(source).map((parameter) => parameter.name)).toEqual(['width', 'enabled', 'style']);
    expect(parseCadamParameters(source)).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'width', type: 'number', min: 20, max: 120, step: 5 }),
      expect.objectContaining({ name: 'enabled', type: 'boolean', value: true }),
      expect.objectContaining({
        name: 'style',
        type: 'select',
        value: 'round',
        options: [
          { value: 'round', label: 'round' },
          { value: 'square', label: 'square' },
        ],
      }),
    ]));
  });

  it('valide le contrat artifact de build_parametric_model', () => {
    expect(CadamGenerationResponseSchema.parse({
      artifact,
      message: 'Proposition prête.',
      providerUsed: 'openrouter',
      modelUsed: 'test/model',
    })).toMatchObject({ artifact, providerUsed: 'openrouter' });
  });

  it('traduit la réponse CADAM en paramètres et code pour le viewport', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      artifact,
      message: 'Proposition prête.',
      providerUsed: 'openrouter',
      modelUsed: 'test/model',
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await requestCadamGeneration({ prompt: 'Un boîtier', provider: 'openrouter' });
    expect(fetchMock).toHaveBeenCalledWith('/api/cadam/generate', expect.objectContaining({ method: 'POST' }));
    expect(result).toMatchObject({
      scadCode: artifact.code,
      title: artifact.title,
      providerUsed: 'openrouter',
      parameters: [{ name: 'length', type: 'number', value: 80, min: 40, max: 120, step: 5 }],
    });
  });

  it('remonte une erreur serveur sans fabriquer de modèle', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      error: { code: 'CADAM_PROVIDERS_NOT_CONFIGURED', message: 'Configurez une clé.' },
    }), { status: 503, headers: { 'Content-Type': 'application/json' } })));
    await expect(requestCadamGeneration({ prompt: 'Un boîtier' })).rejects.toThrow('CADAM_PROVIDERS_NOT_CONFIGURED');
  });
});
