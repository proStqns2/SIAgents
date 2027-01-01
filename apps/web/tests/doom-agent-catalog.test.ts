import { describe, expect, it } from 'vitest';
import { DOOM_AGENT_DOMAINS, parseDoomAgentDomain } from '../src/features/robotics/doom-agent-catalog';

describe('Doom Agent catalog', () => {
  it('expose les cinq domaines du workspace existant', () => {
    expect(DOOM_AGENT_DOMAINS.map((domain) => domain.id)).toEqual([
      'mechanical',
      'electronics',
      'civil',
      'computing',
      'multi',
    ]);
  });

  it('accepte uniquement les domaines connus dans l’URL', () => {
    for (const domain of DOOM_AGENT_DOMAINS) {
      expect(parseDoomAgentDomain(domain.id)).toBe(domain.id);
    }
    expect(parseDoomAgentDomain('unknown')).toBeUndefined();
    expect(parseDoomAgentDomain(['civil'])).toBeUndefined();
    expect(parseDoomAgentDomain(null)).toBeUndefined();
  });
});
