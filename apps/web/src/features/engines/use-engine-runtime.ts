import { useEffect, useState } from 'react';
import type { EngineId } from './catalog';
import {
  ENGINE_RUNTIME_CHANGE_EVENT,
  effectiveEngineRuntimeUrl,
} from './engine-runtime';

/** Subscribe to explicit runtime configuration changes without treating them as connections. */
export function useEngineRuntimeUrl(engine: EngineId): string | null {
  const [url, setUrl] = useState<string | null>(() => effectiveEngineRuntimeUrl(engine));

  useEffect(() => {
    const synchronize = () => setUrl(effectiveEngineRuntimeUrl(engine));
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<{ engine?: EngineId; url?: string }>).detail;
      if (detail?.engine === engine && detail.url) setUrl(detail.url);
      else synchronize();
    };
    window.addEventListener(ENGINE_RUNTIME_CHANGE_EVENT, onChange);
    window.addEventListener('storage', synchronize);
    synchronize();
    return () => {
      window.removeEventListener(ENGINE_RUNTIME_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', synchronize);
    };
  }, [engine]);

  return url;
}
