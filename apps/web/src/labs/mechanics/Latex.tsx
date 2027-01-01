import { useEffect, useRef, useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

export function Latex({ latex, display = false }: { latex: string; display?: boolean }) {
  const target = useRef<HTMLSpanElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const element = target.current;
    if (!element) return;
    element.replaceChildren();
    try {
      katex.render(latex, element, {
        displayMode: display,
        throwOnError: true,
        strict: 'warn',
        trust: false,
      });
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Formule LaTeX invalide.');
    }
  }, [latex, display]);

  return <span className={display ? 'mechanics-latex mechanics-latex-display' : 'mechanics-latex'}>
    <span ref={target} />
    {error ? <code className="mechanics-latex-error" title={error}>{latex}</code> : null}
  </span>;
}

/** Rend le texte et les délimiteurs LaTeX sans injecter de HTML fourni par le LLM. */
export function RichLatexText({ content }: { content: string }) {
  const parts = content.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+\$)/g).filter((part) => part.length > 0);
  return <div className="mechanics-rich-text">{parts.map((part, index) => {
    if (part.startsWith('$$') && part.endsWith('$$')) return <Latex key={index} latex={part.slice(2, -2)} display />;
    if (part.startsWith('$') && part.endsWith('$')) return <Latex key={index} latex={part.slice(1, -1)} />;
    return <span key={index}>{part}</span>;
  })}</div>;
}
