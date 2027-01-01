import { useEffect, useId, useRef, useState } from 'react';
import { z } from 'zod';

const MermaidSourceSchema = z.string().max(200_000).refine((value) => value.trim().length > 0, {
  message: 'Le source Mermaid ne peut pas être vide.',
});
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const SAFE_SVG_ELEMENTS = new Set([
  'svg', 'g', 'defs', 'marker', 'path', 'line', 'polyline', 'polygon', 'rect',
  'circle', 'ellipse', 'text', 'tspan', 'title', 'desc', 'linearGradient',
  'radialGradient', 'stop', 'clipPath', 'mask', 'pattern',
]);
const SAFE_SVG_ATTRIBUTES = new Set([
  'id', 'class', 'transform', 'd', 'points', 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'cx', 'cy', 'r',
  'rx', 'ry', 'width', 'height', 'viewbox', 'preserveaspectratio', 'fill', 'fill-rule', 'fill-opacity',
  'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray',
  'stroke-opacity', 'stroke-miterlimit', 'opacity', 'font-family', 'font-size',
  'font-weight', 'font-style', 'text-anchor', 'dominant-baseline',
  'alignment-baseline', 'direction', 'unicode-bidi', 'letter-spacing', 'word-spacing',
  'line-height', 'paint-order', 'marker-start', 'marker-mid', 'marker-end',
  'clip-path', 'mask', 'offset', 'stop-color', 'stop-opacity', 'gradientunits',
  'gradienttransform', 'spreadmethod', 'patternunits', 'patterncontentunits',
  'patterntransform', 'maskunits', 'maskcontentunits', 'markerwidth', 'markerheight',
  'refx', 'refy', 'orient', 'markerunits', 'clippathunits', 'vector-effect',
  'shape-rendering', 'text-rendering', 'role', 'aria-label',
  'aria-labelledby', 'aria-describedby', 'xmlns', 'xmlns:xlink',
]);

function safeCss(value: string): boolean {
  return !/@import|expression|javascript:|data:|https?:|\/\/|<!--|-->|<\/?style|url\(\s*['"]?(?!#)/i.test(value);
}

function safeAttributeValue(value: string): boolean {
  return !/(?:javascript|data|https?):|url\(\s*['"]?(?!#)/i.test(value);
}

/**
 * Retire les éléments et attributs actifs du SVG produit par Mermaid.
 * Seuls des éléments vectoriels simples et des références locales sont conservés.
 */
export function sanitizeSvg(svg: string): string {
  const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = document.documentElement;
  if (!root || root.localName !== 'svg' || root.namespaceURI !== SVG_NAMESPACE
    || root.querySelector('parsererror')) {
    throw new Error('Le SVG Mermaid est invalide.');
  }

  const cleanElement = (element: Element): void => {
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value;
      const localReference = (attribute.name === 'href' || attribute.name === 'xlink:href')
        && /^#[A-Za-z][\w:.-]*$/.test(value);
      const safe = SAFE_SVG_ATTRIBUTES.has(name)
        || name.startsWith('data-')
        || (name === 'style' && safeCss(value))
        || ((name === 'href' || name === 'xlink:href') && localReference);
      const namespaceAttribute = name === 'xmlns' || name === 'xmlns:xlink';
      if (!safe || (!namespaceAttribute && !safeAttributeValue(value)) || name.startsWith('on') || name === 'src' || name === 'srcdoc') {
        element.removeAttribute(attribute.name);
      }
    }
    for (const child of [...element.children]) {
      if (child.namespaceURI !== SVG_NAMESPACE || !SAFE_SVG_ELEMENTS.has(child.localName)) {
        child.remove();
        continue;
      }
      cleanElement(child);
    }
    for (const node of [...element.childNodes]) {
      if (node.nodeType === Node.COMMENT_NODE || node.nodeType === Node.PROCESSING_INSTRUCTION_NODE) {
        node.remove();
      }
    }
  };

  for (const attribute of [...root.attributes]) {
    const name = attribute.name.toLowerCase();
    if (!SAFE_SVG_ATTRIBUTES.has(name) && name !== 'style') root.removeAttribute(attribute.name);
  }
  cleanElement(root);
  return new XMLSerializer().serializeToString(root);
}

let mermaidLoader: Promise<typeof import('@mermaid-js/mermaid-base').default> | null = null;

function loadMermaid(): Promise<typeof import('@mermaid-js/mermaid-base').default> {
  mermaidLoader ??= Promise.all([
    import('@mermaid-js/mermaid-base'),
    import('@mermaid-js/diagram-class'),
  ]).then(async ([{ default: mermaid }, { classDiagram }]) => {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
    });
    await mermaid.registerPlugins([classDiagram]);
    return mermaid;
  });
  return mermaidLoader;
}

export function MermaidDiagram({ code }: { code: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const reactId = useId();
  const renderId = `make-mermaid-${reactId.replace(/[^A-Za-z0-9_-]/g, '')}`;
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;
    container.replaceChildren();
    setStatus('loading');
    setError(null);

    const source = MermaidSourceSchema.safeParse(code);
    if (!source.success) {
      setStatus('error');
      setError('Le source Mermaid est vide ou dépasse la taille autorisée.');
      return;
    }

    void (async () => {
      try {
        const mermaid = await loadMermaid();
        if (cancelled) return;
        const parsed = await mermaid.parse(source.data, { suppressErrors: true });
        if (parsed === false) throw new Error('La syntaxe du diagramme est invalide.');
        if (cancelled) return;
        const rendered = await mermaid.render(renderId, source.data, {
          config: { securityLevel: 'strict' },
        });
        if (cancelled) return;
        const cleanSvg = sanitizeSvg(rendered.svg);
        container.innerHTML = cleanSvg;
        setStatus('ready');
      } catch (caught) {
        if (cancelled) return;
        container.replaceChildren();
        setStatus('error');
        setError(`Le diagramme Mermaid n’a pas pu être rendu : ${caught instanceof Error ? caught.message : 'erreur inconnue'}.`);
      }
    })();

    return () => {
      cancelled = true;
      container.replaceChildren();
    };
  }, [code, renderId]);

  return <section className="make-mermaid" aria-label="Diagramme Mermaid">
    <div ref={containerRef} className="make-mermaid-canvas" data-testid="mermaid-diagram" />
    {status === 'loading' && <p className="settings-muted" role="status">Rendu Mermaid…</p>}
    {status === 'error' && <p className="inline-error" role="alert">{error}</p>}
    <details className="make-mermaid-source"><summary>Source Mermaid</summary><pre>{code}</pre></details>
  </section>;
}
