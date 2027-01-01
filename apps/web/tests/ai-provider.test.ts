import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPreferredAiProvider, getPreferredAtelierProvider } from '../src/lib/ai-provider';

afterEach(() => vi.unstubAllGlobals());

function withStoredProvider(value: string | null): void {
  vi.stubGlobal('window', {
    localStorage: { getItem: () => value },
  });
}

describe('préférence du fournisseur Atelier', () => {
  it('utilise Make Agents par défaut sans changer le défaut AI général', () => {
    withStoredProvider(null);
    expect(getPreferredAtelierProvider()).toBe('make');
    expect(getPreferredAiProvider()).toBe('arena');
  });

  it('conserve un choix explicite déjà enregistré', () => {
    withStoredProvider('arena');
    expect(getPreferredAtelierProvider()).toBe('arena');
  });
});
