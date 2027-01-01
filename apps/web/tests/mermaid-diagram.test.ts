// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { sanitizeSvg } from '../src/features/engineering/MermaidDiagram';

describe('assainissement du SVG Mermaid', () => {
  it('conserve la géométrie vectorielle et retire le contenu actif', () => {
    const clean = sanitizeSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" onload="alert(1)">
      <script>alert(2)</script><foreignObject><div>HTML</div></foreignObject>
      <g><path d="M0 0 L20 20" fill="url(https://example.test/paint)" stroke="black" onclick="alert(3)" />
      <polygon points="0,0 20,0 20,20" /></g>
      <a href="https://example.test"><text>lien</text></a>
    </svg>`);
    expect(clean).toContain('d="M0 0 L20 20"');
    expect(clean).toContain('points="0,0 20,0 20,20"');
    expect(clean).not.toContain('script');
    expect(clean).not.toContain('foreignObject');
    expect(clean).not.toContain('onload');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('https://example.test');
    expect(clean).not.toContain('fill="url(');
  });

  it('conserve uniquement les références SVG locales', () => {
    const clean = sanitizeSvg(`<svg xmlns="http://www.w3.org/2000/svg"><defs><marker id="arrow"><path d="M0 0" /></marker></defs><path d="M0 0" marker-end="url(#arrow)" /><path d="M1 1" href="#arrow" /><path d="M2 2" href="https://example.test" /></svg>`);
    expect(clean).toContain('href="#arrow"');
    expect(clean).not.toContain('https://example.test');
  });

  it('refuse un document XML invalide', () => {
    expect(() => sanitizeSvg('<svg xmlns="http://www.w3.org/2000/svg"><path></svg>')).toThrow('SVG Mermaid');
  });
});
