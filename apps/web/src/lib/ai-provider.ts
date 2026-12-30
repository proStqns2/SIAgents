import { useCallback, useEffect, useState } from 'react';
import { AiProviderSchema, type AiProvider } from '@nexus-cad/unified-kernel';

const STORAGE_KEY = 'nexus.ai-provider';
const CHANGE_EVENT = 'nexus:ai-provider-change';

export function getPreferredAiProvider(): AiProvider {
  if (typeof window === 'undefined') return 'huggingface';
  try {
    const parsed = AiProviderSchema.safeParse(window.localStorage.getItem(STORAGE_KEY));
    // Hugging Face est la priorité du chat Texte → 3D de cette version.
    return parsed.success ? parsed.data : 'huggingface';
  } catch {
    return 'huggingface';
  }
}

export function usePreferredAiProvider() {
  const [provider, setProviderState] = useState<AiProvider>(getPreferredAiProvider);

  useEffect(() => {
    const synchronize = (): void => setProviderState(getPreferredAiProvider());
    window.addEventListener(CHANGE_EVENT, synchronize);
    window.addEventListener('storage', synchronize);
    return () => {
      window.removeEventListener(CHANGE_EVENT, synchronize);
      window.removeEventListener('storage', synchronize);
    };
  }, []);

  const setProvider = useCallback((next: AiProvider) => {
    try { window.localStorage.setItem(STORAGE_KEY, next); } catch { /* La préférence reste en mémoire. */ }
    setProviderState(next);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  return { provider, setProvider };
}
